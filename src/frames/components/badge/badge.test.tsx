import { createSignal, flush } from 'solid-js';
import { expect, it } from 'vite-plus/test';

import { mountView } from 'frames/testing/testing.ts';

import { Badge } from './badge.tsx';

it('replaces the badge label when the state changes', () => {
  const [label, setLabel] = createSignal('Ready');

  const { dispose, root } = mountView(() => <Badge label={label()} tone="success" />);

  expect(root.textContent).toBe('Ready');
  setLabel('Active');

  flush();

  expect(root.textContent).toBe('Active');

  dispose();
});
