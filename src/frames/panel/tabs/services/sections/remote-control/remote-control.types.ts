import type { RemoteControlStatus } from 'agy/commands/commands.types.ts';
import type { AntigravityApi } from 'frames/client/client.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
import type { ResourceState } from 'frames/components/resource-view/resource-view.types.ts';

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
   *
   * @returns A promise that settles after the status read.
   */
  readonly onRefresh: () => Promise<void>;
  /**
   * Remote Control daemon status resource.
   */
  readonly remoteControl: ResourceState<RemoteControlStatus>;
};
