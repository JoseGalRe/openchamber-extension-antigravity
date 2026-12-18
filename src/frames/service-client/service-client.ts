import { HostRequestError } from '@openchamber/sdk';
import * as z from 'zod/mini';

import { QUOTA_WINDOWS } from '../../openchamber/i18n/i18n.messages.ts';
import { localizedTextSchema, messageText, translate } from '../../openchamber/i18n/i18n.ts';
import { FAILURE_MESSAGES } from '../locale/locale.messages.ts';

import type { AgyLoginState } from '../../agy/cli/cli.types.ts';
import type {
  AccountSnapshot,
  ActionReply,
  CommandActionResult,
  ConversationsPreview,
  ConversationsSnapshot,
  DiagnosticsSnapshot,
  RemoteControlStatus,
  UpdateSnapshot,
} from '../../agy/commands/commands.types.ts';
import type { UsageGroup, UsageReading } from '../../agy/usage/usage.types.ts';
import type { Translator } from '../../openchamber/i18n/i18n.types.ts';
import type { FrameMessage } from '../locale/locale.types.ts';
import type {
  AntigravityApi,
  FrameServiceHost,
  PanelServices,
  QuotaMeterItem,
  ServiceFailure,
  ServiceResult,
} from './service-client.types.ts';
import type { GuestRequest } from '@openchamber/sdk';

const messageSchema = z.union([z.string(), localizedTextSchema]);

const actionResultSchema = z.object({
  message: messageSchema,
  ok: z.boolean(),
});

const actionReplySchema: z.ZodMiniType<ActionReply> = z.union([
  z.object({ jobId: z.string(), pending: z.literal(true) }),
  actionResultSchema,
]);

/**
 * How often a pending job is asked for its result.
 */
const JOB_POLL_MS = 2000;

/**
 * Polls before a pending job is reported as still running: about 6.5 minutes, past `agy update`'s longest run.
 */
const JOB_POLL_LIMIT = 195;

const okSchema = z.object({
  ok: z.boolean(),
});

const loginStateSchema: z.ZodMiniType<AgyLoginState> = z.union([
  z.object({ state: z.literal('starting') }),
  z.object({ state: z.literal('awaiting-code'), url: z.string() }),
  z.object({ state: z.literal('completing'), url: z.string() }),
  z.object({ state: z.literal('succeeded') }),
  z.object({ message: messageSchema, state: z.literal('failed') }),
]);

const usageBucketSchema = z.object({
  id: z.string(),
  remaining_fraction: z.optional(z.number()),
  reset_time: z.exactOptional(z.string()),
  window: z.string(),
});

const usageGroupSchema = z.object({
  buckets: z.array(usageBucketSchema),
  name: z.string(),
});

const usageReadingSchema: z.ZodMiniType<UsageReading> = z.union([
  z.object({ groups: z.array(usageGroupSchema), ok: z.literal(true) }),
  z.object({ error: messageSchema, installed: z.boolean(), ok: z.literal(false) }),
]);

const authStatusSchema = z.object({
  account: z.exactOptional(z.string()),
  error: z.exactOptional(messageSchema),
  method: z.exactOptional(z.string()),
  signedIn: z.boolean(),
  summary: z.string(),
});

const creditsSchema = z.object({
  remainingCredits: z.number(),
  upgradeUri: z.exactOptional(z.string()),
});

const accountSnapshotSchema: z.ZodMiniType<AccountSnapshot> = z.object({
  auth: authStatusSchema,
  binaryPath: z.nullable(z.string()),
  credits: z.nullable(creditsSchema),
  installed: z.boolean(),
  login: z.nullable(loginStateSchema),
  machine: z.exactOptional(z.string()),
  usage: usageReadingSchema,
});

const conversationItemSchema = z.object({
  id: z.string(),
  modified: z.string(),
  size: z.string(),
  status: z.string(),
  title: z.string(),
});

const conversationsSnapshotSchema: z.ZodMiniType<ConversationsSnapshot> = z.object({
  items: z.array(conversationItemSchema),
  totalCount: z.number(),
  totalSize: z.string(),
});

const conversationsPreviewSchema: z.ZodMiniType<ConversationsPreview> = z.object({
  count: z.number(),
  items: z.array(z.object({ id: z.string(), modified: z.string(), size: z.string(), title: z.string() })),
  totalSize: z.string(),
});

const servicesSchema: z.ZodMiniType<PanelServices> = z.object({
  machine: z.string(),
  server: z.enum(['active', 'inactive', 'unknown', 'unsupported']),
  serverVersion: z.nullable(z.string()),
  turns: z.nullable(z.number()),
});

const updateSchema: z.ZodMiniType<UpdateSnapshot> = z.object({
  available: z.boolean(),
  installed: z.nullable(z.string()),
  published: z.nullable(z.string()),
});

