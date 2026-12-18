import { expect, it } from 'vite-plus/test';

import { mountView } from 'frames/testing/testing.ts';

import { AntigravityMark } from './antigravity-mark.tsx';

it('keeps the decorative Antigravity mark out of the accessible name', () => {
  const { dispose, root } = mountView(() => <AntigravityMark />);

  expect(root.firstElementChild?.getAttribute('aria-hidden')).toBe('true');

  dispose();
});
