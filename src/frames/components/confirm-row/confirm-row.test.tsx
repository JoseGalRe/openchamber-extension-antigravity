import { expect, it, vi } from 'vite-plus/test';

import { flush, getByRole, mountView } from 'frames/testing/testing.ts';

import { ConfirmRow } from './confirm-row.tsx';

it('asks inline, focusing its Cancel button, and answers both ways', async () => {
  const onCancel = vi.fn<() => void>();
  const onConfirm = vi.fn<() => void>();

  const { dispose, root } = mountView(() => (
    <ConfirmRow confirmLabel="Delete" message="Remove item?" onCancel={onCancel} onConfirm={onConfirm} />
  ));

  await flush();

  const row = getByRole(root, 'alert');

  expect(document.activeElement).toBe(getByRole(row, 'button', 'Cancel'));
  getByRole(row, 'button', 'Cancel').click();
  getByRole(row, 'button', 'Delete').click();
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onConfirm).toHaveBeenCalledTimes(1);

  dispose();
});
