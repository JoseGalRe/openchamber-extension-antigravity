import type { JSX } from '@solidjs/web';

/**
 * Props for a card container.
 */
export type CardProps = {
  /**
   * Card content.
   */
  readonly children: JSX.Element;
  /**
   * Optional extra CSS class name.
   */
  readonly class?: string;
};
