import { expect, it, vi } from 'vite-plus/test';

import { getByLabelText, mountView, typeInto } from 'frames/testing/testing.ts';

import { SearchField } from './search-field.tsx';

it('reports the query typed into the named search field', async () => {
  const onChange = vi.fn<(value: string) => void>();

  const { dispose, root } = mountView(() => <SearchField label="Filter" onChange={onChange} value="" />);

  await typeInto(getByLabelText(root, 'Filter', 'searchbox'), 'Gemini');
  expect(onChange).toHaveBeenCalledExactlyOnceWith('Gemini');

  dispose();
});
