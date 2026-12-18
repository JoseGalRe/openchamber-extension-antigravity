import { createSignal, flush } from 'solid-js';
import { expect, it } from 'vite-plus/test';

import { getByRole, mountView } from 'frames/testing/testing.ts';

import { Outcome } from './outcome.tsx';

import type { ActionFeedback } from './outcome.types.ts';

it('announces outcomes with a text cue and the right live role', () => {
  const [feedback, setFeedback] = createSignal<ActionFeedback | null>(null);

  const { dispose, root } = mountView(() => <Outcome feedback={feedback()} />);

  expect(root.textContent).toBe('');
  setFeedback({ ok: true, text: 'Saved.' });

  flush();

  expect(getByRole(root, 'status', 'Done: Saved.')).toBeTruthy();

  setFeedback({ ok: false, text: 'Broken.' });

  flush();

  expect(getByRole(root, 'alert', 'Error: Broken.')).toBeTruthy();

  dispose();
});
