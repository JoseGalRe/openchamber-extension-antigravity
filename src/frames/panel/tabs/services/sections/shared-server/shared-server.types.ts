import type { AntigravityApi, PanelServices } from 'frames/client/client.types.ts';
import type { ResourceState } from 'frames/components/resource-view/resource-view.types.ts';

/**
 * Resources and actions for the shared server on the CLI host.
 */
export type SharedServerSectionProps = {
  /**
   * Typed service API client.
   */
  readonly api: AntigravityApi;
  /**
   * Reads the shared server state after a server action.
   *
   * @example
   * ```ts
   * await onRefresh();
   * ```
   *
   * @returns A promise that settles after the services read.
   */
  readonly onRefresh: () => Promise<void>;
  /**
   * CLI host and shared server state.
   */
  readonly services: ResourceState<PanelServices>;
};
