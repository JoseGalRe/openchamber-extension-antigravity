import type { Message } from '../../openchamber/i18n/i18n.types.ts';
import type { AgyBinary, AgyLoginHandle, AgyLoginState, AgyRun } from '../cli/cli.types.ts';
import type { HelpProbe, PrintRunner, UsageReader, UsageReading } from '../usage/usage.types.ts';

/**
 * CLI support and public status fields for the shared server.
 */
export type ServicesSnapshot = {
  /**
   * A missing subcommand differs from an unreadable status.
   */
  readonly server: 'active' | 'inactive' | 'unknown' | 'unsupported';
  /**
   * Server version, only when explicitly reported by the server.
   */
  readonly serverVersion: null | string;
  /**
   * Number of active turns, never conversation titles or IDs.
   */
  readonly turns: null | number;
};

/**
 * Supported actions on the local shared CLI server. Restart always waits for active turns.
 */
export type ServerAction = 'restart' | 'start' | 'stop';

/**
 * A comparison between an installed CLI and the published changelog.
 */
export type UpdateSnapshot = {
  /**
   * True only for a verified newer release.
   */
  readonly available: boolean;
  /**
   * Installed stable version, if known.
   */
  readonly installed: null | string;
  /**
   * Latest stable release heading, if verified.
   */
  readonly published: null | string;
};

/**
 * Authentication status reported by `agy login --status`.
 */
export type AuthStatus = {
  /**
   * Account email or identifier when signed in.
   */
  readonly account?: string;
  /**
   * Failure to run the status command, absent when the CLI returned a status.
   */
  readonly error?: Message;
  /**
   * Authentication provider label, such as `Google OAuth`.
   */
  readonly method?: string;
  /**
   * Whether `agy` reports an active signed-in session.
   */
  readonly signedIn: boolean;
  /**
   * First line from `agy`, empty when the CLI gave none.
   */
  readonly summary: string;
};

/**
 * G1 credits balance returned by `agy --print /credits --output-format json`.
 */
export type CreditsInfo = {
  /**
   * Remaining G1 credits balance.
   */
  readonly remainingCredits: number;
  /**
   * Optional upgrade URL returned by `agy`.
   */
  readonly upgradeUri?: string;
};

/**
 * Combined account overview for the Panel's Account tab and Work Status section.
 */
export type AccountSnapshot = {
  /**
   * Sign-in status from `agy login --status`.
   */
  readonly auth: AuthStatus;
  /**
   * Resolved `agy` executable path, or `null` when not installed.
   */
  readonly binaryPath: null | string;
  /**
   * G1 credits balance when `/credits` succeeded, or `null`.
   */
  readonly credits: CreditsInfo | null;
  /**
   * Whether `agy` is installed and executable.
   */
  readonly installed: boolean;
  /**
   * Active interactive `--no-browser` login state, or `null` when idle.
   */
  readonly login: AgyLoginState | null;
  /**
   * Name of the machine executing agy, added by the panel service. Omitted by the CLI client.
   */
  readonly machine?: string;
  /**
   * Latest quota usage reading.
   */
  readonly usage: UsageReading;
};

/**
 * A single saved conversation row parsed from `agy conversations list`.
 */
export type ConversationItem = {
  /**
   * Conversation UUID.
   */
  readonly id: string;
  /**
   * Last modified timestamp text reported by `agy`.
   */
  readonly modified: string;
  /**
   * Human-readable disk size, such as `29.7 MB`.
   */
  readonly size: string;
  /**
   * Conversation status, such as `idle` or `active`.
   */
  readonly status: string;
  /**
   * Conversation title, empty when omitted by the CLI.
   */
  readonly title: string;
};

/**
 * Parsed result of `agy conversations list`.
 */
export type ConversationsSnapshot = {
  /**
   * Listed conversation rows.
   */
  readonly items: readonly ConversationItem[];
  /**
   * Total saved conversations reported in the summary header.
   */
  readonly totalCount: number;
  /**
   * Total disk usage string reported in the summary header.
   */
  readonly totalSize: string;
};

/**
 * Options for `agy conversations clean`.
 */
