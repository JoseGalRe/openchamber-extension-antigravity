/**
 * The public CLI release history. Never send host credentials or follow redirects.
 */
const CHANGELOG = 'https://raw.githubusercontent.com/google-antigravity/antigravity-cli/main/CHANGELOG.md';

/**
 * Read only the first release heading. A malformed or truncated response is inconclusive.
 *
 * @returns The first stable version or null when it cannot be verified.
 */
async function readRelease(): Promise<null | string> {
  try {
    const response = await fetch(CHANGELOG, {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok || !response.body) {
      await response.body?.cancel();

      return null;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let prefix = '';

    try {
      while (prefix.length < 4096) {
        const chunk = await reader.read();

        if (chunk.done) {
          break;
        }

        prefix += decoder.decode(chunk.value.subarray(0, 4096 - prefix.length), { stream: true });

        const heading = /^## [^\r\n]*\r?\n/m.exec(prefix);

        if (heading) {
          return /^## (\d{1,9}\.\d{1,9}\.\d{1,9})\r?\n$/.exec(heading[0])?.[1] ?? null;
        }
      }
    } finally {
      await reader.cancel();
    }
  } catch {
    // Timeout, an offline host or an unreadable response all mean the release is unknown.
    return null;
  }

  return null;
}

/**
 * Share one check across panels. Retry a failed check sooner without polling when no panel is open.
 *
 * @returns A reader for the published stable version, or null when unverified.
 */
export function createReleaseReader(): () => Promise<null | string> {
  let check: Promise<null | string> | undefined;
  let expires = 0;

  async function refresh(): Promise<null | string> {
    const version = await readRelease();

    expires = Date.now() + (version ? 60 : 5) * 60_000;

    return version;
  }

  return () => {
    if (!check || Date.now() >= expires) {
      expires = Number.POSITIVE_INFINITY;
      check = refresh();
    }

    return check;
  };
}
