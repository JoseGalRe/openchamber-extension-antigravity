import * as z from 'zod/mini';

import { t } from '../../openchamber/i18n/i18n.ts';
import { firstNonEmptyLine } from '../cli/cli.ts';

import type { Message } from '../../openchamber/i18n/i18n.types.ts';
import type { AgyBinary, AgyRun } from '../cli/cli.types.ts';
import type {
  ArgsRunner,
  CachedReading,
  CommandFailureCause,
  CommandResult,
  HelpProbe,
  NativeUsageCheck,
  PrintRunner,
  Probe,
  UsageReader,
  UsageReaderOptions,
  UsageReading,
} from './usage.types.ts';

/**
 * How long a reading, successful or not, answers later reads.
 */
export const READING_TTL_MS = 60_000;

/**
 * One run's time limit. A first read runs `/help` and `/usage`, and both fit in OpenChamber's 20 seconds.
 */
export const RUN_TIMEOUT_MS = 8000;

/**
 * Time limit of `agy --help`, which answers at once, offline. A read whose `--help` runs out of it stops there, so a
 * request takes at most this, or this and `usage --json`, or `/help` and `/usage` on the print path.
 */
export const NATIVE_HELP_TIMEOUT_MS = 3000;

/**
 * Why a read stopped after a `usage --json` answered as a model turn or another command.
 */
const NATIVE_TURN = t('quota.native-turn');

/**
 * The native usage read: the same JSON as `agy --print /usage --output-format json` (agy 1.5.29).
 */
const NATIVE_USAGE_ARGS: readonly string[] = ['usage', '--json'];

/**
 * Why a build that lists no `/usage` gets no usage read.
 */
const NO_USAGE = t('quota.no-command');

/**
 * The `/help` failures that say the build is unfit, so it is never asked again: a real `/help` answers at once,
 * offline, as the `help` command.
 */
const UNFIT_HELP_CAUSES: ReadonlySet<CommandFailureCause> = new Set(['status', 'timeout', 'turn']);

/**
 * The envelope `agy --print <slash> --output-format json` answers with.
 */
const printResultSchema = z.object({
  command: z.optional(
    z.object({
      data: z.optional(z.unknown()),
      name: z.string(),
    }),
  ),
  response: z.optional(z.string()),
  status: z.string(),
});

/**
 * The JSON of an `AGY_ERROR:` line on stderr.
 */
const agyErrorSchema = z.object({
  short_error: z.string(),
});

/**
 * `/help`'s `command.data`.
 */
const helpDataSchema = z.object({
  commands: z.array(z.object({ name: z.string() })),
});

/**
 * One Quota window in `/usage`'s `command.data`.
 */
const usageBucketSchema = z.object({
  id: z.string(),
  remaining_fraction: z.optional(z.number()),
  reset_time: z.optional(z.string()),
  window: z.string(),
});

/**
 * One Model group in `/usage`'s `command.data`.
 */
const usageGroupSchema = z.object({
  buckets: z.array(usageBucketSchema),
  name: z.string(),
});

/**
 * `/usage`'s `command.data`.
 */
const usageDataSchema = z.object({
  groups: z.array(usageGroupSchema),
});

/**
 * The first line of `agy`'s output that says something, with an `AGY_ERROR:` line reduced to its `short_error`.
 *
 * @param text Raw output text to inspect.
 *
 * @returns The first meaningful line, or an empty string.
 */
function firstLine(text: string): string {
  const line = firstNonEmptyLine(text);

  if (!line.startsWith('AGY_ERROR:')) {
    return line;
  }

  const raw = line.slice('AGY_ERROR:'.length).trim();

  try {
    const parsed = agyErrorSchema.safeParse(JSON.parse(raw));

    return parsed.success ? parsed.data.short_error : raw;
  } catch {
    return raw;
  }
}

/**
 * Reads one command's JSON answer and keeps its `command.data` only when `agy` ran it as that command.
 *
 * @param answer How the run ended.
 * @param name The command's name, such as `usage`.
 * @param label How the messages name what ran, such as `/usage` or `usage --json`.
 *
 * @returns The command's data, or why there is none.
 */
function readCommandAnswer(answer: AgyRun, name: string, label: string): CommandResult {
  if (answer.kind === 'timeout') {
    return { cause: 'timeout', error: t('quota.timeout', { label }), ok: false };
  }

  if (answer.kind === 'failed') {
    return { cause: 'start', error: t('cli.start-failed', { detail: answer.message }), ok: false };
  }

  let output: unknown;

  try {
    output = JSON.parse(answer.stdout);
  } catch {
    const detail = firstLine(answer.stderr) || firstLine(answer.stdout);

    const error = detail
      ? t('quota.command-failed', { detail, label })
      : t('quota.command-exit', { code: String(answer.code), label });

    return { cause: 'output', error, ok: false };
  }

  const result = printResultSchema.safeParse(output);

  if (!result.success) {
    return { cause: 'output', error: t('quota.bad-answer', { label }), ok: false };
  }

  const { command, response = '', status } = result.data;

  if (status !== 'SUCCESS') {
    const detail = firstLine(answer.stderr) || firstLine(response) || status;

    return { cause: 'status', error: t('quota.command-failed', { detail, label }), ok: false };
  }

  if (command?.name !== name) {
    return {
      cause: 'turn',
      error: t('quota.not-command', { label }),
      ok: false,
    };
  }

  return { data: command.data, ok: true };
}

