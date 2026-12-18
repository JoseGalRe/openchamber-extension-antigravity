import type { AccountSnapshot } from 'agy/commands/commands.types.ts';
import type { AntigravityApi } from 'frames/client/client.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
import type { ResourceState } from 'frames/components/resource-view/resource-view.types.ts';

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
