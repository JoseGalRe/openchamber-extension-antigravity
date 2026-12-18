import { expect, it, vi } from 'vite-plus/test';

import { getByLabelText, mountView } from 'frames/testing/testing.ts';

import { TextField } from './text-field.tsx';

it('applies the requested input attributes only to the corresponding field', () => {
  const onChange = vi.fn<() => void>();

  const { dispose, root } = mountView(() => (
    <>
      <TextField
        autocomplete="off"
        label="Code"
        maxLength={512}
        onChange={onChange}
        password={true}
        spellcheck={false}
        value=""
      />

      <TextField label="Plain" onChange={onChange} value="" />

      <TextField inputMode="numeric" label="Count" onChange={onChange} value="0" />
    </>
  ));

  const code = getByLabelText(root, 'Code');

  expect(code.type).toBe('password');
  expect(code.getAttribute('autocomplete')).toBe('off');
  expect(code.getAttribute('maxlength')).toBe('512');
  expect(code.getAttribute('spellcheck')).toBe('false');
  expect(getByLabelText(root, 'Plain').hasAttribute('maxlength')).toBe(false);
  expect(getByLabelText(root, 'Plain').hasAttribute('inputmode')).toBe(false);
  expect(getByLabelText(root, 'Count').getAttribute('inputmode')).toBe('numeric');

  dispose();
});
