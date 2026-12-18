import { expect, it } from 'vite-plus/test';

import { mountView } from 'frames/testing/testing.ts';

import { ChevronIcon } from './chevron-icon.tsx';

it('leaves the expanded state announcement to the section toggle', () => {
  const { dispose, root } = mountView(() => <ChevronIcon />);

  expect(root.firstElementChild?.getAttribute('aria-hidden')).toBe('true');

  dispose();
});
