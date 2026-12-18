import * as z from 'zod/mini';

import { t } from '../../openchamber/i18n/i18n.ts';
import { firstNonEmptyLine } from '../cli/cli.ts';
import { createReleaseReader } from '../updates/updates.ts';
import { parseSubcommands, runSlashCommand } from '../usage/usage.ts';

import type { AgyBinary, AgyLoginHandle, AgyLoginState, AgyRun, AgyRunExited } from '../cli/cli.types.ts';
import type { UsageReading } from '../usage/usage.types.ts';
import type {
  AccountSnapshot,
  AgyClient,
  AgyClientOptions,
  AuthStatus,
  ChangelogInfo,
  CleanPreviewOptions,
  CommandActionResult,
  CompactConversationsOptions,
  ConversationItem,
  ConversationPreviewItem,
  ConversationsPreview,
  ConversationsPreviewResult,
  ConversationsSnapshot,
  CreditsInfo,
  Deadline,
  DiagnosticsSnapshot,
  McpServerItem,
  ModelItem,
  PluginItem,
  PluginListEntry,
  RemoteControlStatus,
  ServicesSnapshot,
  SwrCached,
  SwrEntry,
  SwrLoad,
} from './commands.types.ts';

/**
 * Time limit of a read or a quick action, such as `agy models` or `agy mcp enable`.
 */
const COMMAND_TIMEOUT_MS = 12_000;

/**
 * Time limit of an action that can take a while: `conversations clean` and `compact`, `plugin install`.
 */
const LONG_COMMAND_TIMEOUT_MS = 60_000;

/**
 * Time limit of `agy update`, which downloads the new build.
 */
const UPDATE_TIMEOUT_MS = 5 * 60_000;

/**
 * How long a sign-in start waits for `agy login` to print its URL, and a code waits for `agy` to finish, before they
 * answer the current state (`starting` or `completing`); the Panel then polls the account. OpenChamber's proxy cuts a
 * request at 20 seconds.
 */
const LOGIN_REPLY_WAIT_MS = 12_000;

/**
 * The longest an account read takes: past it, a `/usage` or `/credits` still running is left out (and the read is not
 * cached), so `GET /account` answers well within OpenChamber's 20 seconds.
 */
const ACCOUNT_READ_MAX_MS = 15_000;

/**
 * What a step of the account read resolves to when the read ran out of time.
 */
const LATE: unique symbol = Symbol('late');

/**
 * The usage of an account read that ran out of time before `/usage` answered.
 */
const USAGE_LATE: UsageReading = {
  error: t('quota.timeout', { label: '/usage' }),
  installed: true,
  ok: false,
};

/**
 * Time to live of the reads that change often: account, conversations, Remote Control, MCP servers, plugins.
 */
const SHORT_CACHE_TTL_MS = 30_000;

/**
 * Time to live of the reads that change rarely: models and diagnostics.
 */
const LONG_CACHE_TTL_MS = 5 * 60_000;

/**
 * At most this many conversation lists (one per sort and limit) are cached; the oldest goes first.
 */
const CONVERSATIONS_CACHES_MAX = 8;

/**
 * Why a command did not run: no `agy` was found.
 */
const MISSING_AGY_MESSAGE = t('cli.not-installed');

/**
 * The answer of a sign-in that was cancelled or started again while it looked for `agy`.
 */
const LOGIN_SUPERSEDED: AgyLoginState = {
  message: t('account.sign-in.superseded'),
  state: 'failed',
};

/**
 * The answer of a code sent while no sign-in runs.
 */
const NO_LOGIN: AgyLoginState = {
  message: t('account.sign-in.not-started'),
  state: 'failed',
};

/**
 * The conversations list when there is none to read.
 */
const NO_CONVERSATIONS: ConversationsSnapshot = {
  items: [],
  totalCount: 0,
  totalSize: '0 B',
};

/**
 * `agy conversations compact --delete-backups --dry-run --yes`: lists the pre-compact backups, deletes nothing.
 */
const BACKUPS_ARGS: readonly string[] = ['conversations', 'compact', '--delete-backups', '--dry-run', '--yes'];

/**
 * The columns of a preview row when no header names them: the compact layout of agy 1.5.29.
 */
const PREVIEW_COLUMNS: readonly string[] = ['ID', 'SIZE', 'MODIFIED', 'TITLE'];

/**
 * A preview row's first cell: a conversation UUID.
 */
const PREVIEW_ROW_ID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}(?=\s|$)/i;

/**
 * An instance name with the page `agy` names for it, as 1.5.29 prints it:
 * `agamotto-deep-aurora (find it at https://antigravity.google.com)`.
 */
const INSTANCE_LOCATED = /^(\S+) \(find it at (\S+)\)$/;

/**
 * An `https:` URL with a host.
 */