export type CleanConversationsOptions = {
  /**
   * Preview matches without deleting when `true`.
   */
  readonly dryRun?: boolean;
  /**
   * Specific conversation IDs to delete.
   */
  readonly ids?: readonly string[];
  /**
   * Always preserve the N most recently modified conversations.
   */
  readonly keepRecent?: number;
  /**
   * Minimum size threshold, such as `50MB`.
   */
  readonly minSize?: string;
  /**
   * Age threshold, such as `30d`.
   */
  readonly olderThan?: string;
};

/**
 * One conversation a clean, compact or backup listing names.
 */
export type ConversationPreviewItem = {
  /**
   * Conversation UUID.
   */
  readonly id: string;
  /**
   * Last modified date text reported by `agy`, such as `2026-11-25`.
   */
  readonly modified: string;
  /**
   * Human-readable disk size, such as `2.5 MB`.
   */
  readonly size: string;
  /**
   * Conversation title, empty when omitted by the CLI.
   */
  readonly title: string;
};

/**
 * What a dry run (or the backup listing) would touch.
 */
export type ConversationsPreview = {
  /**
   * How many conversations matched, from the `Matched N conversation(s)` line; `0` when none did.
   */
  readonly count: number;
  /**
   * The rows `agy` listed.
   */
  readonly items: readonly ConversationPreviewItem[];
  /**
   * Disk usage of the matches, such as `20.0 MB`; `0 B` when none matched, empty when `agy` listed rows without it.
   */
  readonly totalSize: string;
};

/**
 * Options of a clean preview: the clean's filters and ids, without `dryRun` (a preview is always one).
 */
export type CleanPreviewOptions = Omit<CleanConversationsOptions, 'dryRun'>;

/**
 * What a preview read gave: the preview, or why `agy` gave none.
 */
export type ConversationsPreviewResult = ConversationsPreviewFailed | ConversationsPreviewRead;

/**
 * A preview `agy` answered.
 */
export type ConversationsPreviewRead = {
  /**
   * The discriminant.
   */
  readonly ok: true;
  /**
   * What the dry run or backup listing named.
   */
  readonly preview: ConversationsPreview;
};

/**
 * A preview `agy` did not answer: missing, timed out, exited with an error or printed `Error:` first.
 */
export type ConversationsPreviewFailed = {
  /**
   * Why, written for the user: `agy`'s first line or what went wrong.
   */
  readonly message: Message;
  /**
   * The discriminant.
   */
  readonly ok: false;
};

/**
 * Options of a compact preview or run: specific ids, or every idle conversation agy picks.
 */
export type CompactConversationsOptions = {
  /**
   * Specific conversation IDs; omitted or empty, `agy` picks every idle conversation.
   */
  readonly ids?: readonly string[];
};

/**
 * Remote Control job. Only registration accepts a name or login scope.
 */
export type RemoteControlAction =
  | {
    /**
     * Register and start the daemon.
     */
    readonly action: 'start';
    /**
     * Optional instance name shown in Antigravity.
     */
    readonly name?: string;
    /**
     * Stop at OS logout instead of starting at boot.
     */
    readonly session?: boolean;
  }
  | {
    /**
     * Unregister the daemon.
     */
    readonly action: 'stop';
  };

/**
 * Remote Control daemon status parsed from `agy remote-control status`.
 */
export type RemoteControlStatus = {
  /**
   * Account reported by the daemon, omitted when the CLI does not identify it.
   */
  readonly account?: string | undefined;
  /**
   * Whether the daemon is currently active.
   */
  readonly active: boolean;
  /**
   * Instance name assigned to the daemon, if any.
   */
  readonly instanceName: string;
  /**
   * The https page `agy` names for this instance (`find it at <url>`), when it names one.
   */
  readonly instanceUrl?: string;
  /**
   * Log inspection command hint reported by `agy`, if any.
   */
  readonly logHint: string;
  /**
   * Daemon state or diagnostic from `agy`, `unknown` if omitted and `unavailable` if the command could not run.
   */
  readonly rawStatus: string;
};

/**
 * A model entry parsed from `agy models`.
 */
export type ModelItem = {
  /**
   * Model identifier passed to `--model`.
   */
  readonly id: string;
  /**
   * Human-readable display name.
   */
  readonly name: string;
};

/**
 * An MCP server entry parsed from `agy mcp list`.
 */
