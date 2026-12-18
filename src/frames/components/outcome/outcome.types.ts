import type { FrameMessage } from 'frames/locale/locale.types.ts';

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
