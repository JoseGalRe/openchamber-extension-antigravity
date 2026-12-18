import type { ButtonProps } from '@openchamber/sdk/ui';

/**
 * Props for the SDK button wrapper: the kit's props plus an accessible name that adds item context.
 */
export type ActionButtonProps = ButtonProps & {
  /**
   * Accessible name when the visible label alone is ambiguous, such as `Remove fs` for a `Remove` button repeated
   * per item. It starts with the visible label so speech input still matches.
   */
  readonly ariaLabel?: string | undefined;
};
