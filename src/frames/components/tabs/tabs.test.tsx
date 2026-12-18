import { expect, it, vi } from 'vite-plus/test';

import { getByRole, mountView } from 'frames/testing/testing.ts';

import { Tabs } from './tabs.tsx';

it('marks the current tab and reports the id of the chosen tab', () => {
  const onChange = vi.fn<(id: string) => void>();

  const items = [
    { id: 'account', label: 'Account' },
    { id: 'tools', label: 'Tools' },
  ];

  const { dispose, root } = mountView(() => <Tabs activeId="account" items={items} onChange={onChange} />);

  expect(getByRole(root, 'tab', 'Account').getAttribute('aria-selected')).toBe('true');
  getByRole(root, 'tab', 'Tools').click();
  expect(onChange).toHaveBeenCalledExactlyOnceWith('tools');

  dispose();
});