/**
 * Runs one slash command and keeps its `command.data` only when `agy` ran it as that command.
 *
 * @param run How to run `agy` in print mode.
 * @param binary The executable to run.
 * @param name The command's name without its slash, such as `usage`.
 *
 * @returns The command's data, or why there is none.
 */
export async function runSlashCommand(run: PrintRunner, binary: AgyBinary, name: string): Promise<CommandResult> {
  return readCommandAnswer(await run(binary, `/${name}`, RUN_TIMEOUT_MS), name, `/${name}`);
}

/**
 * The subcommands `agy --help` lists in its `Available subcommands:` block (agy 1.5.29): the first word of each
 * indented line after it, up to the first line that is not indented.
 *
 * @param text Everything `agy --help` printed.
 *
 * @returns The subcommand names, or none when there is no such block.
 */
export function parseSubcommands(text: string): readonly string[] {
  const names: string[] = [];

  let isInBlock = false;

  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === 'Available subcommands:') {
      isInBlock = true;

      continue;
    }

    if (!isInBlock) {
      continue;
    }

    const name = /^\s+([a-z][\w-]*)(?:\s|$)/i.exec(line)?.[1];

    if (name) {
      names.push(name);
    } else if (line.trim()) {
      isInBlock = false;
    }
  }

  return names;
}

/**
 * Share the offline capability probe between quota reads and Services for the current executable.
 *
 * @param run Native CLI runner.
 *
 * @returns A runner that shares successful native help reads and passes other commands through.
 */
export function shareNativeHelp(run: ArgsRunner): ArgsRunner {
  let identity: string | undefined;
  let pending: ReturnType<ArgsRunner> | undefined;

  return async (binary, args, timeout) => {
    if (args[0] !== '--help') {
      return run(binary, args, timeout);
    }

    if (!pending || identity !== binary.identity) {
      identity = binary.identity;
      pending = run(binary, args, timeout);
    }

    const current = pending;
    const answer = await current;

    if (current === pending && (answer.kind !== 'exited' || answer.code !== 0)) {
      pending = undefined;
    }

    return answer;
  };
}

/**
 * Makes the `/help` Probe: `/help` runs once per `agy` build, shared by every slash command the Service runs. A build
 * whose `/help` timed out, failed or ran as a model turn (a real `/help` answers at once, offline) is never asked
 * again (ADR-0003).
 *
 * @param run How to run `agy` in print mode.
 *
 * @returns The Probe.
 */
export function createHelpProbe(run: PrintRunner): HelpProbe {
  const probes = new Map<string, Probe>();
  const inFlight = new Map<string, Promise<Probe>>();

  async function runProbe(binary: AgyBinary): Promise<Probe> {
    try {
      const help = await runSlashCommand(run, binary, 'help');

      if (!help.ok) {
        const failed: Probe = { error: help.error, fit: false };

        if (UNFIT_HELP_CAUSES.has(help.cause)) {
          probes.set(binary.identity, failed);
        }

        return failed;
      }

      const listed = helpDataSchema.safeParse(help.data);
      const commands = Array.from(listed.success ? listed.data.commands : [], (command) => command.name);

      const decided: Probe = { commands, fit: true };

      probes.set(binary.identity, decided);

      return decided;
    } finally {
      inFlight.delete(binary.identity);
    }
  }

  function check(binary: AgyBinary): Promise<Probe> {
    const known = probes.get(binary.identity);

    if (known) {
      return Promise.resolve(known);
    }

    const pending = inFlight.get(binary.identity) ?? runProbe(binary);

    inFlight.set(binary.identity, pending);

    return pending;
  }

  function dropCommand(binary: AgyBinary, name: string): void {
    const known = probes.get(binary.identity);

    if (!known?.fit) {
      return;
    }

    const commands = known.commands.filter((command) => command !== name);

    probes.set(binary.identity, { commands, fit: true });
  }

  function markUnfit(binary: AgyBinary, error: Message): void {
    probes.set(binary.identity, { error, fit: false });
  }

  return { check, dropCommand, markUnfit };
}

/**
 * A usage answer as a reading: its groups, or why there are none.
 *
 * @param usage What `/usage` or `usage --json` gave.
 * @param label How the message names what ran, such as `/usage`.
 *
 * @returns The reading.
 */
