/**
 * The longest authorization code relayed to `agy login`, in characters.
 */
export const LOGIN_CODE_MAX: number = 512;

/**
 * Whether `code` is an authorization code the Service relays to `agy login --no-browser`: after trimming, 1 to 512
 * characters on one line, with no control character (U+0000 to U+001F, U+007F). The Panel checks it before it sends a
 * code and the Service again before `agy` reads it, so both agree. It uses no Node built-in, so the frames import it.
 *
 * @param code The code as the user pasted it.
 *
 * @returns `true` when the Service accepts it.
 */
export function isValidLoginCode(code: string): boolean {
  const trimmed = code.trim();

  if (trimmed.length === 0 || trimmed.length > LOGIN_CODE_MAX) {
    return false;
  }

  for (const character of trimmed) {
    if (character === '\u{7F}' || character < ' ') {
      return false;
    }
  }

  return true;
}
