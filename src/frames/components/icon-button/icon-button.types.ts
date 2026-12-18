import type { JSX } from '@solidjs/web';

/**
 * Props for the square refresh/action icon button.
 */
export type IconButtonProps = {
  /**
   * Icon SVG element.
   */
  readonly children: JSX.Element;
  /**
   * Whether the button is disabled.
   */
  readonly disabled?: boolean;
  /**
   * Accessible tooltip and aria-label.
   */
  readonly label: string;
  /**
   * Click handler.
   *
   * @example
   * ```ts
   * onClick={() => void refresh()}
   * ```
   */
  readonly onClick: () => void;
  /**
   * Spins the icon while a refresh is in flight.
   */
  readonly turning?: boolean;
};
