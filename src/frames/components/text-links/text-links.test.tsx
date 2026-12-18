import { expect, it, vi } from 'vite-plus/test';

import { flush, getByRole, mountView, queryAllByRole } from 'frames/testing/testing.ts';

import { LinkHost, TextLinks } from './text-links.tsx';

import type { OpenLink } from './text-links.types.ts';

it('opens only HTTPS links on request and clears a failed attempt on retry', async () => {
  const open = vi.fn<OpenLink>().mockRejectedValueOnce(new Error('blocked')).mockResolvedValue(undefined);
  const text = 'See https://example.com/help, or http://localhost:9999.';

  const { dispose, root } = mountView(() => (
    <LinkHost value={open}>
      <TextLinks text={text} />
    </LinkHost>
  ));

  expect(root.textContent).toBe(text);
  expect(queryAllByRole(root, 'button')).toHaveLength(1);
  expect(open).not.toHaveBeenCalled();

  const link = getByRole(root, 'button', 'https://example.com/help');

  link.click();

  await flush();

  expect(open).toHaveBeenCalledExactlyOnceWith('https://example.com/help');
  expect(getByRole(root, 'alert', 'OpenChamber could not open the link.')).toBeTruthy();

  link.click();

  await flush();

  expect(open).toHaveBeenCalledTimes(2);
  expect(queryAllByRole(root, 'alert')).toHaveLength(0);

  dispose();
});
