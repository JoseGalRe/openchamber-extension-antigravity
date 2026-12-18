import { expect, it, vi } from 'vite-plus/test';

import { getByRole, mountView } from 'frames/testing/testing.ts';

import { Toggle } from './toggle.tsx';

it('announces the initial switch state and reports the requested change', () => {
  const onChange = vi.fn<(checked: boolean) => void>();

  const { dispose, root } = mountView(() => <Toggle checked={false} label="Enable" onChange={onChange} />);

  const toggle = getByRole(root, 'switch', 'Enable');

  expect(toggle.getAttribute('aria-checked')).toBe('false');
  toggle.click();
  expect(onChange).toHaveBeenCalledExactlyOnceWith(true);

  dispose();
});
