import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { createReleaseReader } from './updates.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('createReleaseReader', () => {
  it('shares requests, reads split headings, caches releases for an hour and retries failures after five minutes', async () => {
    vi.useFakeTimers();

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('# History\n## 1.'));
        controller.enqueue(new TextEncoder().encode('6.0\r\n## 1.5.32\n'));
        controller.close();
      },
    });

    const request = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(new Response(stream))
      .mockResolvedValueOnce(new Response('## 1.6.1\n'));

    vi.stubGlobal('fetch', request);

    const read = createReleaseReader();

    await expect(Promise.all([read(), read()])).resolves.toEqual([null, null]);
    await expect(read()).resolves.toBeNull();
    expect(request).toHaveBeenCalledTimes(1);

    expect(request).toHaveBeenCalledWith(
      'https://raw.githubusercontent.com/google-antigravity/antigravity-cli/main/CHANGELOG.md',
      expect.objectContaining({ credentials: 'omit', redirect: 'error', signal: expect.any(AbortSignal) }),
    );

    vi.advanceTimersByTime(300_000);
    await expect(read()).resolves.toBe('1.6.0');
    vi.advanceTimersByTime(3_599_999);
    await expect(read()).resolves.toBe('1.6.0');
    vi.advanceTimersByTime(1);
    await expect(read()).resolves.toBe('1.6.1');
  });

  it('treats missing, oversized, truncated and malformed first headings as unknown', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response('## 1.6.0\n', { status: 404 }))
      .mockResolvedValueOnce(new Response(`${'x'.repeat(4096)}\n## 1.6.1\n`))
      .mockResolvedValueOnce(new Response('## 1.6.0'))
      .mockResolvedValueOnce(new Response('## 1.7.0-dev\n## 1.6.0\n'));

    vi.stubGlobal('fetch', request);

    for (let index = 0; index < 5; index += 1) {
      await expect(createReleaseReader()()).resolves.toBeNull();
    }
  });
});
