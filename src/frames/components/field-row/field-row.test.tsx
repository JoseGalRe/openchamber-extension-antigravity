import { expect, it } from 'vite-plus/test';

import { mountView } from 'frames/testing/testing.ts';

import { FieldRow } from './field-row.tsx';

it('keeps labels paired with their plain and monospace values', () => {
  const { dispose, root } = mountView(() => (
    <>
      <FieldRow label="Version" mono={true} value="1.5.29" />

      <FieldRow label="Status" value="Active" />
    </>
  ));

  expect(root.textContent).toContain('Version1.5.29');
  expect(root.textContent).toContain('StatusActive');

  dispose();
});
