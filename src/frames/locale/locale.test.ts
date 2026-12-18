import { createRoot } from 'solid-js';
import { describe, expect, it, vi } from 'vite-plus/test';

import { translate } from 'openchamber/i18n/i18n.ts';

import { flush } from '../testing/testing.ts';

import { SIGN_IN_FAILED } from './locale.messages.ts';
import { createLocale } from './locale.ts';

import type { LocaleHost } from './locale.types.ts';

describe('frame locale', () => {
  it('translates the same notification again when the host changes language and unsubscribes on disposal', async () => {
    const previous = document.documentElement.lang;
    const stop = vi.fn<() => void>();
    const onLocale = vi.fn<NonNullable<LocaleHost['onLocale']>>(() => stop);
    const notify = vi.fn<NonNullable<LocaleHost['notify']>>().mockResolvedValue({ delivered: true });

    const { dispose, locale } = createRoot((cleanup) => ({
      dispose: cleanup,
      locale: createLocale({ notify, onLocale }),
    }));

    try {
      locale.notify(SIGN_IN_FAILED);
      expect(notify).toHaveBeenLastCalledWith({ title: 'Antigravity: Sign-in failed' });

      onLocale.mock.calls[0]?.[0]('es');

      await flush();

      expect(document.documentElement.lang).toBe('es');

      locale.notify(SIGN_IN_FAILED);
      expect(notify).toHaveBeenLastCalledWith({ title: `Antigravity: ${translate('es', 'notifications.sign-in-failed')}` });
    } finally {
      dispose();

      document.documentElement.lang = previous;
    }

    expect(stop).toHaveBeenCalledTimes(1);
  });
});
