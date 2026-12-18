import { createContext, createSignal, For, onCleanup, Show, useContext } from 'solid-js';

import { isHttpsUrl } from 'frames/client/client.ts';
import { Locale } from 'frames/locale/locale.ts';

import type { OpenLink, TextLinksProps } from './text-links.types.ts';
import type { JSX } from '@solidjs/web';
import type { Context } from 'solid-js';

export const LinkHost: Context<null | OpenLink> = createContext<null | OpenLink>(null);

/**
 * Makes HTTPS URLs in text keyboard-accessible without navigating the sandbox or parsing HTML.
 *
 * @param props CLI text.
 *
 * @returns Text with actionable links when a host is connected.
 */
export function TextLinks(props: TextLinksProps): JSX.Element {
  const open = useContext(LinkHost);

  const { t } = useContext(Locale);

  const [failed, setFailed] = createSignal(false);

  let isDisposed = false;

  onCleanup(() => {
    isDisposed = true;
  });

  async function follow(url: string): Promise<void> {
    setFailed(false);

    try {
      await open?.(url);
    } catch {
      if (!isDisposed) {
        setFailed(true);
      }
    }
  }

  return (
    <>
      <For each={props.text.split(/(\bhttps:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]}])/iu)}>
        {(part) => (
          <Show fallback={part} when={open && /^https:\/\//i.test(part) && isHttpsUrl(part)}>
            <button class="text-link" onClick={() => void follow(part)} type="button">{part}</button>
          </Show>
        )}
      </For>

      <Show when={failed()}>
        <span class="error-text" role="alert">{t('links.open-failed')}</span>
      </Show>
    </>
  );
}
