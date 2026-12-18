import type { HostClient } from '@openchamber/sdk';

/**
 * The host's link handler, scoped to one panel.
 */
export type OpenLink = HostClient['openUrl'];

/**
 * Plain CLI text with optional HTTPS links.
 */
export type TextLinksProps = {
  /**
   * Text to render verbatim.
   */
  readonly text: string;
};
