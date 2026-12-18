import { Show, useContext } from 'solid-js';

import { Locale } from 'frames/locale/locale.ts';
import { messageText } from 'openchamber/i18n/i18n.ts';

import { TextLinks } from '../text-links/text-links.tsx';

import type { OutcomeProps } from './outcome.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Outcome line for an action's feedback: a polite status for success and an alert for failure, each with a text cue
 * (`Done:` or `Error:`) so the result does not rely on color.
 *
 * @param props Feedback to show.
 *
 * @returns Rendered outcome line, or nothing without feedback.
 */
export function Outcome(props: OutcomeProps): JSX.Element {
  const { t } = useContext(Locale);

  return (
    <Show when={props.feedback}>
      {(feedback) => (
        <p class={feedback().ok ? 'outcome success-text' : 'outcome error-text'} role={feedback().ok ? 'status' : 'alert'}>
          <strong>{feedback().ok ? t('common.done') : t('common.error')}</strong>

          <TextLinks text={messageText(feedback().text, t)} />
        </p>
      )}
    </Show>
  );
}