const HTTPS_URL = /^https:\/\/[^\s/?#]+/i;

/**
 * The Remote Control status when `agy` cannot report it.
 */
const REMOTE_CONTROL_UNAVAILABLE: RemoteControlStatus = {
  active: false,
  instanceName: '',
  logHint: '',
  rawStatus: 'unavailable',
};

/**
 * `/credits`'s `command.data`.
 */
const creditsDataSchema = z.object({
  remaining_credits: z.number(),
  upgrade_uri: z.optional(z.string()),
});

/**
 * One entry of `agy plugin list --json`.
 */
const pluginEntrySchema = z.object({
  description: z.optional(z.string()),
  enabled: z.optional(z.boolean()),
  name: z.string(),
  source: z.optional(z.string()),
  version: z.optional(z.string()),
});

/**
 * `agy plugin list --json`.
 */
const pluginsListSchema = z.array(pluginEntrySchema);

/**
 * A single local plugin report from `agy plugin validate --strict --json`, including on exit 1.
 */
const validationSchema = z.object({
  findings: z.array(z.object({
    file: z.string(),
    message: z.string(),
    severity: z.enum(['error', 'warning', 'note']),
  })),
});

/**
 * Whether a run exited with code 0.
 *
 * @param run How the run ended.
 *
 * @returns `true` for a successful exit.
 */
function isSuccess(run: AgyRun): run is AgyRunExited {
  return run.kind === 'exited' && run.code === 0;
}

/**
 * The outcome of an action for the Panel: `agy`'s first line, or what went wrong. `agy` 1.5.29 prints some errors
 * (`Error: specify at least one filter …`) with exit code 0, so a first line starting `Error:` fails too.
 *
 * @param run How the run ended.
 * @param action The subcommand, for the messages.
 *
 * @returns The outcome.
 */
function summarizeRun(run: AgyRun, action: string): CommandActionResult {
  if (run.kind === 'timeout') {
    return { message: t('cli.timeout', { action }), ok: false };
  }

  if (run.kind === 'failed') {
    return { message: t('cli.start-failed', { detail: run.message }), ok: false };
  }

  const line = firstNonEmptyLine(run.stdout) || firstNonEmptyLine(run.stderr);

  return run.code === 0
    ? { message: line || t('cli.completed', { action }), ok: !line.startsWith('Error:') }
    : { message: line || t('cli.failed', { action, code: String(run.code) }), ok: false };
}

/**
 * What a load answers whether it read the value or not: the value, or its fallback.
 *
 * @param load What the load gave.
 *
 * @returns The value or the fallback.
 */
function loadedValue<T>(load: SwrLoad<T>): T {
  return load.ok ? load.value : load.fallback;
}

/**
 * The filter flags and ids of a clean or clean preview, in the order `agy conversations clean --help` lists them.
 *
 * @param options The clean's filters and ids.
 *
 * @returns The arguments after `--yes` (and `--dry-run`).
 */
function cleanFilterArgs(options: CleanPreviewOptions): string[] {
  const args: string[] = [];

  if (options.olderThan) {
    args.push('--older-than', options.olderThan);
  }

  if (options.minSize) {
    args.push('--min-size', options.minSize);
  }

  if (options.keepRecent !== undefined) {
    args.push('--keep-recent', String(options.keepRecent));
  }

  args.push(...(options.ids ?? []));

  return args;
}

/**
 * Waits for a login step, at most `LOGIN_REPLY_WAIT_MS`. The login keeps running past it: the Panel then polls the
 * account.
 *
 * @param handle The login in progress.
 * @param step The step: the URL (`waitForUrl`) or the end (`submitCode`).
 *
 * @returns The state the step resolved to, or the current state (`starting`, `completing`) at the time limit.
 */
async function waitOrStatus(handle: AgyLoginHandle, step: Promise<AgyLoginState>): Promise<AgyLoginState> {
  const { promise, resolve } = Promise.withResolvers<AgyLoginState>();

  const timer = setTimeout(() => resolve(handle.status()), LOGIN_REPLY_WAIT_MS);

  try {
    return await Promise.race([step, promise]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A promise that resolves to `LATE` after `ms`, for racing the steps of a read against its time limit.
 *
 * @param ms The time limit, in milliseconds.
 *
 * @returns The promise and `clear`, which stops its timer once the read is done.
 */
function deadline(ms: number): Deadline<typeof LATE> {
  const { promise, resolve } = Promise.withResolvers<typeof LATE>();

  const timer = setTimeout(resolve, ms, LATE);

  return { clear: () => clearTimeout(timer), late: promise };
}

/**
 * A stale-while-revalidate cache entry. Each `invalidate` starts a new generation: a load started before it is not
 * cached, and a later read does not wait for it.
 *
 * @param now The clock, in milliseconds since the epoch.
 * @param ttlMs How long a value is fresh.
 * @param load Reads the value; a failed load is never cached.
 *
 * @returns The entry.
 */
function createSwrEntry<T>(now: () => number, ttlMs: number, load: (isFresh: boolean) => Promise<SwrLoad<T>>): SwrEntry<T> {
  let cached: null | SwrCached<T> = null;
  let inFlight: null | Promise<T> = null;
  let generation = 0;

  async function loadFresh(started: number, isFresh: boolean): Promise<T> {
    try {
      const result = await load(isFresh);

      if (!result.ok) {
        return result.isFallbackPreferred ? result.fallback : (cached?.value ?? result.fallback);
      }

      if (started === generation) {
        // A value that says nothing lasting (no `agy` yet) is not kept: the next read loads again.
        cached = result.isUncached ? null : { at: now(), value: result.value };
      }

      return result.value;
    } finally {
      if (started === generation) {
        inFlight = null;
      }
    }
  }

  function refresh(isFresh: boolean): Promise<T> {
    inFlight ??= loadFresh(generation, isFresh);

    return inFlight;
  }

  function get(isFresh = false): Promise<T> {
    if (isFresh || !cached) {
      return refresh(isFresh);
    }

    if (now() - cached.at >= ttlMs) {
      void refresh(false).catch(() => {});
    }

    return Promise.resolve(cached.value);
  }

  function invalidate(): void {
    generation += 1;
    cached = null;
    inFlight = null;
  }

  return { get, invalidate };
}

/**
 * Parses `agy login --status` output into structured authentication state.
 *
 * @param stdout Standard output from `agy login --status`.
 * @param stderr Standard error from `agy login --status`.
 * @param code Process exit code.
 *
 * @returns Parsed authentication status.
 */
export function parseLoginStatus(stdout: string, stderr: string, code: null | number): AuthStatus {
  const line = firstNonEmptyLine(stdout) || firstNonEmptyLine(stderr);

  if (code !== 0) {
    return { signedIn: false, summary: line };
  }

  if (line.toLowerCase().startsWith('signed in as ')) {
    const rest = line.slice('Signed in as '.length).replace(/\.$/, '').trim();
    const openParen = rest.indexOf(' (');

    if (openParen !== -1 && rest.endsWith(')')) {
      return {
        account: rest.slice(0, openParen).trim(),
        method: rest.slice(openParen + 2, -1).trim(),
        signedIn: true,
        summary: line,
      };
    }

    if (rest.length > 0) {
      return { account: rest, signedIn: true, summary: line };
    }
  }

  return { signedIn: true, summary: line };
}

/**
 * Parses `agy models` tab-separated output into model entries.
 *
 * @param stdout Standard output from `agy models`.
 *
 * @returns Parsed model list.
 */
export function parseModelsOutput(stdout: string): readonly ModelItem[] {
  const items: ModelItem[] = [];

  for (const rawLine of stdout.split(/\r?\n/)) {
    const tabIndex = rawLine.indexOf('\t');

    if (tabIndex === -1) {
      continue;
    }

    const id = rawLine.slice(0, tabIndex).trim();
    const name = rawLine.slice(tabIndex + 1).trim();

    if (id && name) {
      items.push({ id, name });
    }
  }

  return items;
}

/**
 * Parses `agy conversations list` output into summary counts and rows.
 *
 * @param stdout Standard output from `agy conversations list`.
 *
 * @returns Parsed conversations snapshot.
 */
export function parseConversationsOutput(stdout: string): ConversationsSnapshot {
  let totalCount = 0;
  let totalSize = '0 B';
  const items: ConversationItem[] = [];

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line) {
      continue;
    }

    if (line.toLowerCase().startsWith('saved conversations:')) {
      const rest = line.slice('Saved conversations:'.length).trim();
      const open = rest.indexOf('(total ');
      const close = rest.indexOf(')', open);

      if (open !== -1 && close !== -1) {
        totalCount = Number(rest.slice(0, open).trim());
        totalSize = rest.slice(open + '(total '.length, close).trim();
      }

      continue;
    }

    const [id, size, modified, status, ...rest] = line.split(/\s{2,}/);

    if (id && size && modified && status && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(modified)) {
      items.push({
        id,
        modified,
        size,
        status,
        title: rest.join(' ').trim(),
      });
    }
  }

  return { items, totalCount, totalSize };
}

/**
 * One preview row as the Panel shows it, its cells read by the header's column names (a `ROLE` column is ignored).
 *
 * @param id The row's conversation UUID, its first cell.
 * @param columns The header's column names, upper case.
 * @param cells The row's cells.
 *
 * @returns The row.
 */
function toPreviewItem(id: string, columns: readonly string[], cells: readonly string[]): ConversationPreviewItem {
  const titleAt = columns.indexOf('TITLE');

  return {
    id,
    modified: cells[columns.indexOf('MODIFIED')] ?? '',
    size: cells[columns.indexOf('SIZE')] ?? '',
    title: titleAt === -1 ? '' : cells.slice(titleAt).join(' '),
  };
}

/**
 * Parses what `agy conversations clean --dry-run`, `compact --dry-run` and `compact --delete-backups --dry-run` print:
 * `Matched N conversation(s) to <verb> (X on disk):`, a header and one row per conversation, each starting with its
 * UUID (agy 1.5.29). `No conversations matched.` and `No pre-compact backups found.` give an empty preview. The backup
 * listing with backups is not verified, so a UUID row counts without a header too, read in the compact layout.
 *
 * @param stdout Standard output of the dry run.
 *
 * @returns The preview; `count` is the number of rows when no `Matched` line says it.
 */
export function parseConversationsPreview(stdout: string): ConversationsPreview {
  const items: ConversationPreviewItem[] = [];

  let count: null | number = null;
  let totalSize = '';
  let columns = PREVIEW_COLUMNS;

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    const matched = /^Matched (\d+) conversation/i.exec(line);

    if (matched) {
      count = Number(matched[1]);
      totalSize = /\(([^()]+) on disk\)/.exec(line)?.[1] ?? '';

      continue;
    }

    const cells = line.split(/\s{2,}/);
    const id = PREVIEW_ROW_ID.exec(line)?.[0];

    if (cells[0] === 'ID') {
      columns = Array.from(cells, (cell) => cell.toUpperCase());
    } else if (id) {
      items.push(toPreviewItem(id, columns, cells));
    }
  }

  return { count: count ?? items.length, items, totalSize: totalSize || (items.length === 0 ? '0 B' : '') };
}

/**
 * Parses `agy remote-control status` output, stdout and stderr together (agy 1.5.29 does not print every line on
 * stdout). A `Daemon status:` that is not one state word is an error, such as a missing user bus: inactive, with the
 * message kept in `rawStatus`. An instance name `not assigned yet…` is empty; `<name> (find it at <url>)` is the name,
 * and the URL when it is `https:`.
 *
 * @param output Everything `agy remote-control status` printed.
 *
 * @returns Parsed Remote Control status.
 */
export function parseRemoteControlStatus(output: string): RemoteControlStatus {
  let account = '';
  let rawStatus = 'unknown';
  let instanceName = '';
  let instanceUrl = '';
  let logHint = '';

  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (line.startsWith('Signed in as:')) {
      account = line.slice('Signed in as:'.length).trim();
    } else if (line.startsWith('Daemon status:')) {
      rawStatus = line.slice('Daemon status:'.length).trim();
    } else if (line.startsWith('Instance name:')) {
      const value = line.slice('Instance name:'.length).trim();
      const located = INSTANCE_LOCATED.exec(value);

      instanceName = located?.[1] ?? value;
      instanceUrl = located?.[2] ?? '';
    } else if (line.startsWith('Check logs with:')) {
      logHint = line.slice('Check logs with:'.length).trim();
    }
  }

  const normalized = rawStatus.toLowerCase();

  return {
    active: normalized === 'active' || normalized === 'running',
    ...(account && { account }),
    instanceName: instanceName.toLowerCase().startsWith('not assigned') ? '' : instanceName,
    ...(HTTPS_URL.test(instanceUrl) && { instanceUrl }),
    logHint,
    rawStatus,
  };
}

