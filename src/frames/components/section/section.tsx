import { children, createSignal, Show, untrack, useContext } from 'solid-js';

import { Sections } from 'frames/sections/sections.ts';

import { ChevronIcon } from '../chevron-icon/chevron-icon.tsx';

import type { SectionProps } from './section.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Collapsible section with heading and optional right-side action.
 *
 * @param props Section props.
 *
 * @returns Rendered section.
 */
export function Section(props: SectionProps): JSX.Element {
  const preferences = useContext(Sections);
  const id = untrack(() => props.id);

  const [local, setLocal] = createSignal(untrack(() => Boolean(props.defaultCollapsed)));
  const isCollapsed = () => preferences?.get(id) ?? local();

  const action = children(() => props.action);

  preferences?.load(id);

  function toggle(): void {
    const isNextCollapsed = !isCollapsed();

    setLocal(isNextCollapsed);
    preferences?.set(id, isNextCollapsed);
  }

  return (
    <section class={props.wide ? 'section section-wide' : 'section'}>
      <div class="section-header">
        <button
          aria-expanded={isCollapsed() ? 'false' : 'true'}
          class="section-toggle"
          onClick={() => toggle()}
          type="button">
          <ChevronIcon />

          <span>{props.title}</span>
        </button>

        <Show fallback={action()} when={isCollapsed()}>
          <Show when={props.summary}>
            {(summary) => <span class="muted">{summary()}</span>}
          </Show>
        </Show>
      </div>

      <Show when={!isCollapsed()}>
        <div class="section-body">{props.children}</div>
      </Show>
    </section>
  );
}
