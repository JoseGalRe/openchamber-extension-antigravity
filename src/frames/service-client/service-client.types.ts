import type { AgyLoginState } from '../../agy/cli/cli.types.ts';
import type {
  AccountSnapshot,
  AddMcpServerInput,
  CleanConversationsOptions,
  CommandActionResult,
  CompactConversationsOptions,
  ConversationsPreview,
  ConversationsSnapshot,
  DiagnosticsSnapshot,
  McpServerItem,
  ModelItem,
  PluginItem,
  RemoteControlAction,
  RemoteControlStatus,
  ServerAction,
  ServicesSnapshot,
  UpdateSnapshot,
} from '../../agy/commands/commands.types.ts';
import type { FrameMessage } from '../locale/locale.types.ts';
import type { GuestRequest, GuestRequestResult } from '@openchamber/sdk';

/**
 * Shared server status and the machine running the CLI.
 */
export type PanelServices = ServicesSnapshot & {
  /**
   * Host running the extension service.
   */
  readonly machine: string;
};

/**
 * The part of OpenChamber's frame host needed to call the local Service.
 */
export type FrameServiceHost = {
  /**
   * Sends a JSON request to this frame's own service. Rejections become service errors. Never replay actions.
   *
   * @param request The route and optional JSON body.
   *
   * @example
   * ```ts
   * await host.serviceRequest({ method: 'GET', path: '/account' });
   * ```
   *
   * @returns The text response, without the SDK's binary overload.
   */
  readonly serviceRequest: (request: GuestRequest) => Promise<GuestRequestResult>;
};

/**
 * Filters or ids of a clean preview: a clean's options without `dryRun`, which the preview route implies.
 */
export type CleanPreviewOptions = Omit<CleanConversationsOptions, 'dryRun'>;

/**
 * Categorized client-side failure reasons when talking to the local Service.
 */
export type ServiceFailure =
  | 'bad-answer'
  | 'cancelled'
  | 'job-lost'
  | 'needs-approval'
  | 'paused'
  | 'refused'
  | 'service-failed'
  | 'still-running'
  | 'unreachable';

/**
 * Result returned by every frame service API call.
 */
export type ServiceResult<T> =
  | {
    /**
     * Categorized failure kind.
     */
    readonly failure: ServiceFailure;
    /**
     * Localizable failure or the service's own error message.
     */
    readonly message: FrameMessage;
    /**
     * Failure discriminant.
     */
    readonly ok: false;
  }
  | {
    /**
     * Success discriminant.
     */
    readonly ok: true;
    /**
     * Parsed response payload.
     */
    readonly value: T;
  };

/**
 * A formatted quota window row ready for UI meters in the Panel and Work Status section.
 */
export type QuotaMeterItem = {
  /**
   * Human-readable window label, such as `Gemini (5h)` or `Others (weekly)`.
   */
  readonly label: string;
  /**
   * Formatted reset timestamp or `Not started` when unused.
   */
  readonly resetLabel: string;
  /**
   * The exact reset date and time (weekday, year, seconds, time zone) for the Work Status meter's tooltip, or `null`
   * when the window is unused.
   */
  readonly resetTitle: null | string;
  /**
   * Visual tone derived from percentage used.
   */
  readonly tone: 'error' | 'primary' | 'warning';
  /**
   * Percentage consumed, between 0 and 100, or null when agy did not report a share.
   */
  readonly usedPercent: null | number;
};

/**
 * Typed API over the Antigravity local Service for the Panel and Work Status frames. A mutating action the Service
 * answers as a pending job (`{ jobId, pending: true }`) is followed through `GET /jobs?id=` every 2 seconds, so its
 * method resolves only with the finished result, a failure, or `still-running` after about 6.5 minutes.
 */