const remoteControlSchema: z.ZodMiniType<RemoteControlStatus> = z.object({
  account: z.optional(z.string()),
  active: z.boolean(),
  instanceName: z.string(),
  instanceUrl: z.exactOptional(z.string()),
  logHint: z.string(),
  rawStatus: z.string(),
});

const modelsResponseSchema = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string() })),
});

const mcpResponseSchema = z.object({
  items: z.array(z.object({ detail: z.string(), enabled: z.boolean(), name: z.string() })),
});

const pluginsResponseSchema = z.object({
  items: z.array(
    z.object({
      description: z.exactOptional(z.string()),
      enabled: z.boolean(),
      name: z.string(),
      source: z.exactOptional(z.string()),
      version: z.exactOptional(z.string()),
    }),
  ),
});

const diagnosticsSchema: z.ZodMiniType<DiagnosticsSnapshot> = z.object({
  agyVersion: z.nullable(z.string()),
  binaryPath: z.nullable(z.string()),
  bundledPluginVersion: z.string(),
  changelogNotes: z.array(z.string()),
  extensionVersion: z.string(),
  globalPlugin: z.object({
    hasDuplicate: z.boolean(),
    location: z.nullable(z.string()),
  }),
  installed: z.boolean(),
});

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function failureOf(error: unknown): ServiceFailure {
  if (!(error instanceof HostRequestError)) {
    return 'unreachable';
  }

  switch (error.code) {
    case 'DISABLED': {
      return 'paused';
    }

    case 'NO_SERVICE':
    case 'NOT_GRANTED': {
      return 'needs-approval';
    }

    case 'SERVICE_FAILED': {
      return 'service-failed';
    }

    default: {
      return 'unreachable';
    }
  }
}

function refusalMessage(body: unknown): FrameMessage {
  const record = body !== null && typeof body === 'object' && 'message' in body ? body : null;

  const message = messageSchema.safeParse(record?.message);

  return message.success && message.data ? message.data : FAILURE_MESSAGES.refused;
}

/**
 * Formats a quota reset timestamp for display.
 *
 * @param resetTime Optional ISO timestamp returned by `agy /usage`.
 * @param language Host locale for the date and label.
 *
 * @returns Short reset label or `Not started` when unused.
 */
export function formatResetTime(resetTime = '', language = 'en'): string {
  const t: Translator = translate.bind(null, language);
  const parsed = Date.parse(resetTime);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return t('quota.not-started');
  }

  const formatted = new Date(parsed).toLocaleString(language, {
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
  });

  return `${t('quota.resets')} ${formatted}`;
}

/**
 * Formats a quota reset timestamp in full, with weekday, year, seconds and time zone, for a tooltip.
 *
 * @param resetTime Optional ISO timestamp returned by `agy /usage`.
 * @param language Host locale for the date and label.
 *
 * @returns The exact reset date and time, or `null` when the window is unused.
 */
export function formatResetTitle(resetTime = '', language = 'en'): null | string {
  const parsed = Date.parse(resetTime);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  const t: Translator = translate.bind(null, language);
  const formatted = new Date(parsed).toLocaleString(language, { dateStyle: 'full', timeStyle: 'long' });

  return `${t('quota.resets')} ${formatted}`;
}

function isGeminiGroup(group: UsageGroup): boolean {
  return group.buckets.some((bucket) => bucket.id.startsWith('gemini-'));
}

function meterTone(usedPercent: null | number): 'error' | 'primary' | 'warning' {
  if (usedPercent === null) {
    return 'primary';
  }

  if (usedPercent >= 90) {
    return 'error';
  }

  return usedPercent >= 70 ? 'warning' : 'primary';
}

/**
 * Converts a `UsageReading` into ordered `QuotaMeterItem` rows: Gemini windows first, named `Gemini (<window>)`, then
 * every other group's windows, named `Others (<window>)`. A second group with a window already named keeps its own
 * name, `<group name> (<window>)`, as the Usage card does.
 *
 * @param usage Usage reading returned by the local Service.
 * @param language Host locale for dates and window labels.
 *
 * @returns Ordered meter rows for UI display.
 */
