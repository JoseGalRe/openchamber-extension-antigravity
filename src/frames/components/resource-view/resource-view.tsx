import { Show, useContext } from 'solid-js';

import { Locale } from 'frames/locale/locale.ts';
import { messageText } from 'openchamber/i18n/i18n.ts';

import { Banner } from '../banner/banner.tsx';
import { SkeletonLines } from '../skeleton-lines/skeleton-lines.tsx';

import type { ResourceViewProps } from './resource-view.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Shows one resource read from the local service: skeleton lines until its first read, an error banner when its last
 * read failed, and its content whenever a value has been read.
 *
 * @param props Resource, error title, skeleton size, and content renderer.
 *
 * @returns Rendered resource view.
 */
export function ResourceView<T extends object>(props: ResourceViewProps<T>): JSX.Element {
  const { t } = useContext(Locale);

  return (
    <>
      <Show when={props.resource.status === 'error' && props.resource.error}>
        {(error) => <Banner body={messageText(error(), t)} title={props.errorTitle} tone="error" />}
      </Show>

      <Show
        fallback={(
          <Show when={props.resource.status === 'loading'}>
            <SkeletonLines count={props.lines} />
          </Show>
        )}
        when={props.resource.value}>
        {(value) => props.children(value)}
      </Show>
    </>
  );
}
