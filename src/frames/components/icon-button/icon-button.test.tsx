import { createSignal, flush } from 'solid-js';
import { expect, it, vi } from 'vite-plus/test';

import { getByRole, mountView } from 'frames/testing/testing.ts';

import { RefreshIcon } from '../refresh-icon/refresh-icon.tsx';

import { IconButton } from './icon-button.tsx';

it('reports busy only while the icon is turning and keeps its accessible name', () => {
  const [turning, setTurning] = createSignal(true);

  const onRefresh = vi.fn<() => void>();

  const { dispose, root } = mountView(() => (
    <IconButton label="Refresh" onClick={onRefresh} turning={turning()}>
      <RefreshIcon />
    </IconButton>
  ));

  expect(getByRole(root, 'button', 'Refresh').getAttribute('aria-busy')).toBe('true');
  getByRole(root, 'button', 'Refresh').click();
  expect(onRefresh).toHaveBeenCalledTimes(1);
  setTurning(false);

  flush();

  expect(getByRole(root, 'button', 'Refresh').hasAttribute('aria-busy')).toBe(false);

  dispose();
});
