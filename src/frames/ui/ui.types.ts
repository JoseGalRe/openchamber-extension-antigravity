import type { FrameMessage } from '../locale/locale.types.ts';
import type { HostClient } from '@openchamber/sdk';
import type { ButtonProps, TextFieldProps } from '@openchamber/sdk/ui';
import type { JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';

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

/**
 * What came of a user action, shown below the control that started it.
 */
export type ActionFeedback = {
  /**
   * `true` when the action succeeded, `false` when it failed.
   */
  readonly ok: boolean;
  /**
   * Message for the user, without the `Done:` or `Error:` cue the outcome line adds.
   */
  readonly text: FrameMessage;
};

/**
 * Props for the outcome line that announces an action's feedback.
 */
export type OutcomeProps = {
  /**
   * Feedback to show, or `null` to show nothing.
   */
  readonly feedback: ActionFeedback | null;
};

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

/**
 * Load state of a resource read from the local service.
 */
export type ResourceStatus = 'error' | 'loading' | 'ready';

/**
 * One resource read from the local service, with its own load state and error.
 */
export type ResourceState<T> = {
  /**
   * Message of the last failed read, when `status` is `error`.
   */
  readonly error?: FrameMessage;
  /**
   * Whether the resource is loading, loaded, or failed to load.
   */
  readonly status: ResourceStatus;
  /**
   * Last value read, kept after a later read fails.
   */
  readonly value?: T;
};

/**
 * Props for the view that shows a resource's skeleton, error banner, or content.
 */
export type ResourceViewProps<T extends object> = {
  /**
   * Renders the loaded value.
   *
   * @param value Accessor of the loaded value.
   *
   * @example
   * ```tsx
   * {(servers) => <ServerList servers={servers()} />}
   * ```
   *
   * @returns The resource's content.
   */
  readonly children: (value: Accessor<NonNullable<T>>) => JSX.Element;
  /**
   * Title of the error banner.
   */
  readonly errorTitle: string;
  /**
   * Number of skeleton lines while the first read is in flight.
   */
  readonly lines: number;
  /**
   * The resource to show.
   */
  readonly resource: ResourceState<T>;
};

/**
 * Props for a collapsible section with an optional header action.
 */
export type SectionProps = {
  /**
   * Optional action rendered on the right side of the section header.
   */
  readonly action?: JSX.Element;
  /**
   * Section body content.
   */
  readonly children: JSX.Element;
  /**
   * Whether the section starts collapsed.
   */
  readonly defaultCollapsed?: boolean;
  /**
   * Stable, language-independent preference key.
   */
  readonly id: string;
  /**
   * Concise status shown in place of the header action while folded.
   */
  readonly summary?: string | undefined;
  /**
   * Section heading text.
   */
  readonly title: string;
  /**
   * Whether the section spans both columns when its tab lays sections in two (a long list, or content that needs the
   * width).
   */
  readonly wide?: boolean;
};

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

/**
 * Props for a horizontal quota/usage meter bar.
 */
export type MeterProps = {
  /**
   * Accessible label for the progress bar.
   */
  readonly label: string;
  /**
   * Tone applied to the filled portion of the bar.
   */
  readonly tone?: 'error' | 'primary' | 'success' | 'warning';
  /**
   * Percentage between 0 and 100. A null share is unknown and has no progress bar.
   */
  readonly value: null | number;
};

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

/**
 * Props for loading skeleton placeholder bars.
 */
export type SkeletonLinesProps = {
  /**
   * Number of placeholder lines to draw.
   */
  readonly count: number;
};
