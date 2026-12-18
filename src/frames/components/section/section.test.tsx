import { flush } from 'solid-js';
import { expect, it, vi } from 'vite-plus/test';

import { getByRole, mountView, queryAllByRole } from 'frames/testing/testing.ts';

import { Button } from '../button/button.tsx';

import { Section } from './section.tsx';

it('shows one action while expanded and swaps it for the summary when folded', () => {
  const onAction = vi.fn<() => void>();

  const { dispose, root } = mountView(() => (
    <>
      <Section action={<Button label="Add" onClick={onAction} />} id="quota" summary="Low" title="Quota">
        <p>1.5.29</p>
      </Section>

      <Section defaultCollapsed={true} id="folded" title="Folded">
        <p>Hidden body</p>
      </Section>
    </>
  ));

  const toggle = getByRole(root, 'button', 'Quota');

  expect(getByRole(root, 'button', 'Folded').getAttribute('aria-expanded')).toBe('false');
  expect(root.textContent).not.toContain('Hidden body');
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(queryAllByRole(root, 'button', 'Add')).toHaveLength(1);
  expect(root.textContent).toContain('1.5.29');
  toggle.click();

  flush();

  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(queryAllByRole(root, 'button', 'Add')).toHaveLength(0);
  expect(root.textContent).not.toContain('1.5.29');
  expect(root.textContent).toContain('Low');
  toggle.click();

  flush();

  getByRole(root, 'button', 'Add').click();
  expect(onAction).toHaveBeenCalledTimes(1);

  dispose();
});
