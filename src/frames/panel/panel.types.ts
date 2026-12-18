import type {
  AccountSnapshot,
  CommandActionResult,
  ConversationsPreview,
  ConversationsSnapshot,
  DiagnosticsSnapshot,
  McpServerItem,
  ModelItem,
  PluginItem,
  RemoteControlStatus,
  UpdateSnapshot,
} from '../../agy/commands/commands.types.ts';
import type { LocaleHost } from '../locale/locale.types.ts';
import type { SectionStorage } from '../sections/sections.types.ts';
import type { AntigravityApi, FrameServiceHost, PanelServices, ServiceResult } from '../service-client/service-client.types.ts';
import type { ActionFeedback, ResourceState } from '../ui/ui.types.ts';
import type { HostClient } from '@openchamber/sdk';

/**
 * Available tabs inside the Antigravity Panel.
 */
export type PanelTabId = 'account' | 'diagnostics' | 'maintenance' | 'services' | 'tools';

/**
 * The part of OpenChamber's frame host the Panel uses: the local service, opening links, and the clipboard.
 */
export type PanelHost = FrameServiceHost & LocaleHost & Pick<HostClient, 'openUrl' | 'writeClipboard'>;

/**
 * Resources the Panel reads from the local service, each with its own load state and request sequence.
 */
export type PanelResourceKey =
  | 'account'
  | 'backups'
  | 'conversations'
  | 'diagnostics'
  | 'mcpServers'
  | 'models'
  | 'plugins'
  | 'remoteControl'
  | 'services'
  | 'update';

/**
 * A login state the Account tab follows by polling the account until it leaves it.
 */
export type WaitingLoginState = 'completing' | 'starting';

/**
 * Which account snapshot's login the Account tab hides: `any` while a cancel or a completed sign-in refreshes, that
 * snapshot when the refresh failed, or none.
 */
export type HiddenLogin = 'any' | AccountSnapshot | undefined;

/**
 * Conversation sort order offered by `agy conversations list`.
 */
export type ConversationSort = 'age' | 'size';

/**
 * The Maintenance action awaiting confirmation: deleting the previewed clean matches (`clean`), compacting the
 * previewed conversations (`compact`), deleting every backup (`delete-backups`), or deleting one listed conversation
 * (`delete:<id>`).
 */
export type MaintenanceConfirm = 'clean' | 'compact' | 'delete-backups' | `delete:${string}`;

/**
 * Part of the Maintenance tab an action's outcome is shown in.
 */
export type MaintenanceArea = 'backups' | 'clean' | 'compact' | 'list';

/**
 * An action's outcome and the part of the Maintenance tab it belongs to.
 */
export type AreaFeedback = {
  /**
   * Where the outcome is shown.
   */
  readonly area: MaintenanceArea;
  /**
   * The outcome.
   */
  readonly feedback: ActionFeedback;
};

/**
 * Which dry run a preview shows: a clean's matches or a compaction's idle conversations.
 */
export type PreviewKind = 'clean' | 'compact';

/**
 * Props for the list of conversations a preview matched.
 */
export type PreviewListProps = {
  /**
   * Text shown when nothing matched, such as `No conversations match these filters.`.
   */
  readonly emptyText: string;
  /**
   * The preview to list.
   */
  readonly preview: ConversationsPreview;
};

/**
 * Result of a mutating service call, as the Tools tab runs it.
 */
export type ToolsActionResult = ServiceResult<CommandActionResult>;

/**
 * Props for the top-level Panel component.
 */
export type PanelProps = {
  /**
   * OpenChamber frame host.
   */
  readonly host: PanelHost;
  /**
   * Present only when the current host supports device preferences.
   */
  readonly storage?: SectionStorage | undefined;
};

/**
 * Props for the Account tab.
 */