/**
 * Parses `agy mcp list` output into server entries. The format with servers is not verified on a real `agy` (1.5.29
 * prints `No MCP servers configured.` without any), so the parser is conservative: a server is a line of at least two
 * columns (separated by a tab or two spaces), headers and lines it cannot split are skipped, and a server is disabled
 * only when one of its columns is the word `disabled`, never because its command or URL contains it.
 *
 * @param stdout Standard output from `agy mcp list`.
 *
 * @returns Parsed MCP server list.
 */
export function parseMcpListOutput(stdout: string): readonly McpServerItem[] {
  const items: McpServerItem[] = [];

  for (const rawLine of stdout.split(/\r?\n/)) {
    const columns: string[] = [];

    for (const part of rawLine.trim().split(/\t|\s{2,}/)) {
      if (part.trim().length > 0) {
        columns.push(part.trim());
      }
    }

    const [name = '', ...rest] = columns;

    if (rest.length === 0 || /^name$/i.test(name)) {
      continue;
    }

    let enabled = true;

    for (const column of rest) {
      if (/^\W*disabled\W*$/i.test(column)) {
        enabled = false;
      }
    }

    items.push({ detail: rest.join(' · '), enabled, name });
  }

  return items;
}

/**
 * One plugin of `agy plugin list --json` as the Panel shows it; a plugin that does not say is enabled.
 *
 * @param entry The entry as `agy` lists it.
 *
 * @returns The plugin.
 */
