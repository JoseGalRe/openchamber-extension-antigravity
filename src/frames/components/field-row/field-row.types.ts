/**
 * Props for a key/value metadata row inside a card.
 */
export type FieldRowProps = {
  /**
   * Field label on the left.
   */
  readonly label: string;
  /**
   * Whether to render the value in monospace.
   */
  readonly mono?: boolean;
  /**
   * Field value on the right.
   */
  readonly value: string;
};
