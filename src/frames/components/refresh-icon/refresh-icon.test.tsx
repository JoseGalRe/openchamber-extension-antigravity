import { expect, it } from 'vite-plus/test';

import { mountView } from 'frames/testing/testing.ts';

import { RefreshIcon } from './refresh-icon.tsx';

it('keeps the refresh symbol hidden from screen readers', () => {
  const { dispose, root } = mountView(() => <RefreshIcon />);

  expect(root.firstElementChild?.getAttribute('aria-hidden')).toBe('true');

  dispose();
});
