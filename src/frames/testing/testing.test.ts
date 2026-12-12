import { afterEach, describe, expect, it } from 'vite-plus/test';

import { accessibleName, getByLabelText, getByRole, queryAllByRole } from './testing.ts';

afterEach(() => {
  document.body.replaceChildren();
});

describe('accessible test queries', () => {
  it('names elements by aria-label, aria-labelledby, wrapping label, and text', () => {
    document.body.innerHTML = [
      '<button aria-label="Remove fs">Remove</button>',
      '<span id="caption">Sort</span><button aria-labelledby="caption missing">Size</button>',
      '<label>Server name<input></label>',
      '<div role="textbox" aria-label="Rich"></div>',
      '<p role="status"> Done </p>',
    ].join('');

    expect(getByRole(document.body, 'button', 'Remove fs').textContent).toBe('Remove');
    expect(getByRole(document.body, 'button', 'Sort').textContent).toBe('Size');
    expect(getByLabelText(document.body, 'Server name').tagName).toBe('INPUT');
    expect(accessibleName(getByRole(document.body, 'status'))).toBe('Done');
    expect(queryAllByRole(document.body, 'button')).toHaveLength(2);
  });

  it('fails loudly on no match, many matches, or a non-input textbox', () => {
    document.body.innerHTML = '<button>Twin</button><button>Twin</button><div role="textbox" aria-label="Rich"></div>';

    expect(() => getByRole(document.body, 'button', 'Missing')).toThrow('found 0');
    expect(() => getByRole(document.body, 'button', 'Twin')).toThrow('found 2');
    expect(() => getByLabelText(document.body, 'Rich')).toThrow('is not an input');
  });
});