function toReading(usage: CommandResult, label: string): UsageReading {
  if (!usage.ok) {
    return { error: usage.error, installed: true, ok: false };
  }

  const data = usageDataSchema.safeParse(usage.data);

  return data.success
    ? { groups: data.data.groups, ok: true }
    : { error: t('quota.bad-answer', { label }), installed: true, ok: false };
}

/**
 * Makes the usage reader. On an `agy` build whose `--help` lists `usage` (asked once per build), it reads
 * `agy usage --json`; otherwise `/usage` runs only on a build whose `/help` lists it. A `--help` that times out, or a
 * `usage --json` answered as a model turn, ends that read with a failed reading, and later reads take the print path
 * for the build; a `--help` that could not start is asked again. A `/usage` answered as a model turn makes the build
 * unfit (ADR-0003). Each request runs at most `--help` and `usage --json`, or `/help` and `/usage`. The Probe is
 * shared when `options.probe` is given.
 *
 * @param options How to find and run `agy`, and the clock.
 *
 * @returns The reader.
 */
export function createUsageReader(options: UsageReaderOptions): UsageReader {
  const now = options.now ?? Date.now;
  const probe = options.probe ?? createHelpProbe(options.run);

  // Per build identity: whether `agy --help` lists `usage` and `usage --json` has not answered as a model turn.
  const nativeUsage = new Map<string, Promise<NativeUsageCheck>>();
  const printOnly = Promise.resolve<NativeUsageCheck>({ answered: true, isListed: false });

  let cached: CachedReading | null = null;
  let generation = 0;
  let inFlight: null | Promise<UsageReading> = null;

  async function checkNativeUsage(runArgs: ArgsRunner, binary: AgyBinary): Promise<NativeUsageCheck> {
    const help = await runArgs(binary, ['--help'], NATIVE_HELP_TIMEOUT_MS);

    // A process that could not start says nothing about the build: the next read asks again.
    if (help.kind === 'failed') {
      nativeUsage.delete(binary.identity);

      return { answered: false, error: t('cli.start-failed', { detail: help.message }) };
    }

    // A timed-out `--help` counts as not listing `usage`: the next read takes the print path.
    if (help.kind === 'timeout') {
      nativeUsage.set(binary.identity, printOnly);

      return { answered: false, error: t('quota.timeout', { label: '--help' }) };
    }

    const isListed = help.code === 0 && parseSubcommands(`${help.stdout}\n${help.stderr}`).includes('usage');

    return { answered: true, isListed };
  }

  async function readNative(runArgs: ArgsRunner, binary: AgyBinary): Promise<UsageReading> {
    const usage = readCommandAnswer(await runArgs(binary, NATIVE_USAGE_ARGS, RUN_TIMEOUT_MS), 'usage', 'usage --json');

    if (usage.ok || usage.cause !== 'turn') {
      return toReading(usage, 'usage --json');
    }

    // Never again for this build; the print path waits for the next read, so the request stays short.
    nativeUsage.set(binary.identity, printOnly);

    return { error: NATIVE_TURN, installed: true, ok: false };
  }

  async function readPrinted(binary: AgyBinary): Promise<UsageReading> {
    const probed = await probe.check(binary);

    if (!probed.fit) {
      return { error: probed.error, installed: true, ok: false };
    }

    if (!probed.commands.includes('usage')) {
      return { error: NO_USAGE, installed: true, ok: false };
    }

    const usage = await runSlashCommand(options.run, binary, 'usage');

    if (!usage.ok && usage.cause === 'turn') {
      probe.markUnfit(binary, usage.error);
    }

    return toReading(usage, '/usage');
  }

  async function read(): Promise<UsageReading> {
    const binary = await options.locate();

    if (!binary) {
      return {
        error: t('quota.not-installed'),
        installed: false,
        ok: false,
      };
    }

    if (!options.runArgs) {
      return readPrinted(binary);
    }

    // A sign-in can invalidate the reading while --help is still running. It is the same build.
    const check = nativeUsage.get(binary.identity) ?? checkNativeUsage(options.runArgs, binary);

    nativeUsage.set(binary.identity, check);

    const native = await check;

    if (!native.answered) {
      return { error: native.error, installed: true, ok: false };
    }

    return native.isListed ? readNative(options.runArgs, binary) : readPrinted(binary);
  }

  async function readOnce(started: number): Promise<UsageReading> {
    try {
      const reading = await read();

      if (started === generation) {
        cached = { at: now(), reading };
      }

      return reading;
    } finally {
      if (started === generation) {
        inFlight = null;
      }
    }
  }

  function get(isFresh = false): Promise<UsageReading> {
    if (!isFresh && cached && now() - cached.at < READING_TTL_MS) {
      return Promise.resolve(cached.reading);
    }

    inFlight ??= readOnce(generation);

    return inFlight;
  }

  function invalidate(): void {
    generation += 1;
    cached = null;
    inFlight = null;
  }

  return { get, invalidate };
}