export type McpServerItem = {
  /**
   * Remaining details (transport, command, URL, or status text).
   */
  readonly detail: string;
  /**
   * Whether the server is enabled.
   */
  readonly enabled: boolean;
  /**
   * Unique server name.
   */
  readonly name: string;
};

/**
 * Input for `agy mcp add`.
 */
export type AddMcpServerInput = {
  /**
   * Optional command arguments for a stdio server.
   */
  readonly args?: readonly string[];
  /**
   * Unique server name.
   */
  readonly name: string;
  /**
   * Executable (stdio) or URL (http).
   */
  readonly target: string;
  /**
   * Server transport type.
   */
  readonly type: 'http' | 'stdio';
};

/**
 * A plugin entry parsed from `agy plugin list --json`.
 */
export type PluginItem = {
  /**
   * Optional plugin description.
   */
  readonly description?: string;
  /**
   * Whether the plugin is enabled.
   */
  readonly enabled: boolean;
  /**
   * Plugin name.
   */
  readonly name: string;
  /**
   * Optional plugin source or marketplace.
   */
  readonly source?: string;
  /**
   * Optional plugin version.
   */
  readonly version?: string;
};

/**
 * Parsed release version and notes from `agy changelog`.
 */
export type ChangelogInfo = {
  /**
   * Latest release bullet points.
   */
  readonly notes: readonly string[];
  /**
   * Latest version string, such as `1.5.29`, or `null` when unavailable.
   */
  readonly version: null | string;
};

/**
 * Result of checking whether a user-installed copy shadows the extension's bundled OpenCode plugin.
 */
export type GlobalPluginCheck = {
  /**
   * Whether a duplicate copy was detected in OpenCode's global config or plugins directory.
   */
  readonly hasDuplicate: boolean;
  /**
   * Path where a shadowing copy was found, or `null`.
   */
  readonly location: null | string;
};

/**
 * Diagnostics snapshot for the Panel's Diagnostics tab.
 */
export type DiagnosticsSnapshot = {
  /**
   * Installed `agy` version parsed from `agy --version`, or `null`.
   */
  readonly agyVersion: null | string;
  /**
   * Resolved `agy` executable path, or `null`.
   */
  readonly binaryPath: null | string;
  /**
   * Bundled OpenCode plugin version shipped inside this extension.
   */
  readonly bundledPluginVersion: string;
  /**
   * Recent release notes for the installed `agy` version.
   */
  readonly changelogNotes: readonly string[];
  /**
   * Extension package version.
   */
  readonly extensionVersion: string;
  /**
   * Result of checking for a duplicate global OpenCode plugin install.
   */
  readonly globalPlugin: GlobalPluginCheck;
  /**
   * Whether `agy` is installed and executable.
   */
  readonly installed: boolean;
};

/**
 * Standard outcome for a mutating `agy` command.
 */
export type CommandActionResult = {
  /**
   * Human-readable summary or error message from `agy`.
   */
  readonly message: Message;
  /**
   * Whether the command succeeded.
   */
  readonly ok: boolean;
};

/**
 * An action still running after the Service's reply wait (`ACTION_REPLY_WAIT_MS`, 12 seconds); poll
 * `GET /jobs?id=<jobId>` for its result.
 */
export type PendingAction = {
  /**
   * The job's id, a random UUID; `GET /jobs?id=<jobId>` answers this same object while the action runs.
   */
  readonly jobId: string;
  /**
   * The discriminant: always `true`. A finished action answers a `CommandActionResult` instead, which has no `pending`.
   */
  readonly pending: true;
};

/**
 * What a mutating `POST` route answers: the finished result, or a pending job to poll.
 */
export type ActionReply = CommandActionResult | PendingAction;

/**
 * Dependencies injected into `createAgyClient`.
 */
