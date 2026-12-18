import { createSignal, flush } from 'solid-js';
import { expect, it, vi } from 'vite-plus/test';

import { getByRole, mountView } from 'frames/testing/testing.ts';

import { Button } from './button.tsx';

it('falls back to the latest label when the accessible name is cleared', () => {
  const [label, setLabel] = createSignal('Click me');
  const [ariaLabel, setAriaLabel] = createSignal<string | undefined>('Click me now');

  const onClick = vi.fn<() => void>();

  const { dispose, root } = mountView(() => <Button ariaLabel={ariaLabel()} label={label()} onClick={onClick} />);

  getByRole(root, 'button', 'Click me now').click();
  expect(onClick).toHaveBeenCalledTimes(1);

  setLabel('Updated');
  setAriaLabel(undefined);

  flush();

  expect(getByRole(root, 'button', 'Updated').getAttribute('aria-label')).toBe('Updated');

  dispose();
});
