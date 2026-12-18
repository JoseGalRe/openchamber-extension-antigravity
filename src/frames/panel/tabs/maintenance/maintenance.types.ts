import type { ConversationsPreview, ConversationsSnapshot } from 'agy/commands/commands.types.ts';
import type { AntigravityApi } from 'frames/client/client.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
import type { ResourceState } from 'frames/components/resource-view/resource-view.types.ts';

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
