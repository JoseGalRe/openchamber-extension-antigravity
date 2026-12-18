/**
 * Props for an inline confirmation row (replaces modal dialogs).
 */
export type ConfirmRowProps = {
  /**
   * Whether the confirmed action is currently running.
   */
  readonly busy?: boolean;
  /**
   * Label on the confirm button.
   */
  readonly confirmLabel: string;
  /**
   * Variant of the confirm button: `destructive` (the default) for an action that deletes or signs out, `default` for
   * one that changes files but can be undone.
   */
  readonly confirmVariant?: 'default' | 'destructive';
  /**
   * Confirmation prompt explaining what will happen.
   */
  readonly message: string;
  /**
   * Callback invoked when the user cancels.
   *
   * @example
   * ```ts
   * onCancel={() => setConfirming(false)}
   * ```
   *
   * @returns The resource's content.
   */
  readonly onCancel: () => void;
  /**
   * Callback invoked when the user confirms.
   *
   * @example
   * ```ts
   * onConfirm={() => void doLogout()}
   * ```
   */
  readonly onConfirm: () => void;
};