export type AgyClientOptions = {
  /**
   * Bundled `@josegalre/opencode-plugin-antigravity-acp` version.
   */
  readonly bundledPluginVersion: string;
  /**
   * Checks whether a global OpenCode config or plugins folder shadows the bundled plugin.
   *
   * @example
   * ```ts
   * const check = await checkGlobalPlugin();
   * ```
   *
   * @returns Duplicate detection result.
   */
  readonly checkGlobalPlugin: () => Promise<GlobalPluginCheck>;
  /**
   * Extension package version.
   */
  readonly extensionVersion: string;
  /**
   * Finds the `agy` executable.
   *
   * @example
   * ```ts
   * const binary = await locate();
   * ```
   *
   * @returns The executable, or `null` when missing.
   */
  readonly locate: () => Promise<AgyBinary | null>;
  /**
   * Optional clock returning epoch milliseconds, for deterministic cache tests.
   *
   * @example
   * ```ts
   * now: () => 1_700_000_000_000
   * ```
   *
   * @returns Current timestamp in milliseconds.
   */
  readonly now?: () => number;
  /**
   * The `/help` Probe the usage reader shares: `/credits` runs only when it lists `credits` for the build.
   */
  readonly probe: HelpProbe;
  /**
   * Runs `agy` with arbitrary native subcommand arguments.
   *
   * @param binary The executable to run.
   * @param args Subcommand arguments.
   * @param timeoutMs Time limit in milliseconds.
   *
   * @example
   * ```ts
   * const run = await runArgs(binary, ['models'], 10_000);
   * ```
   *
   * @returns How the run ended.
   */
  readonly runArgs: (binary: AgyBinary, args: readonly string[], timeoutMs: number) => Promise<AgyRun>;
  /**
   * Runs one slash command in print mode: only `/credits`, and only when `probe` lists it.
   */
  readonly runPrint: PrintRunner;
  /**
   * Starts an interactive `agy login --no-browser` session.
   *
   * @param binary The executable to run.
   *
   * @example
   * ```ts
   * const handle = startLogin(binary);
   * ```
   *
   * @returns The login handle.
   */
  readonly startLogin: (binary: AgyBinary) => AgyLoginHandle;
  /**
   * Quota reader shared with the Usage card, invalidated when the active account may have changed.
   */
  readonly usage: UsageReader;
};

/**
 * High-level client exposing every `agy` CLI operation used by the Service and Panel.
 */
