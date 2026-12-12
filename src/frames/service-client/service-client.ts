import { HostRequestError } from '@openchamber/sdk';
import * as z from 'zod/mini';

import type { AgyLoginState } from '../../agy/cli/cli.types.ts';
import type {
  AccountSnapshot,
  ActionReply,
  AddMcpServerInput,
  CleanConversationsOptions,
  CommandActionResult,
  CompactConversationsOptions,
  ConversationsPreview,
  ConversationsSnapshot,
  DiagnosticsSnapshot,
  McpServerItem,
  ModelItem,
  PendingAction,
  PluginItem,
  RemoteControlStatus,
} from '../../agy/commands/commands.types.ts';
import type { UsageReading } from '../../agy/usage/usage.types.ts';
import type {
  AntigravityApi,
  CleanPreviewOptions,
  FrameServiceHost,
  MeterBucket,
  MeterGroup,
  QuotaMeterItem,
  ServiceFailure,
  ServiceResult,
} from './service-client.types.ts';
import type { GuestRequest } from '@openchamber/sdk';

/**
 * Fallback messages shown when a service call fails without a server message.
 */
export const SERVICE_FAILURE_TEXT: Readonly<Record<ServiceFailure, string>> = {
  'bad-answer': 'The local service answered with something unexpected.',
  'cancelled': 'The panel closed before the action finished.',
  'job-lost': 'The result of this action was lost; refresh to see the current state.',
  'needs-approval': 'Allow the local service for Antigravity in Settings → Extensions.',
  'paused': 'Antigravity is paused in Settings → Extensions.',
  'refused': 'The local service refused the request.',
  'service-failed': 'The local service stopped. It restarts on the next refresh.',
  'still-running': 'Still running in agy; refresh later.',
  'unreachable': 'Could not reach the local service.',
};

const actionResultSchema = z.object({
  message: z.string(),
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
  z.object({ message: z.string(), state: z.literal('failed') }),
]);

const usageBucketSchema = z.object({
  id: z.string(),
  remaining_fraction: z.number(),
  reset_time: z.exactOptional(z.string()),
  window: z.string(),
});

const usageGroupSchema = z.object({
  buckets: z.array(usageBucketSchema),
  name: z.string(),
});

const usageReadingSchema: z.ZodMiniType<UsageReading> = z.union([
  z.object({ groups: z.array(usageGroupSchema), ok: z.literal(true) }),
  z.object({ error: z.string(), installed: z.boolean(), ok: z.literal(false) }),
]);

