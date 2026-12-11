import * as z from 'zod/mini';

import type { AgyBinary } from '../cli/cli.types.ts';
import type { CachedReading, CommandResult, Probe, UsageReader, UsageReaderOptions, UsageReading } from './usage.types.ts';

/**
 * How long a reading, successful or not, answers later reads.
 */
export const READING_TTL_MS = 60_000;

/**
 * One run's time limit. A first read runs `/help` and `/usage`, and both fit in OpenChamber's 20 seconds.
 */
export const RUN_TIMEOUT_MS = 8000;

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

const agyErrorSchema = z.object({
  short_error: z.string(),
});

const helpDataSchema = z.object({
  commands: z.array(z.object({ name: z.string() })),
});

const usageBucketSchema = z.object({
  id: z.string(),
  remaining_fraction: z.number(),
  reset_time: z.optional(z.string()),
  window: z.string(),
});

const usageGroupSchema = z.object({
  buckets: z.array(usageBucketSchema),
  name: z.string(),
});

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
  const line
    = text
      .split(/\r?\n/)
      .find((candidate) => candidate.trim().length > 0)
      ?.trim() ?? '';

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

async function runCommand(options: UsageReaderOptions, binary: AgyBinary, name: string): Promise<CommandResult> {
  // A real `/help` answers at once, offline: a slow or failed one was a model turn.
  const isProbe = name === 'help';
  const run = await options.run(binary, `/${name}`, RUN_TIMEOUT_MS);

  if (run.kind === 'timeout') {
    return { error: `agy did not answer /${name} in time.`, ok: false, unfit: isProbe };
  }

  if (run.kind === 'failed') {
    return { error: `agy could not start: ${run.message}`, ok: false, unfit: false };
  }

  let output: unknown;

  try {
    output = JSON.parse(run.stdout);
  } catch {
    const detail = firstLine(run.stderr) || firstLine(run.stdout) || `exit code ${run.code}`;

    return { error: `agy failed on /${name}: ${detail}`, ok: false, unfit: false };
  }

  const result = printResultSchema.safeParse(output);

  if (!result.success) {
    return { error: `agy answered /${name} in a shape this extension does not know.`, ok: false, unfit: false };
  }

  const { command, response = '', status } = result.data;

  if (status !== 'SUCCESS') {
    const detail = firstLine(run.stderr) || firstLine(response) || status;

    return { error: `agy failed on /${name}: ${detail}`, ok: false, unfit: isProbe };
  }

  if (command?.name !== name) {
    return {
      error: `agy did not run /${name} as a command, so it is no longer asked for usage. Update agy, then restart OpenChamber.`,
      ok: false,
      unfit: true,
    };
  }

  return { data: command.data, ok: true };
}

/**
 * Makes the usage reader. `/usage` runs only on an `agy` build whose `/help` lists it, and a build that answered either
 * command as a model turn is never asked again (ADR-0003).
 *
 * @param options How to find and run `agy`, and the clock.
 *
 * @returns The reader.
 */
export function createUsageReader(options: UsageReaderOptions): UsageReader {
  const now = options.now ?? Date.now;
  const probes = new Map<string, Probe>();

  let cached: CachedReading | null = null;
  let inFlight: null | Promise<UsageReading> = null;

  async function probe(binary: AgyBinary): Promise<Probe> {
    const known = probes.get(binary.identity);

    if (known) {
      return known;
    }

    const help = await runCommand(options, binary, 'help');

    if (!help.ok) {
      const failed: Probe = { error: help.error, fit: false };

      if (help.unfit) {
        probes.set(binary.identity, failed);
      }

      return failed;
    }

    const listed = helpDataSchema.safeParse(help.data);
    const fit = listed.success && listed.data.commands.some((command) => command.name === 'usage');

    const decided: Probe = fit
      ? { fit }
      : { error: 'This agy has no /usage command. Update agy, then restart OpenChamber.', fit };

    probes.set(binary.identity, decided);

    return decided;
  }

  async function read(): Promise<UsageReading> {
    const binary = await options.locate();

    if (!binary) {
      return {
        error: 'agy is not installed, or neither on the PATH OpenChamber runs with nor in ~/.local/bin.',
        installed: false,
        ok: false,
      };
    }

    const probed = await probe(binary);

    if (!probed.fit) {
      return { error: probed.error, installed: true, ok: false };
    }

    const usage = await runCommand(options, binary, 'usage');

    if (!usage.ok) {
      if (usage.unfit) {
        probes.set(binary.identity, { error: usage.error, fit: false });
      }

      return { error: usage.error, installed: true, ok: false };
    }

    const data = usageDataSchema.safeParse(usage.data);

    return data.success
      ? { groups: data.data.groups, ok: true }
      : { error: 'agy answered /usage in a shape this extension does not know.', installed: true, ok: false };
  }

  async function readOnce(): Promise<UsageReading> {
    try {
      const reading = await read();

      cached = { at: now(), reading };

      return reading;
    } finally {
      inFlight = null;
    }
  }

  return function readUsage(): Promise<UsageReading> {
    if (cached && now() - cached.at < READING_TTL_MS) {
      return Promise.resolve(cached.reading);
    }

    inFlight ??= readOnce();

    return inFlight;
  };
}