export type AgyClient = {
  /**
   * Adds or updates an MCP server configuration.
   *
   * @param input Server configuration fields.
   *
   * @example
   * ```ts
   * await client.addMcpServer({ name: 'fs', target: 'npx', type: 'stdio', args: ['-y', 'server'] });
   * ```
   *
   * @returns Outcome of `agy mcp add`.
   */
  readonly addMcpServer: (input: AddMcpServerInput) => Promise<CommandActionResult>;
  /**
   * Cancels any active interactive sign-in process.
   *
   * @example
   * ```ts
   * client.cancelLogin();
   * ```
   */
  readonly cancelLogin: () => void;
  /**
   * Cleans old or specific saved conversations.
   *
   * @param options Filter and preview options.
   *
   * @example
   * ```ts
   * await client.cleanConversations({ ids: ['abc'] });
   * ```
   *
   * @returns Outcome of `agy conversations clean`.
   */
  readonly cleanConversations: (options: CleanConversationsOptions) => Promise<CommandActionResult>;
  /**
   * Compacts idle conversations.
   *
   * @param options Specific conversation IDs, or none for every idle conversation.
   *
   * @example
   * ```ts
   * await client.compactConversations({});
   * ```
   *
   * @returns Outcome of `agy conversations compact`.
   */
  readonly compactConversations: (options: CompactConversationsOptions) => Promise<CommandActionResult>;
  /**
   * Deletes the pre-compact backups (`agy conversations compact --delete-backups`).
   *
   * @param options Specific conversation IDs, or none for every backup.
   *
   * @example
   * ```ts
   * await client.deleteCompactBackups({ ids: ['c19a9bfb-e005-4dbb-9908-c6fd17df0fef'] });
   * ```
   *
   * @returns Outcome of `agy conversations compact --delete-backups`.
   */
  readonly deleteCompactBackups: (options: CompactConversationsOptions) => Promise<CommandActionResult>;
  /**
   * Reads account auth status, quota usage, G1 credits, and active login state.
   *
   * @param fresh When `true`, bypasses the stale-while-revalidate cache.
   *
   * @example
   * ```ts
   * const account = await client.getAccount();
   * ```
   *
   * @returns The combined account snapshot.
   */
  readonly getAccount: (fresh?: boolean) => Promise<AccountSnapshot>;
  /**
   * Reads binary health, `agy` version/changelog, and OpenCode plugin diagnostics.
   *
   * @param fresh When `true`, bypasses the stale-while-revalidate cache.
   *
   * @example
   * ```ts
   * const diag = await client.getDiagnostics();
   * ```
   *
   * @returns The diagnostics snapshot.
   */
  readonly getDiagnostics: (fresh?: boolean) => Promise<DiagnosticsSnapshot>;
  /**
   * Reads the Remote Control daemon status.
   *
   * @param fresh When `true`, bypasses the stale-while-revalidate cache.
   *
   * @example
   * ```ts
   * const rc = await client.getRemoteControl();
   * ```
   *
   * @returns The daemon status.
   */
  readonly getRemoteControl: (fresh?: boolean) => Promise<RemoteControlStatus>;
  /**
   * Checks shared server support and reads its status when available.
   *
   * @param fresh Skip cached status.
   *
   * @example await client.getServices(true);
   *
   * @returns The status or null when the CLI could not be inspected.
   */
  readonly getServices: (fresh?: boolean) => Promise<null | ServicesSnapshot>;
  /**
   * Checks for a published CLI update without installing anything.
   *
   * @example await client.getUpdate();
   *
   * @returns The comparison, including unknown versions.
   */
  readonly getUpdate: () => Promise<UpdateSnapshot>;
  /**
   * Imports plugins from `claude` or `gemini`.
   *
   * @param source Source CLI name.
   *
   * @example
   * ```ts
   * await client.importPlugins('claude');
   * ```
   *
   * @returns Outcome of `agy plugin import`.
   */
  readonly importPlugins: (source: 'claude' | 'gemini') => Promise<CommandActionResult>;
  /**
   * Installs an `agy` plugin.
   *
   * @param target Plugin name or marketplace target.
   *
   * @example
   * ```ts
   * await client.installPlugin('my-plugin');
   * ```
   *
   * @returns Outcome of `agy plugin install`.
   */
  readonly installPlugin: (target: string) => Promise<CommandActionResult>;
  /**
   * Lists the pre-compact backups (`agy conversations compact --delete-backups --dry-run`).
   *
   * @param fresh When `true`, bypasses the stale-while-revalidate cache.
   *
   * @example
   * ```ts
   * const backups = await client.listCompactBackups();
   * ```
   *
   * @returns The backups, or why `agy` did not list them.
   */
  readonly listCompactBackups: (fresh?: boolean) => Promise<ConversationsPreviewResult>;
  /**
   * Lists saved conversations and total disk usage.
   *
   * @param sort Sort order (`size` or `age`).
   * @param limit Maximum rows to return.
   * @param fresh When `true`, bypasses the stale-while-revalidate cache.
   *
   * @example
   * ```ts
   * const conversations = await client.listConversations('size', 20);
   * ```
   *
   * @returns Parsed conversations snapshot.
   */
  readonly listConversations: (sort: 'age' | 'size', limit: number, fresh?: boolean) => Promise<ConversationsSnapshot>;
  /**
   * Lists configured MCP servers.
   *
   * @param fresh When `true`, bypasses the stale-while-revalidate cache.
   *
   * @example
   * ```ts
   * const servers = await client.listMcpServers();
   * ```
   *
   * @returns Parsed MCP server rows.
   */
  readonly listMcpServers: (fresh?: boolean) => Promise<readonly McpServerItem[]>;
  /**
   * Lists available models for the signed-in account.
   *
   * @param fresh When `true`, bypasses the stale-while-revalidate cache.
   *
   * @example
   * ```ts
   * const models = await client.listModels();
   * ```
   *
   * @returns Parsed model rows.
   */
  readonly listModels: (fresh?: boolean) => Promise<readonly ModelItem[]>;
  /**
   * Lists installed `agy` plugins.
   *
   * @param fresh When `true`, bypasses the stale-while-revalidate cache.
   *
   * @example
   * ```ts
   * const plugins = await client.listPlugins();
   * ```
   *
   * @returns Parsed plugin rows.
   */
  readonly listPlugins: (fresh?: boolean) => Promise<readonly PluginItem[]>;
  /**
   * Signs out of `agy`.
   *
   * @example
   * ```ts
   * await client.logout();
   * ```
   *
   * @returns Outcome of `agy logout`.
   */
  readonly logout: () => Promise<CommandActionResult>;
  /**
   * Previews a clean (`agy conversations clean --dry-run`); nothing is deleted.
   *
   * @param options The clean's filters and ids.
   *
   * @example
   * ```ts
   * const preview = await client.previewCleanConversations({ olderThan: '14d' });
   * ```
   *
   * @returns What the clean would delete, or why `agy` did not say.
   */
  readonly previewCleanConversations: (options: CleanPreviewOptions) => Promise<ConversationsPreviewResult>;
  /**
   * Previews a compact (`agy conversations compact --dry-run`); nothing is compacted.
   *
   * @param options Specific conversation IDs, or none for every idle conversation.
   *
   * @example
   * ```ts
   * const preview = await client.previewCompactConversations({});
   * ```
   *
   * @returns What the compact would touch, or why `agy` did not say.
   */
  readonly previewCompactConversations: (options: CompactConversationsOptions) => Promise<ConversationsPreviewResult>;
  /**
   * Removes an MCP server configuration.
   *
   * @param name Unique server name.
   *
   * @example
   * ```ts
   * await client.removeMcpServer('fs');
   * ```
   *
   * @returns Outcome of `agy mcp remove`.
   */
  readonly removeMcpServer: (name: string) => Promise<CommandActionResult>;
  /**
   * Runs `agy update`.
   *
   * @example
   * ```ts
   * await client.runUpdate();
   * ```
   *
   * @returns Outcome of `agy update`.
   */
  readonly runUpdate: () => Promise<CommandActionResult>;
  /**
   * Starts or stops the Remote Control daemon.
   *
   * @param input Start options or a stop request.
   *
   * @example
   * ```ts
   * await client.setRemoteControl({ action: 'start', session: true });
   * ```
   *
   * @returns Outcome of `agy remote-control <action>`.
   */
  readonly setRemoteControl: (input: RemoteControlAction) => Promise<CommandActionResult>;
  /**
   * Runs a shared server action after checking the installed build.
   *
   * @param action Native server action.
   *
   * @example await client.setServer('start');
   *
   * @returns The action outcome.
   */
  readonly setServer: (action: ServerAction) => Promise<CommandActionResult>;
  /**
   * Starts an interactive `agy login --no-browser` session and waits for the sign-in URL.
   *
   * @example
   * ```ts
   * const state = await client.startLogin();
   * ```
   *
   * @returns Login state containing the URL or a failure message.
   */
  readonly startLogin: () => Promise<AgyLoginState>;
  /**
   * Submits the OAuth authorization code to the active login session.
   *
   * @param code Authorization code pasted by the user.
   *
   * @example
   * ```ts
   * const state = await client.submitLoginCode('4/0AQ...');
   * ```
   *
   * @returns Final login state.
   */
  readonly submitLoginCode: (code: string) => Promise<AgyLoginState>;
  /**
   * Enables or disables a configured MCP server.
   *
   * @param name Server name.
   * @param enabled Target enabled state.
   *
   * @example
   * ```ts
   * await client.toggleMcpServer('fs', false);
   * ```
   *
   * @returns Outcome of `agy mcp enable|disable`.
   */
  readonly toggleMcpServer: (name: string, enabled: boolean) => Promise<CommandActionResult>;
  /**
   * Enables or disables an installed `agy` plugin.
   *
   * @param name Plugin name.
   * @param enabled Target enabled state.
   *
   * @example
   * ```ts
   * await client.togglePlugin('demo', true);
   * ```
   *
   * @returns Outcome of `agy plugin enable|disable`.
   */
  readonly togglePlugin: (name: string, enabled: boolean) => Promise<CommandActionResult>;
  /**
   * Restores compacted conversations from their pre-compact backups (`agy conversations compact --undo`).
   *
   * @param ids The conversations to restore; `agy` needs at least one.
   *
   * @example
   * ```ts
   * await client.undoCompactConversations(['c19a9bfb-e005-4dbb-9908-c6fd17df0fef']);
   * ```
   *
   * @returns Outcome of `agy conversations compact --undo`.
   */
  readonly undoCompactConversations: (ids: readonly string[]) => Promise<CommandActionResult>;
  /**
   * Uninstalls an `agy` plugin.
   *
   * @param name Plugin name.
   *
   * @example
   * ```ts
   * await client.uninstallPlugin('demo');
   * ```
   *
   * @returns Outcome of `agy plugin uninstall`.
   */
  readonly uninstallPlugin: (name: string) => Promise<CommandActionResult>;
  /**
   * Checks a local plugin without installing it. Warnings fail strict validation.
   *
   * @param target Absolute plugin directory, manifest or ZIP path on the service host.
   *
   * @example
   * ```ts
   * await client.validatePlugin('/work/plugin');
   * ```
   *
   * @returns Strict validation outcome with the CLI's findings.
   */
  readonly validatePlugin: (target: string) => Promise<CommandActionResult>;
};

