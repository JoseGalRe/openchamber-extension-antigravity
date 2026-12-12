import { describe, expect, it } from 'vite-plus/test';

import { isValidLoginCode } from './login-code.ts';

describe('isValidLoginCode', () => {
  it('accepts a code on one line of 1 to 512 characters, after trimming', () => {
    expect(isValidLoginCode('4/0AQ-code')).toBe(true);
    expect(isValidLoginCode('  4/0AQ-code \n')).toBe(true);
    expect(isValidLoginCode('x'.repeat(512))).toBe(true);
  });

  it('refuses an empty, long or multi-line code, or one with a control character', () => {
    expect(isValidLoginCode('')).toBe(false);
    expect(isValidLoginCode(' '.repeat(3))).toBe(false);
    expect(isValidLoginCode('x'.repeat(513))).toBe(false);
    expect(isValidLoginCode('abc\ndef')).toBe(false);
    expect(isValidLoginCode('abc\tdef')).toBe(false);
    expect(isValidLoginCode('abc\u{7F}')).toBe(false);
  });
});