function toPluginItem(entry: PluginListEntry): PluginItem {
  return {
    ...(entry.description !== undefined && { description: entry.description }),
    enabled: entry.enabled ?? true,
    name: entry.name,
    ...(entry.source !== undefined && { source: entry.source }),
    ...(entry.version !== undefined && { version: entry.version }),
  };
}

/**
 * Parses `agy plugin list --json` output into plugin entries.
 *
 * @param stdout JSON output from `agy plugin list --json`.
 *
 * @returns Parsed plugin list, or empty when invalid.
 */
export function parsePluginsJson(stdout: string): readonly PluginItem[] {
  try {
    const parsed = pluginsListSchema.safeParse(JSON.parse(stdout));

    return parsed.success ? Array.from(parsed.data, toPluginItem) : [];
  } catch {
    return [];
  }
}

/**
 * Parses `agy changelog` output to extract the first version and all its release notes.
 *
 * @param stdout Standard output from `agy changelog`.
 *
 * @returns Latest version and its release note bullets.
 */
export function parseChangelogOutput(stdout: string): ChangelogInfo {
  let version: null | string = null;
  const notes: string[] = [];

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line) {
      continue;
    }

    const heading = /^(\d+\.\d+\.\d+):$/.exec(line);

    if (heading?.[1]) {
      if (version !== null) {
        break;
      }

      version = heading[1];

      continue;
    }

    if (version !== null && (line.startsWith('· ') || line.startsWith('- '))) {
      notes.push(line.slice(2).trim());
    }
  }

  return { notes, version };
}