export type AntigravityApi = {
  /**
   * Adds an MCP server configuration.
   *
   * @param input Server fields.
   *
   * @example
   * ```ts
   * await api.addMcpServer({ name: 'fs', target: 'npx', type: 'stdio' });
   * ```
   *
   * @returns Action result.
   */
  readonly addMcpServer: (input: AddMcpServerInput) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Cancels an active sign-in flow.
   *
   * @example
   * ```ts
   * await api.cancelLogin();
   * ```
   *
   * @returns Acknowledgement.
   */
  readonly cancelLogin: () => Promise<ServiceResult<{ readonly ok: boolean }>>;
  /**
   * Cleans saved conversations.
   *
   * @param options Clean options.
   *
   * @example
   * ```ts
   * await api.cleanConversations({ olderThan: '30d' });
   * ```
   *
   * @returns Action result.
   */
  readonly cleanConversations: (options: CleanConversationsOptions) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Compacts conversations; `agy` keeps each original as a backup that `undoCompact` restores.
   *
   * @param options Specific ids, or none for every idle conversation.
   *
   * @example
   * ```ts
   * await api.compactConversations({ ids: ['8f14e45f-ceea-467a-9d6b-2c1f0e5a7b31'] });
   * ```
   *
   * @returns Action result.
   */
  readonly compactConversations: (options: CompactConversationsOptions) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Deletes pre-compact backups.
   *
   * @param ids Backups to delete; every backup when omitted.
   *
   * @example
   * ```ts
   * await api.deleteBackups();
   * ```
   *
   * @returns Action result.
   */
  readonly deleteBackups: (ids?: readonly string[]) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Stops following pending jobs: their polls end at once with a `cancelled` failure, and no new poll starts. Call it
   * when the frame that owns the client unmounts.
   *
   * @example
   * ```ts
   * onCleanup(api.dispose);
   * ```
   */
  readonly dispose: () => void;
  /**
   * Reads account, auth, credits, usage, and login status.
   *
   * @example
   * ```ts
   * const res = await api.getAccount();
   * ```
   *
   * @returns Account snapshot.
   */
  readonly getAccount: (fresh?: boolean) => Promise<ServiceResult<AccountSnapshot>>;
  /**
   * Reads binary, version, changelog, and OpenCode plugin diagnostics.
   *
   * @example
   * ```ts
   * const res = await api.getDiagnostics();
   * ```
   *
   * @returns Diagnostics snapshot.
   */
  readonly getDiagnostics: (fresh?: boolean) => Promise<ServiceResult<DiagnosticsSnapshot>>;
  /**
   * Reads Remote Control daemon status.
   *
   * @example
   * ```ts
   * const res = await api.getRemoteControl();
   * ```
   *
   * @returns Remote Control status.
   */
  readonly getRemoteControl: (fresh?: boolean) => Promise<ServiceResult<RemoteControlStatus>>;
  /**
   * Reads the CLI host and shared server status.
   *
   * @param fresh Skip cached status.
   *
   * @example await api.getServices(true);
   *
   * @returns The server snapshot or a request failure.
   */
  readonly getServices: (fresh?: boolean) => Promise<ServiceResult<PanelServices>>;
  /**
   * Checks for a newer CLI.
   *
   * @example await api.getUpdate();
   *
   * @returns The version comparison or a request failure.
   */
  readonly getUpdate: () => Promise<ServiceResult<UpdateSnapshot>>;
  /**
   * Imports plugins from `claude` or `gemini`.
   *
   * @param source CLI source name.
   *
   * @example
   * ```ts
   * await api.importPlugins('claude');
   * ```
   *
   * @returns Action result.
   */
  readonly importPlugins: (source: 'claude' | 'gemini') => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Installs an `agy` plugin.
   *
   * @param target Plugin name or marketplace target.
   *
   * @example
   * ```ts
   * await api.installPlugin('demo');
   * ```
   *
   * @returns Action result.
   */
  readonly installPlugin: (target: string) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Lists the pre-compact backups `agy` keeps of compacted conversations.
   *
   * @param fresh Skips the Service's cached listing when `true`.
   *
   * @example
   * ```ts
   * const backups = await api.listBackups(true);
   * ```
   *
   * @returns The backups, empty when there are none.
   */
  readonly listBackups: (fresh?: boolean) => Promise<ServiceResult<ConversationsPreview>>;
  /**
   * Lists saved conversations.
   *
   * @param sort Sort order.
   * @param limit Maximum rows.
   *
   * @example
   * ```ts
   * await api.listConversations('size', 20);
   * ```
   *
   * @returns Conversations snapshot.
   */
  readonly listConversations: (
    sort: 'age' | 'size',
    limit: number,
    fresh?: boolean,
  ) => Promise<ServiceResult<ConversationsSnapshot>>;
  /**
   * Lists configured MCP servers.
   *
   * @example
   * ```ts
   * await api.listMcpServers();
   * ```
   *
   * @returns MCP servers list.
   */
  readonly listMcpServers: (fresh?: boolean) => Promise<ServiceResult<readonly McpServerItem[]>>;
  /**
   * Lists available models.
   *
   * @example
   * ```ts
   * await api.listModels();
   * ```
   *
   * @returns Models list.
   */
  readonly listModels: (fresh?: boolean) => Promise<ServiceResult<readonly ModelItem[]>>;
  /**
   * Lists installed plugins.
   *
   * @example
   * ```ts
   * await api.listPlugins();
   * ```
   *
   * @returns Plugins list.
   */
  readonly listPlugins: (fresh?: boolean) => Promise<ServiceResult<readonly PluginItem[]>>;
  /**
   * Signs out of `agy`.
   *
   * @example
   * ```ts
   * await api.logout();
   * ```
   *
   * @returns Action result.
   */
  readonly logout: () => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Lists what a clean with these filters or ids would delete, without deleting.
   *
   * @param options A non-zero filter or ids.
   *
   * @example
   * ```ts
   * const matches = await api.previewClean({ olderThan: '30d' });
   * ```
   *
   * @returns The matched conversations.
   */
  readonly previewClean: (options: CleanPreviewOptions) => Promise<ServiceResult<ConversationsPreview>>;
  /**
   * Lists what a compaction would touch, without compacting.
   *
   * @param options Specific ids, or none for every idle conversation.
   *
   * @example
   * ```ts
   * const idle = await api.previewCompact({});
   * ```
   *
   * @returns The conversations `agy` would compact.
   */
  readonly previewCompact: (options: CompactConversationsOptions) => Promise<ServiceResult<ConversationsPreview>>;
  /**
   * Removes an MCP server.
   *
   * @param name Server name.
   *
   * @example
   * ```ts
   * await api.removeMcpServer('fs');
   * ```
   *
   * @returns Action result.
   */
  readonly removeMcpServer: (name: string) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Runs `agy update`.
   *
   * @example
   * ```ts
   * await api.runUpdate();
   * ```
   *
   * @returns Action result.
   */
  readonly runUpdate: () => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Starts or stops the Remote Control daemon.
   *
   * @param input Start options or a stop request.
   *
   * @example
   * ```ts
   * await api.setRemoteControl({ action: 'start', session: true });
   * ```
   *
   * @returns Action result.
   */
  readonly setRemoteControl: (input: RemoteControlAction) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Runs a confirmed server action.
   *
   * @param action The requested action.
   *
   * @example await api.setServer('stop');
   *
   * @returns The completed action or a request failure.
   */
  readonly setServer: (action: ServerAction) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Starts `--no-browser` sign-in.
   *
   * @example
   * ```ts
   * await api.startLogin();
   * ```
   *
   * @returns Login state.
   */
  readonly startLogin: () => Promise<ServiceResult<AgyLoginState>>;
  /**
   * Submits the authorization code to `agy`.
   *
   * @param code Authorization code.
   *
   * @example
   * ```ts
   * await api.submitLoginCode('code');
   * ```
   *
   * @returns Final login state.
   */
  readonly submitLoginCode: (code: string) => Promise<ServiceResult<AgyLoginState>>;
  /**
   * Enables or disables an MCP server.
   *
   * @param name Server name.
   * @param enabled Target enabled state.
   *
   * @example
   * ```ts
   * await api.toggleMcpServer('fs', false);
   * ```
   *
   * @returns Action result.
   */
  readonly toggleMcpServer: (name: string, enabled: boolean) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Enables or disables a plugin.
   *
   * @param name Plugin name.
   * @param enabled Target enabled state.
   *
   * @example
   * ```ts
   * await api.togglePlugin('demo', true);
   * ```
   *
   * @returns Action result.
   */
  readonly togglePlugin: (name: string, enabled: boolean) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Restores compacted conversations from their pre-compact backups.
   *
   * @param ids Backups to restore; at least one.
   *
   * @example
   * ```ts
   * await api.undoCompact(['8f14e45f-ceea-467a-9d6b-2c1f0e5a7b31']);
   * ```
   *
   * @returns Action result.
   */
  readonly undoCompact: (ids: readonly string[]) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Uninstalls a plugin.
   *
   * @param name Plugin name.
   *
   * @example
   * ```ts
   * await api.uninstallPlugin('demo');
   * ```
   *
   * @returns Action result.
   */
  readonly uninstallPlugin: (name: string) => Promise<ServiceResult<CommandActionResult>>;
  /**
   * Checks a local plugin without installing it.
   *
   * @param target Absolute plugin directory, manifest or ZIP path on the service host.
   *
   * @example
   * ```ts
   * await api.validatePlugin('/work/plugin');
   * ```
   *
   * @returns Strict validation outcome with the CLI's findings.
   */
  readonly validatePlugin: (target: string) => Promise<ServiceResult<CommandActionResult>>;
};