/**
 * A stale-while-revalidate cache entry for one `agy` read.
 */
export type SwrEntry<T> = {
  /**
   * Reads the value. Without `isFresh`, a cached value answers at once, and one older than the entry's time to live
   * starts a refresh in the background (a failed refresh keeps it). With `isFresh`, or with nothing cached, it waits
   * for a load; reads that arrive while one runs share it. A failed load leaves the cache as it was and answers the
   * cached value, or the load's fallback when nothing is cached.
   *
   * @param isFresh When `true`, waits for a new load.
   *
   * @example
   * ```ts
   * const models = await modelsCache.get(url.searchParams.get('fresh') === '1');
   * ```
   *
   * @returns The value. It rejects only when the loader rejects.
   */
  readonly get: (isFresh?: boolean) => Promise<T>;
  /**
   * Drops the cached value and forgets the load in flight, whose result is then not cached. Call it after a command
   * that changes what the entry reads; calling it twice is safe.
   *
   * @example
   * ```ts
   * mcpCache.invalidate();
   * ```
   */
  readonly invalidate: () => void;
};

/**
 * What one load of a cache entry gave.
 */
export type SwrLoad<T> = SwrLoadFailed<T> | SwrLoadOk<T>;

/**
 * A load that read the value.
 */
export type SwrLoadOk<T> = {
  /**
   * When `true`, the value answers this read only and empties the cache, so the next read loads again: set for a
   * missing `agy`, so installing it shows on the next read. Omitted, the value is cached.
   */
  readonly isUncached?: boolean;
  /**
   * The discriminant.
   */
  readonly ok: true;
  /**
   * The value read; it is cached.
   */
  readonly value: T;
};

