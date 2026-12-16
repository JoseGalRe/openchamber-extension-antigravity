import { createContext, createSignal, onCleanup, untrack } from 'solid-js';

import { messageText, translate } from '../../openchamber/i18n/i18n.ts';

import { SIGNED_OUT_MESSAGES } from './locale.messages.ts';

import type { AuthStatus } from '../../agy/commands/commands.types.ts';
import type { Translator } from '../../openchamber/i18n/i18n.types.ts';
import type { FrameLocale, LocaleHost } from './locale.types.ts';
import type { Context } from 'solid-js';

const english: Translator = translate.bind(null, 'en');

/**
 * Standalone controls use English until mounted under a host.
 */
export const Locale: Context<FrameLocale> = createContext<FrameLocale>({
  language: 'en',
  notify: () => {},
  t: english,
});

/**
 * Localizes the sign-in fallback but leaves specific CLI errors intact.
 *
 * @param auth Account status from the service.
 * @param t The current frame's translator.
 *
 * @returns The account summary to display.
 */
export function signedOutSummary(auth: AuthStatus, t: Translator): string {
  if (auth.error !== undefined) {
    return messageText(auth.error, t);
  }

  const message = SIGNED_OUT_MESSAGES.find((candidate) => messageText(candidate, english) === auth.summary);

  return messageText(message ?? auth.summary, t) || t('account.signed-out-summary');
}

/**
 * Follows the frame's host language without remounting forms or discarding drafts.
 *
 * @param host The current frame's SDK bridge.
 *
 * @returns The translator and notification channel scoped to this host.
 */
export function createLocale(host: LocaleHost): FrameLocale {
  const [locale, setLocale] = createSignal<null | string>(null);

  const t: Translator = (key, values) => translate(locale(), key, values);

  const stop = host.onLocale?.((language) => {
    setLocale(language);
    document.documentElement.lang = language;
  });

  if (stop) {
    onCleanup(stop);
  }

  return {
    get language() {
      return locale() ?? 'en';
    },
    notify(title) {
      void host.notify?.({ title: `Antigravity: ${untrack(() => messageText(title, t))}` }).catch(() => {
        // Notifications are optional. The inline outcome still reports the operation's result.
        return undefined;
      });
    },
    t,
  };
}
