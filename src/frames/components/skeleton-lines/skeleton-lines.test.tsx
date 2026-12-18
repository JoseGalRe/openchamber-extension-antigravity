import { expect, it } from 'vite-plus/test';

import { mountView } from 'frames/testing/testing.ts';

import { SkeletonLines } from './skeleton-lines.tsx';

it('marks the requested placeholder lines as loading', () => {
  const { dispose, root } = mountView(() => <SkeletonLines count={3} />);

  const placeholder = root.firstElementChild;

  expect(placeholder?.getAttribute('aria-busy')).toBe('true');
  expect(placeholder?.childElementCount).toBe(3);

  dispose();
});