/**
 * A load that could not read the value, such as an `agy` run that timed out or exited with an error.
 */
export type SwrLoadFailed<T> = {
  /**
   * What to answer when nothing is cached, such as an empty list. It is never cached.
   */
  readonly fallback: T;
  /**
   * When `true`, `fallback` answers this read even when a value is cached: a partial read (an account read that ran out
   * of time) is newer than the cache. Omitted, the cached value wins.
   */
  readonly isFallbackPreferred?: boolean;
  /**
   * The discriminant.
   */
  readonly ok: false;
};

/**
 * A cached value and when it was read.
 */
export type SwrCached<T> = {
  /**
   * When the load finished, in milliseconds since the epoch.
   */
  readonly at: number;
  /**
   * The value.
   */
  readonly value: T;
};

/**
 * A time limit for a read whose steps race against it.
 */
export type Deadline<T> = {
  /**
   * Stops the timer once the read is done; calling it twice is safe.
   *
   * @example
   * ```ts
   * try { return await read(late); } finally { clear(); }
   * ```
   */
  readonly clear: () => void;
  /**
   * Resolves to the sentinel `T` when the time is up; never rejects.
   */
  readonly late: Promise<T>;
};

/**
 * One entry of `agy plugin list --json`, as its schema reads it.
 */
export type PluginListEntry = {
  /**
   * The plugin's description, when `agy` gives one.
   */
  readonly description?: string | undefined;
  /**
   * Whether it is enabled; omitted, it is.
   */
  readonly enabled?: boolean | undefined;
  /**
   * The plugin's name.
   */
  readonly name: string;
  /**
   * Where it came from, such as a marketplace, when `agy` gives it.
   */
  readonly source?: string | undefined;
  /**
   * Its version, when `agy` gives it.
   */
  readonly version?: string | undefined;
};
