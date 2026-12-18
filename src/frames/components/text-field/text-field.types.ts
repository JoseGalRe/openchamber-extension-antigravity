import type { TextFieldProps } from '@openchamber/sdk/ui';

/**
 * Props for the SDK text field wrapper: the kit's props plus input attributes the kit does not expose.
 */
export type FieldProps = TextFieldProps & {
  /**
   * Value of the input's `autocomplete` attribute, such as `off` for one-time codes.
   */
  readonly autocomplete?: string;
  /**
   * Value of the input's `inputmode` attribute, such as `numeric` for a count, which picks the on-screen keyboard.
   */
  readonly inputMode?: 'numeric' | 'text';
  /**
   * Maximum number of characters the input accepts.
   */
  readonly maxLength?: number;
  /**
   * Whether the browser may spell-check the input.
   */
  readonly spellcheck?: boolean;
};