export type AccountTabProps = {
  /**
   * Account snapshot resource.
   */
  readonly account: ResourceState<AccountSnapshot>;
  /**
   * Typed service API client.
   */
  readonly api: AntigravityApi;
  /**
   * Copies a URL to the clipboard.
   *
   * @param text URL to copy.
   *
   * @example
   * ```ts
   * setFeedback(await onCopy('https://...'));
   * ```
   *
   * @returns Feedback for the user: copied, or why not.
   */
  readonly onCopy: (text: string) => Promise<ActionFeedback>;
  /**
   * Opens an external `https:` URL in the browser.
   *
   * @param url URL to open.
   *
   * @example
   * ```ts
   * const failure = await onOpenUrl('https://...');
   * ```
   *
   * @returns `null` when the host opened it, or feedback explaining why it did not.
   */
  readonly onOpenUrl: (url: string) => Promise<ActionFeedback | null>;
  /**
   * Refreshes the account snapshot after a sign-in or sign-out action.
   *
   * @example
   * ```ts
   * await onRefresh();
   * ```
   */
  readonly onRefresh: () => Promise<void>;
  /**
   * Reads the Remote Control status again after a CLI session change.
   *
   * @example
   * ```ts
   * await onRefreshRemoteControl();
   * ```
   */
  readonly onRefreshRemoteControl: () => Promise<void>;
};

/**
 * Resources and actions on the Services tab.
 */
export type ServicesTabProps = Pick<AccountTabProps, 'onRefreshRemoteControl'> & RemoteControlSectionProps & {
  /**
   * CLI host and shared server state.
   */
  readonly services: ResourceState<PanelServices>;
};

/**
 * Props for the Remote Control section of the Services tab.
 */
export type RemoteControlSectionProps = {
  /**
   * Typed service API client.
   */
  readonly api: AntigravityApi;
  /**
   * Opens an external `https:` URL in the browser.
   *
   * @param url URL to open.
   *
   * @example
   * ```ts
   * const failure = await onOpenUrl('https://...');
   * ```
   *
   * @returns `null` when the host opened it, or feedback explaining why it did not.
   */
  readonly onOpenUrl: (url: string) => Promise<ActionFeedback | null>;
  /**
   * Reads the Remote Control status again after a daemon action.
   *
   * @example
   * ```ts
   * await onRefresh();
   * ```
   */
  readonly onRefresh: () => Promise<void>;
  /**
   * Remote Control daemon status resource.
   */
  readonly remoteControl: ResourceState<RemoteControlStatus>;
};

/**
 * Props for the Maintenance tab.
 */
export type MaintenanceTabProps = {
  /**
   * Typed service API client.
   */
  readonly api: AntigravityApi;
  /**
   * Pre-compact backups resource.
   */
  readonly backups: ResourceState<ConversationsPreview>;
  /**
   * Conversations snapshot resource.
   */
  readonly conversations: ResourceState<ConversationsSnapshot>;
  /**
   * Changes the sort order and reloads conversations.
   *
   * @param sort Target sort order.
   *
   * @example
   * ```ts
   * onChangeSort('age');
   * ```
   */
  readonly onChangeSort: (sort: ConversationSort) => void;
  /**
   * Reloads conversations and backups.
   *
   * @example
   * ```ts
   * await onRefresh();
   * ```
   */
  readonly onRefresh: () => Promise<void>;
  /**
   * Current conversation sort order.
   */
  readonly sort: ConversationSort;
};

/**
 * Props for the Tools tab.
 */
export type ToolsTabProps = {
  /**
   * Typed service API client.
   */
  readonly api: AntigravityApi;
  /**
   * MCP servers resource.
   */
  readonly mcpServers: ResourceState<readonly McpServerItem[]>;
  /**
   * Available models resource.
   */
  readonly models: ResourceState<readonly ModelItem[]>;
  /**
   * Reloads MCP servers, plugins, and models.
   *
   * @example
   * ```ts
   * await onRefresh();
   * ```
   */
  readonly onRefresh: () => Promise<void>;
  /**
   * Plugins resource.
   */
  readonly plugins: ResourceState<readonly PluginItem[]>;
};

/**
 * Props for the Diagnostics tab.
 */
export type DiagnosticsTabProps = {
  /**
   * Typed service API client.
   */
  readonly api: AntigravityApi;
  /**
   * Diagnostics snapshot resource.
   */
  readonly diagnostics: ResourceState<DiagnosticsSnapshot>;
  /**
   * Reloads diagnostics after an update.
   *
   * @example
   * ```ts
   * await onRefresh();
   * ```
   */
  readonly onRefresh: () => Promise<void>;
  /**
   * Shared server support in the installed CLI.
   */
  readonly services: ResourceState<PanelServices>;
  /**
   * Automatic release check, independent of the local diagnostic read.
   */
  readonly update: ResourceState<UpdateSnapshot>;
};