const authStatusSchema = z.object({
  account: z.exactOptional(z.string()),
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

const remoteControlSchema: z.ZodMiniType<RemoteControlStatus> = z.object({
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

function refusalMessage(body: unknown): string {
  const record = body !== null && typeof body === 'object' && 'message' in body ? body : null;

  return typeof record?.message === 'string' && record.message ? record.message : SERVICE_FAILURE_TEXT.refused;
}

/**
 * Formats a quota reset timestamp for display.
 *
 * @param resetTime Optional ISO timestamp returned by `agy /usage`.
 *
 * @returns Short reset label or `Not started` when unused.
 */
export function formatResetTime(resetTime = ''): string {
  const parsed = Date.parse(resetTime);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 'Not started';
  }

  const formatted = new Date(parsed).toLocaleString(undefined, {
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
  });

  return `Resets ${formatted}`;
}

/**
 * Formats a quota reset timestamp in full, with weekday, year, seconds and time zone, for a tooltip.
 *
 * @param resetTime Optional ISO timestamp returned by `agy /usage`.
 *
 * @returns The exact reset date and time, or `null` when the window is unused.
 */
export function formatResetTitle(resetTime = ''): null | string {
  const parsed = Date.parse(resetTime);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  const formatted = new Date(parsed).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'long' });

  return `Resets ${formatted}`;
}

function isGeminiGroup(group: MeterGroup): boolean {
  for (const bucket of group.buckets) {
    if (bucket.id.startsWith('gemini-')) {
      return true;
    }
  }

  return false;
}

function meterTone(usedPercent: number): 'error' | 'primary' | 'warning' {
  if (usedPercent >= 90) {
    return 'error';
  }

  return usedPercent >= 70 ? 'warning' : 'primary';
}

const METER_WINDOWS = ['5h', 'weekly'] as const;

function bucketFor(group: MeterGroup, windowKey: string): MeterBucket | undefined {
  for (const bucket of group.buckets) {
    if (bucket.window === windowKey) {
      return bucket;
    }
  }

  return undefined;
}

/**
 * Converts a `UsageReading` into ordered `QuotaMeterItem` rows: Gemini windows first, named `Gemini (<window>)`, then
 * every other group's windows, named `Others (<window>)`. A second group with a window already named keeps its own
 * name, `<group name> (<window>)`, as the Usage card does.
 *
 * @param usage Usage reading returned by the local Service.
 *
 * @returns Ordered meter rows for UI display.
 */
export function formatQuotaMeters(usage: UsageReading): readonly QuotaMeterItem[] {
  if (!usage.ok) {
    return [];
  }

  const items: QuotaMeterItem[] = [];
  const taken = new Set<string>();

  const sortedGroups = usage.groups.toSorted((first, second) => {
    return Number(isGeminiGroup(second)) - Number(isGeminiGroup(first));
  });

  for (const group of sortedGroups) {
    const prefix = isGeminiGroup(group) ? 'Gemini' : 'Others';

    for (const windowKey of METER_WINDOWS) {
      const bucket = bucketFor(group, windowKey);

      if (!bucket) {
        continue;
      }

      const preferred = `${prefix} (${windowKey})`;
      const label = taken.has(preferred) ? `${group.name} (${windowKey})` : preferred;
      const used = Math.round(Math.min(100, Math.max(0, (1 - bucket.remaining_fraction) * 100)) * 10) / 10;

      taken.add(label);

      items.push({
        label,
        resetLabel: formatResetTime(bucket.reset_time),
        resetTitle: formatResetTitle(bucket.reset_time),
        tone: meterTone(used),
        usedPercent: used,
      });
    }
  }

  return items;
}

/**
 * Whether `url` is an absolute `https:` URL, the only kind the frames hand to the host to open.
 *
 * @param url Candidate URL from the local service.
 *
 * @returns `true` for a parseable `https:` URL.
 */
export function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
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

function isPendingAction(reply: ActionReply): reply is PendingAction {
  return 'pending' in reply;
}

function unwrapItems<T>(result: ServiceResult<{ readonly items: readonly T[] }>): ServiceResult<readonly T[]> {
  return result.ok ? { ok: true, value: result.value.items } : result;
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
      ({ body: text, status } = await host.serviceRequest(request_));
    } catch (error: unknown) {
      const failure = failureOf(error);

      return { failure, message: SERVICE_FAILURE_TEXT[failure], ok: false };
    }

    if (status === 404 && notFound) {
      return { failure: notFound, message: SERVICE_FAILURE_TEXT[notFound], ok: false };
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
      : { failure: 'bad-answer', message: SERVICE_FAILURE_TEXT['bad-answer'], ok: false };
  }

  function post<T>(path: string, payload: unknown, schema: z.ZodMiniType<T>): Promise<ServiceResult<T>> {
    return request({ body: JSON.stringify(payload), method: 'POST', path }, schema);
  }

  async function settleAction(first: ServiceResult<ActionReply>): Promise<ServiceResult<CommandActionResult>> {
    let reply = first;

    for (let pollsLeft = JOB_POLL_LIMIT; ; pollsLeft -= 1) {
      if (!reply.ok) {
        return reply;
      }

      if (!isPendingAction(reply.value)) {
        return { ok: true, value: reply.value };
      }

      if (pollsLeft <= 0) {
        return { failure: 'still-running', message: SERVICE_FAILURE_TEXT['still-running'], ok: false };
      }

      const { jobId } = reply.value;

      // Each poll waits for the one before it: a job is asked once every 2 seconds, never twice at once.
      if (!(await didWaitFully(JOB_POLL_MS))) {
        return { failure: 'cancelled', message: SERVICE_FAILURE_TEXT.cancelled, ok: false };
      }

      // A 404: the Service restarted or dropped the finished job, so its result is gone.
      reply = await request(
        { method: 'GET', path: `/jobs?id=${encodeURIComponent(jobId)}` },
        actionReplySchema,
        'job-lost',
      );
    }
  }

  /**
   * Runs a mutating action and follows its job until it finishes.
   *
   * @param path Route of the action.
   * @param payload JSON body.
   *
   * @returns The finished action's result, or a failure.
   */
  async function act(path: string, payload: unknown): Promise<ServiceResult<CommandActionResult>> {
    return settleAction(await post(path, payload, actionReplySchema));
  }

  return {
    addMcpServer: (input: AddMcpServerInput) => {
      return act('/mcp/add', input);
    },
    cancelLogin: () => {
      return post('/login/cancel', {}, okSchema);
    },
    cleanConversations: (options: CleanConversationsOptions) => {
      return act('/conversations/clean', options);
    },
    compactConversations: (options: CompactConversationsOptions) => {
      return act('/conversations/compact', options);
    },
    deleteBackups: (ids?: readonly string[]) => {
      return act('/conversations/compact/delete-backups', ids ? { ids } : {});
    },
    dispose,
    getAccount: (isFresh?: boolean) => {
      return request({ method: 'GET', path: withFresh('/account', isFresh) }, accountSnapshotSchema);
    },
    getDiagnostics: (isFresh?: boolean) => {
      return request({ method: 'GET', path: withFresh('/diagnostics', isFresh) }, diagnosticsSchema);
    },
    getRemoteControl: (isFresh?: boolean) => {
      return request({ method: 'GET', path: withFresh('/remote-control', isFresh) }, remoteControlSchema);
    },
    importPlugins: (source: 'claude' | 'gemini') => {
      return act('/plugins/import', { source });
    },
    installPlugin: (target: string) => {
      return act('/plugins/install', { target });
    },
    listBackups: (isFresh?: boolean) => {
      return request({ method: 'GET', path: withFresh('/conversations/backups', isFresh) }, conversationsPreviewSchema);
    },
    listConversations: (sort: 'age' | 'size', limit: number, isFresh?: boolean) => {
      return request(
        { method: 'GET', path: withFresh(`/conversations?sort=${sort}&limit=${limit}`, isFresh) },
        conversationsSnapshotSchema,
      );
    },
    listMcpServers: async (isFresh?: boolean): Promise<ServiceResult<readonly McpServerItem[]>> => {
      return unwrapItems(await request({ method: 'GET', path: withFresh('/mcp', isFresh) }, mcpResponseSchema));
    },
    listModels: async (isFresh?: boolean): Promise<ServiceResult<readonly ModelItem[]>> => {
      return unwrapItems(await request({ method: 'GET', path: withFresh('/models', isFresh) }, modelsResponseSchema));
    },
    listPlugins: async (isFresh?: boolean): Promise<ServiceResult<readonly PluginItem[]>> => {
      return unwrapItems(await request({ method: 'GET', path: withFresh('/plugins', isFresh) }, pluginsResponseSchema));
    },
    logout: () => {
      return act('/logout', {});
    },
    previewClean: (options: CleanPreviewOptions) => {
      return post('/conversations/clean/preview', options, conversationsPreviewSchema);
    },
    previewCompact: (options: CompactConversationsOptions) => {
      return post('/conversations/compact/preview', options, conversationsPreviewSchema);
    },
    removeMcpServer: (name: string) => {
      return act('/mcp/remove', { name });
    },
    runUpdate: () => {
      return act('/update', {});
    },
    setRemoteControl: (action: 'start' | 'stop') => {
      return act('/remote-control', { action });
    },
    startLogin: () => {
      return post('/login/start', {}, loginStateSchema);
    },
    submitLoginCode: (code: string) => {
      return post('/login/code', { code }, loginStateSchema);
    },
    toggleMcpServer: (name: string, enabled: boolean) => {
      return act('/mcp/toggle', { enabled, name });
    },
    togglePlugin: (name: string, enabled: boolean) => {
      return act('/plugins/toggle', { enabled, name });
    },
    undoCompact: (ids: readonly string[]) => {
      return act('/conversations/compact/undo', { ids });
    },
    uninstallPlugin: (name: string) => {
      return act('/plugins/uninstall', { name });
    },
  };
}