/**
 * Parses `agy --version` output (`1.5.29`) into the installed version.
 *
 * @param stdout Standard output from `agy --version`.
 *
 * @returns The first `major.minor.patch` it prints, or `null`.
 */
export function parseVersionOutput(stdout: string): null | string {
  return /\d{1,9}\.\d{1,9}\.\d{1,9}/.exec(stdout)?.[0] ?? null;
}

/**
 * Creates the high-level `agy` CLI client used by the local Service.
 *
 * @param options Process runners, the `/help` Probe, usage reader, and version metadata.
 *
 * @returns The client instance.
 */
export function createAgyClient(options: AgyClientOptions): AgyClient {
  const now = options.now ?? Date.now;
  const readRelease = createReleaseReader();
  const conversationsCaches = new Map<string, SwrEntry<ConversationsSnapshot>>();

  let activeLogin: AgyLoginHandle | null = null;
  let lastLogin: AgyLoginState | null = null;
  let loginGeneration = 0;

  async function loadOutput<T>(args: readonly string[], parse: (stdout: string) => T, empty: T): Promise<SwrLoad<T>> {
    const binary = await options.locate();

    if (!binary) {
      return { isUncached: true, ok: true, value: empty };
    }

    const run = await options.runArgs(binary, args, COMMAND_TIMEOUT_MS);

    return isSuccess(run) ? { ok: true, value: parse(run.stdout) } : { fallback: empty, ok: false };
  }

  async function readCredits(binary: AgyBinary): Promise<CreditsInfo | null> {
    const probed = await options.probe.check(binary);

    if (!probed.fit || !probed.commands.includes('credits')) {
      return null;
    }

    const answer = await runSlashCommand(options.runPrint, binary, 'credits');

    if (!answer.ok) {
      // A model turn means the build no longer runs a command `/help` lists: it is never asked anything again. A
      // timeout says only that `/credits` does not answer: the build is not asked it again.
      if (answer.cause === 'turn') {
        options.probe.markUnfit(binary, answer.error);
      } else if (answer.cause === 'timeout') {
        options.probe.dropCommand(binary, 'credits');
      }

      return null;
    }

    const data = creditsDataSchema.safeParse(answer.data);

    if (!data.success) {
      return null;
    }

    return {
      remainingCredits: data.data.remaining_credits,
      ...(data.data.upgrade_uri && { upgradeUri: data.data.upgrade_uri }),
    };
  }

  async function runAction(
    invalidate: () => void,
    command: readonly string[],
    args: readonly string[] = [],
    timeoutMs: number = COMMAND_TIMEOUT_MS,
    checkedBinary?: AgyBinary,
  ): Promise<CommandActionResult> {
    invalidate();

    try {
      const binary = checkedBinary ?? await options.locate();

      if (!binary) {
        return { message: MISSING_AGY_MESSAGE, ok: false };
      }

      const run = await options.runArgs(binary, [...command, ...args], timeoutMs);

      // Only the command belongs in failure messages, never user-supplied arguments.
      return summarizeRun(run, command.join(' '));
    } finally {
      // A read during the action may still have seen the old state, even if the action failed.
      invalidate();
    }
  }

  async function validatePlugin(target: string): Promise<CommandActionResult> {
    const binary = await options.locate();

    if (!binary) {
      return { message: MISSING_AGY_MESSAGE, ok: false };
    }

    const run = await options.runArgs(binary, ['plugin', 'validate', target, '--strict', '--json'], COMMAND_TIMEOUT_MS);

    if (run.kind !== 'exited') {
      return summarizeRun(run, 'plugin validate');
    }

    let report: unknown;

    try {
      report = JSON.parse(run.stdout);
    } catch {
      return { message: firstNonEmptyLine(run.stderr) || t('tools.plugins.no-report'), ok: false };
    }

    const parsed = validationSchema.safeParse(report);

    if (!parsed.success) {
      return { message: t('tools.plugins.bad-report'), ok: false };
    }

    const { findings } = parsed.data;

    const ok = run.code === 0 && findings.every((finding) => finding.severity === 'note');
    const details = findings.map(({ file, message, severity }) => `\n${severity}: ${file} — ${message}`).join('');

    const message = ok
      ? t('tools.plugins.validation-passed', { details })
      : t('tools.plugins.validation-failed', { details });

    return { message, ok };
  }

  async function readPreview(args: readonly string[], action: string): Promise<SwrLoad<ConversationsPreviewResult>> {
    const binary = await options.locate();

    if (!binary) {
      return { isUncached: true, ok: true, value: { message: MISSING_AGY_MESSAGE, ok: false } };
    }

    const run = await options.runArgs(binary, args, COMMAND_TIMEOUT_MS);
    const summary = summarizeRun(run, action);

    // `summarizeRun` fails a first line `Error:` that exits 0, as for an action.
    return summary.ok && run.kind === 'exited'
      ? { ok: true, value: { ok: true, preview: parseConversationsPreview(run.stdout) } }
      : { fallback: { message: summary.message, ok: false }, ok: false };
  }

  function currentLogin(): AgyLoginState | null {
    return activeLogin ? activeLogin.status() : lastLogin;
  }

  async function readAccount(late: Promise<typeof LATE>, isFresh: boolean): Promise<SwrLoad<AccountSnapshot>> {
    const binary = await options.locate();

    if (!binary) {
      return {
        isUncached: true,
        ok: true,
        value: {
          auth: { error: MISSING_AGY_MESSAGE, signedIn: false, summary: '' },
          binaryPath: null,
          credits: null,
          installed: false,
          login: currentLogin(),
          usage: await options.usage.get(),
        },
      };
    }

    // `/usage` and `login --status` run together; `/credits` only for a signed-in user.
    const [usageOrLate, statusRun] = await Promise.all([
      Promise.race([options.usage.get(isFresh && !activeLogin), late]),
      options.runArgs(binary, ['login', '--status'], COMMAND_TIMEOUT_MS),
    ]);

    const usage = usageOrLate === LATE ? USAGE_LATE : usageOrLate;

    if (statusRun.kind !== 'exited') {
      const auth: AuthStatus = { error: summarizeRun(statusRun, 'login --status').message, signedIn: false, summary: '' };

      const value = { auth, binaryPath: binary.path, credits: null, installed: true, login: currentLogin(), usage };

      return { fallback: value, ok: false };
    }

    const auth = parseLoginStatus(statusRun.stdout, statusRun.stderr, statusRun.code);
    // Out of time already, `/credits` is not started.
    const creditsOrLate = usageOrLate !== LATE && auth.signedIn ? await Promise.race([readCredits(binary), late]) : null;
    const credits = creditsOrLate === LATE ? null : creditsOrLate;
    const value = { auth, binaryPath: binary.path, credits, installed: true, login: currentLogin(), usage };

    // A read that ran out of time answers what it has, newer than anything cached, but is not cached.
    return usageOrLate === LATE || creditsOrLate === LATE
      ? { fallback: value, isFallbackPreferred: true, ok: false }
      : { ok: true, value };
  }

  async function loadAccount(isFresh: boolean): Promise<SwrLoad<AccountSnapshot>> {
    const { clear, late } = deadline(ACCOUNT_READ_MAX_MS);

    try {
      return await readAccount(late, isFresh);
    } finally {
      clear();
    }
  }

  async function loadRemoteControl(): Promise<SwrLoad<RemoteControlStatus>> {
    const binary = await options.locate();

    if (!binary) {
      return { isUncached: true, ok: true, value: REMOTE_CONTROL_UNAVAILABLE };
    }

    const run = await options.runArgs(binary, ['remote-control', 'status'], COMMAND_TIMEOUT_MS);

    // `status` may exit non-zero for a stopped daemon: any exit is an answer.
    return run.kind === 'exited'
      ? { ok: true, value: parseRemoteControlStatus(`${run.stdout}\n${run.stderr}`) }
      : { fallback: REMOTE_CONTROL_UNAVAILABLE, ok: false };
  }

  async function loadServices(binary: AgyBinary | null): Promise<SwrLoad<null | ServicesSnapshot>> {
    if (!binary) {
      return { isUncached: true, ok: true, value: null };
    }

    const help = await options.runArgs(binary, ['--help'], 3000);

    if (!isSuccess(help)) {
      return { fallback: null, isFallbackPreferred: true, ok: false };
    }

    const supported = parseSubcommands(`${help.stdout}\n${help.stderr}`).includes('server');
    const run = supported && await options.runArgs(binary, ['server', 'status'], 8000);
    const output = run && isSuccess(run) ? run.stdout : '';
    const status = /^Status:[ \t]*(active|running|inactive)[ \t]*$/im.exec(output)?.[1]?.toLowerCase();
    const turns = /^Active turns:[ \t]*(\d{1,8})[ \t]*$/im.exec(output);

    let server: ServicesSnapshot['server'] = supported ? 'unknown' : 'unsupported';

    if (status) {
      server = status === 'inactive' ? 'inactive' : 'active';
    }

    const value: ServicesSnapshot = {
      server,
      serverVersion: /^Server version:[ \t]*(\d{1,9}\.\d{1,9}\.\d{1,9})[ \t]*$/im.exec(output)?.[1] ?? null,
      turns: turns ? Number(turns[1]) : null,
    };

    return { isUncached: value.server === 'unknown', ok: true, value };
  }

  async function loadDiagnostics(): Promise<SwrLoad<DiagnosticsSnapshot>> {
    const [binary, globalPlugin] = await Promise.all([options.locate(), options.checkGlobalPlugin()]);

    if (!binary) {
      return {
        isUncached: true,
        ok: true,
        value: {
          agyVersion: null,
          binaryPath: null,
          bundledPluginVersion: options.bundledPluginVersion,
          changelogNotes: [],
          extensionVersion: options.extensionVersion,
          globalPlugin,
          installed: false,
        },
      };
    }

    const [versionRun, changelogRun] = await Promise.all([
      options.runArgs(binary, ['--version'], COMMAND_TIMEOUT_MS),
      options.runArgs(binary, ['changelog'], COMMAND_TIMEOUT_MS),
    ]);

    const value: DiagnosticsSnapshot = {
      agyVersion: isSuccess(versionRun) ? parseVersionOutput(versionRun.stdout) : null,
      binaryPath: binary.path,
      bundledPluginVersion: options.bundledPluginVersion,
      changelogNotes: isSuccess(changelogRun) ? parseChangelogOutput(changelogRun.stdout).notes : [],
      extensionVersion: options.extensionVersion,
      globalPlugin,
      installed: true,
    };

    return isSuccess(versionRun) && isSuccess(changelogRun) ? { ok: true, value } : { fallback: value, ok: false };
  }

  const accountCache = createSwrEntry(now, SHORT_CACHE_TTL_MS, loadAccount);
  const modelsCache = createSwrEntry(now, LONG_CACHE_TTL_MS, () => loadOutput(['models'], parseModelsOutput, []));
  const remoteControlCache = createSwrEntry(now, SHORT_CACHE_TTL_MS, loadRemoteControl);
  const servicesCache = createSwrEntry(now, SHORT_CACHE_TTL_MS, async () => loadServices(await options.locate()));
  const mcpCache = createSwrEntry(now, SHORT_CACHE_TTL_MS, () => loadOutput(['mcp', 'list'], parseMcpListOutput, []));

  const pluginsCache = createSwrEntry(now, SHORT_CACHE_TTL_MS, () => {
    return loadOutput(['plugin', 'list', '--json'], parsePluginsJson, []);
  });

  const diagnosticsCache = createSwrEntry(now, LONG_CACHE_TTL_MS, loadDiagnostics);

  const backupsCache = createSwrEntry(now, SHORT_CACHE_TTL_MS, () => {
    return readPreview(BACKUPS_ARGS, 'conversations compact --delete-backups --dry-run');
  });

  function invalidateSession(): void {
    accountCache.invalidate();
    modelsCache.invalidate();
    remoteControlCache.invalidate();
    servicesCache.invalidate();
    options.usage.invalidate();
  }

  function invalidateBuild(): void {
    diagnosticsCache.invalidate();
    invalidateSession();
  }

  function invalidateConversations(): void {
    conversationsCaches.clear();
    backupsCache.invalidate();
  }

  async function getAccount(isFresh = false): Promise<AccountSnapshot> {
    const snapshot = await accountCache.get(isFresh);

    return { ...snapshot, login: currentLogin() };
  }

  function watchLogin(handle: AgyLoginHandle): void {
    function onLoginDone(state: AgyLoginState): void {
      // However a login ends, even cancelled, `agy` may have signed in or out meanwhile.
      invalidateSession();

      // A login cancelled or replaced meanwhile is no longer this client's.
      if (activeLogin !== handle) {
        return;
      }

      activeLogin = null;
      lastLogin = state;
    }

    // `done` never rejects.
    void handle.done.then(onLoginDone);
  }

  function cancelLogin(): void {
    loginGeneration += 1;
    activeLogin?.cancel();
    activeLogin = null;
    lastLogin = null;
  }

  async function startLogin(): Promise<AgyLoginState> {
    cancelLogin();
    accountCache.invalidate();

    const generation = loginGeneration;
    const binary = await options.locate();

    // Only the latest start (or cancel) wins: an older start that finds `agy` later starts nothing.
    if (generation !== loginGeneration) {
      return LOGIN_SUPERSEDED;
    }

    if (!binary) {
      return { message: MISSING_AGY_MESSAGE, state: 'failed' };
    }

    const handle = options.startLogin(binary);

    activeLogin = handle;
    watchLogin(handle);

    return waitOrStatus(handle, handle.waitForUrl());
  }

  function submitLoginCode(code: string): Promise<AgyLoginState> {
    // A finished login clears itself (`watchLogin`), and its `done` settles before this resolves.
    return activeLogin ? waitOrStatus(activeLogin, activeLogin.submitCode(code)) : Promise.resolve(NO_LOGIN);
  }

  function listConversations(sort: 'age' | 'size', limit: number, isFresh = false): Promise<ConversationsSnapshot> {
    const key = `${sort}:${limit}`;
    const known = conversationsCaches.get(key);

    if (known) {
      return known.get(isFresh);
    }

    if (conversationsCaches.size >= CONVERSATIONS_CACHES_MAX) {
      const oldest = conversationsCaches.keys().take(1);

      for (const evicted of oldest) {
        conversationsCaches.delete(evicted);
      }
    }

    const args = ['conversations', 'list', '--sort', sort, '--limit', String(limit)];
    const entry = createSwrEntry(now, SHORT_CACHE_TTL_MS, () => loadOutput(args, parseConversationsOutput, NO_CONVERSATIONS));

    conversationsCaches.set(key, entry);

    return entry.get(isFresh);
  }

  async function previewCleanConversations(cleanOptions: CleanPreviewOptions): Promise<ConversationsPreviewResult> {
    const args = ['conversations', 'clean', '--dry-run', '--yes', ...cleanFilterArgs(cleanOptions)];

    return loadedValue(await readPreview(args, 'conversations clean --dry-run'));
  }

  async function previewCompactConversations(
    compactOptions: CompactConversationsOptions,
  ): Promise<ConversationsPreviewResult> {
    const args = ['conversations', 'compact', '--dry-run', '--yes', ...(compactOptions.ids ?? [])];

    return loadedValue(await readPreview(args, 'conversations compact --dry-run'));
  }

  return {
    addMcpServer: ({ args = [], name, target, type }) => {
      return runAction(mcpCache.invalidate, ['mcp', 'add'], ['--type', type, name, '--', target, ...args]);
    },
    cancelLogin,
    cleanConversations: (clean) => {
      const dryRun = clean.dryRun ? ['--dry-run'] : [];
      const args = ['--yes', ...dryRun, ...cleanFilterArgs(clean)];

      return runAction(invalidateConversations, ['conversations', 'clean'], args, LONG_COMMAND_TIMEOUT_MS);
    },
    compactConversations: ({ ids = [] }) => {
      return runAction(invalidateConversations, ['conversations', 'compact'], ['--yes', ...ids], LONG_COMMAND_TIMEOUT_MS);
    },
    deleteCompactBackups: ({ ids = [] }) =>
      runAction(
        invalidateConversations,
        ['conversations', 'compact', '--delete-backups'],
        ['--yes', ...ids],
        LONG_COMMAND_TIMEOUT_MS,
      ),
    getAccount,
    getDiagnostics: diagnosticsCache.get,
    getRemoteControl: remoteControlCache.get,
    getServices: servicesCache.get,
    getUpdate: async () => {
      const binary = await options.locate();
      const run = binary && await options.runArgs(binary, ['--version'], 3000);
      const installed = run && isSuccess(run) ? /^\d{1,9}\.\d{1,9}\.\d{1,9}$/.exec(run.stdout.trim())?.[0] ?? null : null;
      const published = installed && await readRelease();
      const isAvailable = Boolean(installed && published && published.localeCompare(installed, 'en', { numeric: true }) > 0);

      return { available: isAvailable, installed, published };
    },
    importPlugins: (source) => {
      return runAction(pluginsCache.invalidate, ['plugin', 'import', source]);
    },
    installPlugin: (target) => {
      return runAction(pluginsCache.invalidate, ['plugin', 'install'], [target], LONG_COMMAND_TIMEOUT_MS);
    },
    listCompactBackups: backupsCache.get,
    listConversations,
    listMcpServers: mcpCache.get,
    listModels: modelsCache.get,
    listPlugins: pluginsCache.get,
    logout: () => {
      cancelLogin();

      return runAction(invalidateSession, ['logout']);
    },
    previewCleanConversations,
    previewCompactConversations,
    removeMcpServer: (name) => {
      return runAction(mcpCache.invalidate, ['mcp', 'remove'], [name]);
    },
    runUpdate: () => {
      return runAction(invalidateBuild, ['update'], [], UPDATE_TIMEOUT_MS);
    },
    setRemoteControl: (input) => {
      const args: string[] = [];

      if (input.action === 'start') {
        if (input.session) {
          args.push('--session');
        }

        if (input.name) {
          args.push('--name', input.name);
        }
      }

      return runAction(remoteControlCache.invalidate, ['remote-control', input.action], args);
    },
    setServer: async (action) => {
      const binary = await options.locate();
      const services = loadedValue(await loadServices(binary));
      const expected = action === 'start' ? 'inactive' : 'active';

      if (!binary || services?.server !== expected) {
        return { message: t('services.unavailable'), ok: false };
      }

      const args = action === 'restart' ? ['--wait'] : [];

      return runAction(servicesCache.invalidate, ['server', action], args, LONG_COMMAND_TIMEOUT_MS, binary);
    },
    startLogin,
    submitLoginCode,
    toggleMcpServer: (name, enabled) => {
      return runAction(mcpCache.invalidate, ['mcp', enabled ? 'enable' : 'disable'], [name]);
    },
    togglePlugin: (name, enabled) => {
      return runAction(pluginsCache.invalidate, ['plugin', enabled ? 'enable' : 'disable'], [name]);
    },
    undoCompactConversations: (ids) => {
      return runAction(
        invalidateConversations,
        ['conversations', 'compact', '--undo'],
        ['--yes', ...ids],
        LONG_COMMAND_TIMEOUT_MS,
      );
    },
    uninstallPlugin: (name) => {
      return runAction(pluginsCache.invalidate, ['plugin', 'uninstall'], [name]);
    },
    validatePlugin,
  };
}
