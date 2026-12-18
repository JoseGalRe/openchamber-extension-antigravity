import { expect, it, vi } from 'vite-plus/test';

import { chooseOption, getByRole, mountView } from 'frames/testing/testing.ts';

import { Select } from './select.tsx';

it('opens a listbox and reports the selected option id', async () => {
  const onChange = vi.fn<(value: string) => void>();

  const options = [
    { id: 'size', label: 'Size' },
    { id: 'age', label: 'Age' },
  ];

  const { dispose, root } = mountView(() => <Select label="Sort" onChange={onChange} options={options} value="size" />);

  expect(getByRole(root, 'button', 'Sort').getAttribute('aria-haspopup')).toBe('listbox');
  await chooseOption(root, 'Sort', 'Age');
  expect(onChange).toHaveBeenCalledExactlyOnceWith('age');

  dispose();
});