export function formatQuotaMeters(usage: UsageReading, language = 'en'): readonly QuotaMeterItem[] {
  if (!usage.ok) {
    return [];
  }

  const t: Translator = translate.bind(null, language);

  const items: QuotaMeterItem[] = [];
  const taken = new Set<string>();

  const sortedGroups = usage.groups.toSorted((first, second) => Number(isGeminiGroup(second)) - Number(isGeminiGroup(first)));

  for (const group of sortedGroups) {
    const prefix = isGeminiGroup(group) ? 'Gemini' : t('quota.others');

    for (const [windowKey, windowLabel] of QUOTA_WINDOWS) {
      const bucket = group.buckets.find((candidate) => candidate.window === windowKey);

      if (!bucket) {
        continue;
      }

      const window = messageText(windowLabel, t);
      const preferred = `${prefix} (${window})`;
      const label = taken.has(preferred) ? `${group.name} (${window})` : preferred;

      const used = bucket.remaining_fraction === undefined
        ? null
        : Math.round(Math.min(100, Math.max(0, (1 - bucket.remaining_fraction) * 100)) * 10) / 10;

      taken.add(label);

      items.push({
        label,
        resetLabel: formatResetTime(bucket.reset_time, language),
        resetTitle: formatResetTitle(bucket.reset_time, language),
        tone: meterTone(used),
        usedPercent: used,
      });
    }
  }

  return items;
}

/**
 * Whether `url` is an absolute `https:` URL suitable for opening from external CLI text.
 *
 * @param url Candidate URL from the local service.
 *
 * @returns `true` for an HTTPS URL without credentials, control characters or invisible format characters.
 */
export function isHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);

    return parsed.protocol === 'https:' && !parsed.username && !parsed.password && !/[\p{Cc}\p{Cf}]/u.test(url);
  } catch {
    return false;
  }
}

/**
 * The URL when it is an absolute `https:` URL, so a frame offers to open only what the host may open.
 *
 * @param url Optional candidate URL from the local service.
 *
 * @returns `url` when it is a parseable `https:` URL, else `undefined`.
 */
export function httpsUrlOf(url: string | undefined): string | undefined {
  return url !== undefined && isHttpsUrl(url) ? url : undefined;
}

function withFresh(path: string, isFresh?: boolean): string {
  if (!isFresh) {
    return path;
  }

  return path.includes('?') ? `${path}&fresh=1` : `${path}?fresh=1`;
}

/**
 * Creates the typed API client used by the Panel and Work Status frames to call the local Service.
 *
 * @param host OpenChamber frame host providing `serviceRequest`.
 *
 * @returns Typed API methods.
 */
