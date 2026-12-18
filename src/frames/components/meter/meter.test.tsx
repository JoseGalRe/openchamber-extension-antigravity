import { expect, it } from 'vite-plus/test';

import { getByRole, mountView, queryAllByRole } from 'frames/testing/testing.ts';

import { Meter } from './meter.tsx';

it('bounds the announced percentage and omits unavailable readings', () => {
  const { dispose, root } = mountView(() => (
    <>
      <Meter label="Gemini 5h" tone="warning" value={75} />

      <Meter label="Default" value={120} />

      <Meter label="Empty" value={-1} />

      <Meter label="Unavailable" value={null} />
    </>
  ));

  expect(getByRole(root, 'progressbar', 'Gemini 5h').getAttribute('aria-valuenow')).toBe('75');
  expect(getByRole(root, 'progressbar', 'Default').getAttribute('aria-valuenow')).toBe('100');
  expect(getByRole(root, 'progressbar', 'Empty').getAttribute('aria-valuenow')).toBe('0');
  expect(queryAllByRole(root, 'progressbar', 'Unavailable')).toHaveLength(0);

  dispose();
});
