import type { DiagnosticsSnapshot, UpdateSnapshot } from 'agy/commands/commands.types.ts';
import type { AntigravityApi, PanelServices } from 'frames/client/client.types.ts';
import type { ResourceState } from 'frames/components/resource-view/resource-view.types.ts';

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