export function createAntigravityApi(host: FrameServiceHost): AntigravityApi {
  const sleepers = new Set<() => void>();

  let isDisposed = false;

  /**
   * Waits `ms`, or less when the client is disposed meanwhile.
   *
   * @param ms Time to wait.
   *
   * @returns `true` after the full wait, `false` when disposed.
   */
  function didWaitFully(ms: number): Promise<boolean> {
    function wait(resolve: (isAwake: boolean) => void): void {
      let timer: ReturnType<typeof setTimeout> | undefined;

      function wake(): void {
        clearTimeout(timer);
        sleepers.delete(wake);
        resolve(false);
      }

      function ring(): void {
        sleepers.delete(wake);
        resolve(true);
      }

      sleepers.add(wake);
      timer = setTimeout(ring, ms);
    }

    return isDisposed ? Promise.resolve(false) : new Promise(wait);
  }

  function dispose(): void {
    isDisposed = true;

    for (const wake of sleepers) {
      wake();
    }
  }

  /**
   * Sends one request to the Service and validates its answer.
   *
   * @param request_ The request.
   * @param schema Schema of a successful answer.
   * @param notFound Failure to report for a 404, instead of the Service's refusal message.
   *
   * @returns The parsed answer, or a failure.
   */
  async function request<T>(
    request_: GuestRequest,
    schema: z.ZodMiniType<T>,
    notFound?: ServiceFailure,
  ): Promise<ServiceResult<T>> {
    let status: number;
    let text: string;

    try {
      ({ body: text, status } = await host.serviceRequest({ ...request_, query: { messages: 'deferred' } }));
    } catch (error: unknown) {
      const failure = failureOf(error);

      return { failure, message: FAILURE_MESSAGES[failure], ok: false };
    }

    if (status === 404 && notFound) {
      return { failure: notFound, message: FAILURE_MESSAGES[notFound], ok: false };
    }

    const body = parseJson(text);

    // 409 and 429 `BUSY` (another action on that resource, or too many running) carry the Service's own message.
    if (status >= 400) {
      return { failure: 'refused', message: refusalMessage(body), ok: false };
    }

    const parsed = schema.safeParse(body);

    // A pending job may come back as 202 Accepted.
    return status < 300 && parsed.success
      ? { ok: true, value: parsed.data }
      : { failure: 'bad-answer', message: FAILURE_MESSAGES['bad-answer'], ok: false };
  }

  function post<T>(path: string, payload: unknown, schema: z.ZodMiniType<T>): Promise<ServiceResult<T>> {
    return request({ body: JSON.stringify(payload), method: 'POST', path }, schema);
  }

  async function list<T>(
    path: string,
    schema: z.ZodMiniType<{ items: T[] }>,
    isFresh?: boolean,
  ): Promise<ServiceResult<readonly T[]>> {
    const result = await request({ method: 'GET', path: withFresh(path, isFresh) }, schema);

    return result.ok ? { ok: true, value: result.value.items } : result;
  }

  async function act(path: string, payload: unknown): Promise<ServiceResult<CommandActionResult>> {
    let reply = await post(path, payload, actionReplySchema);

    for (let pollsLeft = JOB_POLL_LIMIT; ; pollsLeft -= 1) {
      if (!reply.ok) {
        return reply;
      }

      if (!('pending' in reply.value)) {
        return { ok: true, value: reply.value };
      }

      if (pollsLeft <= 0) {
        return { failure: 'still-running', message: FAILURE_MESSAGES['still-running'], ok: false };
      }

      const { jobId } = reply.value;

      // Each poll waits for the one before it: a job is asked once every 2 seconds, never twice at once.
      if (!(await didWaitFully(JOB_POLL_MS))) {
        return { failure: 'cancelled', message: FAILURE_MESSAGES.cancelled, ok: false };
      }

      // A 404: the Service restarted or dropped the finished job, so its result is gone.
      reply = await request(
        { method: 'GET', path: `/jobs?id=${encodeURIComponent(jobId)}` },
        actionReplySchema,
        'job-lost',
      );
    }
  }

  return {
    addMcpServer: (input) => {
      return act('/mcp/add', input);
    },
    cancelLogin: () => {
      return post('/login/cancel', {}, okSchema);
    },
    cleanConversations: (options) => {
      return act('/conversations/clean', options);
    },
    compactConversations: (options) => {
      return act('/conversations/compact', options);
    },
    deleteBackups: (ids) => {
      return act('/conversations/compact/delete-backups', { ids });
    },
    dispose,
    getAccount: (isFresh) => {
      return request({ method: 'GET', path: withFresh('/account', isFresh) }, accountSnapshotSchema);
    },
    getDiagnostics: (isFresh) => {
      return request({ method: 'GET', path: withFresh('/diagnostics', isFresh) }, diagnosticsSchema);
    },
    getRemoteControl: (isFresh) => {
      return request({ method: 'GET', path: withFresh('/remote-control', isFresh) }, remoteControlSchema);
    },
    getServices: (isFresh) => {
      return request({ method: 'GET', path: withFresh('/services', isFresh) }, servicesSchema);
    },
    getUpdate: () => {
      return request({ method: 'GET', path: '/updates' }, updateSchema);
    },
    importPlugins: (source) => {
      return act('/plugins/import', { source });
    },
    installPlugin: (target) => {
      return act('/plugins/install', { target });
    },
    listBackups: (isFresh) => {
      return request({ method: 'GET', path: withFresh('/conversations/backups', isFresh) }, conversationsPreviewSchema);
    },
    listConversations: (sort, limit, isFresh) => {
      return request(
        { method: 'GET', path: withFresh(`/conversations?sort=${sort}&limit=${limit}`, isFresh) },
        conversationsSnapshotSchema,
      );
    },
    listMcpServers: (isFresh) => {
      return list('/mcp', mcpResponseSchema, isFresh);
    },
    listModels: (isFresh) => {
      return list('/models', modelsResponseSchema, isFresh);
    },
    listPlugins: (isFresh) => {
      return list('/plugins', pluginsResponseSchema, isFresh);
    },
    logout: () => {
      return act('/logout', {});
    },
    previewClean: (options) => {
      return post('/conversations/clean/preview', options, conversationsPreviewSchema);
    },
    previewCompact: (options) => {
      return post('/conversations/compact/preview', options, conversationsPreviewSchema);
    },
    removeMcpServer: (name) => {
      return act('/mcp/remove', { name });
    },
    runUpdate: () => {
      return act('/update', {});
    },
    setRemoteControl: (input) => {
      return act('/remote-control', input);
    },
    setServer: (action) => {
      return act('/services/server', { action });
    },
    startLogin: () => {
      return post('/login/start', {}, loginStateSchema);
    },
    submitLoginCode: (code) => {
      return post('/login/code', { code }, loginStateSchema);
    },
    toggleMcpServer: (name, enabled) => {
      return act('/mcp/toggle', { enabled, name });
    },
    togglePlugin: (name, enabled) => {
      return act('/plugins/toggle', { enabled, name });
    },
    undoCompact: (ids) => {
      return act('/conversations/compact/undo', { ids });
    },
    uninstallPlugin: (name) => {
      return act('/plugins/uninstall', { name });
    },
    validatePlugin: (target) => {
      return post('/plugins/validate', { target }, actionResultSchema);
    },
  };
}
