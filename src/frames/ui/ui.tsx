import {
  mountBadge,
  mountBanner,
  mountButton,
  mountSearchField,
  mountSelect,
  mountSwitch,
  mountTabs,
  mountTextField,
} from '@openchamber/sdk/ui';
import { children, createEffect, createSignal, For, onCleanup, onSettled, Show, untrack, useContext } from 'solid-js';

import { messageText } from '../../openchamber/i18n/i18n.ts';
import { Locale } from '../locale/locale.ts';
import { Sections } from '../sections/sections.ts';

import { TextLinks } from './links.tsx';

import type {
  ActionButtonProps,
  CardProps,
  ConfirmRowProps,
  FieldProps,
  FieldRowProps,
  IconButtonProps,
  MeterProps,
  OutcomeProps,
  ResourceViewProps,
  SectionProps,
  SkeletonLinesProps,
} from './ui.types.ts';
import type {
  BadgeProps,
  BannerProps,
  CheckboxProps,
  Handle,
  SearchFieldProps,
  SelectProps,
  TabsProps,
} from '@openchamber/sdk/ui';
import type { JSX } from '@solidjs/web';

function touchDeep(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      touchDeep(item);
    }

    return;
  }

  if (value === null || typeof value !== 'object' || (Object.getPrototypeOf(value) !== Object.prototype)) {
    return;
  }

  for (const item of Object.values(value)) {
    touchDeep(item);
  }
}

function kit<P extends object>(mount: (root: Element, initial: P) => Handle<P>, props: P): HTMLSpanElement {
  const host = document.createElement('span');

  host.style.display = 'contents';

  function readProps(): P {
    const copy = { ...props };

    touchDeep(copy);

    return copy;
  }

  const handle = mount(host, untrack(readProps));

  createEffect(readProps, (next) => handle.update(next), { defer: true });
  onCleanup(() => handle.dispose());

  return host;
}

/**
 * OpenChamber SDK button control, with an optional accessible name that adds item context.
 *
 * @param props SDK button props and the optional accessible name.
 *
 * @returns Rendered control.
 */
export function Button(props: ActionButtonProps): JSX.Element {
  // The kit ignores `ariaLabel`; the effect below names the button the kit made, by its label when none is given.
  const host = kit(mountButton, props);

  createEffect(
    () => props.ariaLabel ?? props.label,
    (ariaLabel) => host.querySelector('button')?.setAttribute('aria-label', ariaLabel),
  );

  return host;
}

/**
 * OpenChamber SDK badge control.
 *
 * @param props SDK badge props.
 *
 * @returns Rendered control.
 */
export function Badge(props: BadgeProps): JSX.Element {
  return kit(mountBadge, props);
}

/**
 * OpenChamber SDK banner control.
 *
 * @param props SDK banner props.
 *
 * @returns Rendered control.
 */
export function Banner(props: BannerProps): JSX.Element {
  return kit(mountBanner, props);
}

/**
 * OpenChamber SDK tabs control.
 *
 * @param props SDK tabs props.
 *
 * @returns Rendered control.
 */
export function Tabs(props: TabsProps): JSX.Element {
  return kit(mountTabs, props);
}

/**
 * OpenChamber SDK text field control, with the input attributes the kit does not expose.
 *
 * @param props SDK text field props and extra input attributes, applied once when it mounts.
 *
 * @returns Rendered control.
 */
export function TextField(props: FieldProps): JSX.Element {
  const host = kit(mountTextField, props);
  const input = host.querySelector('input, textarea');

  function applyInputAttributes(): void {
    if (props.autocomplete !== undefined) {
      input?.setAttribute('autocomplete', props.autocomplete);
    }

    if (props.inputMode !== undefined) {
      input?.setAttribute('inputmode', props.inputMode);
    }

    if (props.maxLength !== undefined) {
      input?.setAttribute('maxlength', String(props.maxLength));
    }

    if (props.spellcheck !== undefined) {
      input?.setAttribute('spellcheck', String(props.spellcheck));
    }
  }

  untrack(applyInputAttributes);

  return host;
}

/**
 * OpenChamber SDK search field control.
 *
 * @param props SDK search field props.
 *
 * @returns Rendered control.
 */
export function SearchField(props: SearchFieldProps): JSX.Element {
  return kit(mountSearchField, props);
}

/**
 * OpenChamber SDK select control.
 *
 * @param props SDK select props.
 *
 * @returns Rendered control.
 */
export function Select(props: SelectProps): JSX.Element {
  return kit(mountSelect, props);
}

/**
 * OpenChamber SDK toggle switch control.
 *
 * @param props SDK checkbox/switch props.
 *
 * @returns Rendered control.
 */
export function Toggle(props: CheckboxProps): JSX.Element {
  return kit(mountSwitch, props);
}

const ANTIGRAVITY_PATH = [
  'M89.6992 93.695C94.3659 97.195 101.366 94.8617 94.9492 88.445',
  'C75.6992 69.7783 79.7825 18.445 55.8659 18.445',
  'C31.9492 18.445 36.0325 69.7783 16.7825 88.445',
  'C9.78251 95.445 17.3658 97.195 22.0325 93.695',
  'C40.1159 81.445 38.9492 59.8617 55.8659 59.8617',
  'C72.7825 59.8617 71.6159 81.445 89.6992 93.695Z',
].join('');

/**
 * Antigravity mark SVG matching `assets/icon.svg`.
 *
 * @returns Inline SVG element.
 */
export function AntigravityMark(): JSX.Element {
  return (
    <svg aria-hidden="true" height="16" viewBox="0 0 24 24" width="16">
      <g transform="translate(-4.208 -4.0182) scale(0.2393)">
        <g transform="translate(12 10)">
          <path d={ANTIGRAVITY_PATH} fill="currentColor" />
        </g>
      </g>
    </svg>
  );
}

/**
 * Refresh icon SVG.
 *
 * @returns Inline SVG element.
 */
export function RefreshIcon(): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="14"
      stroke="currentColor"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="1.8"
      viewBox="0 0 24 24"
      width="14">
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />

      <path d="M21 3v6h-6" />
    </svg>
  );
}

/**
 * Chevron icon SVG for collapsible sections.
 *
 * @returns Inline SVG element.
 */
export function ChevronIcon(): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="12"
      stroke="currentColor"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="2"
      viewBox="0 0 24 24"
      width="12">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/**
 * External open icon SVG for launching the Panel from compact surfaces.
 *
 * @returns Inline SVG element.
 */
export function OpenPanelIcon(): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="13"
      stroke="currentColor"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="1.8"
      viewBox="0 0 24 24"
      width="13">
      <path d="M15 3h6v6" />

      <path d="M10 14 21 3" />

      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

/**
 * Square icon button with optional spinning state during refresh.
 *
 * @param props Button props.
 *
 * @returns Rendered button.
 */
export function IconButton(props: IconButtonProps): JSX.Element {
  return (
    <button
      aria-busy={props.turning ? 'true' : undefined}
      aria-label={props.label}
      class={props.turning ? 'icon-button turning' : 'icon-button'}
      disabled={props.disabled}
      onClick={() => props.onClick()}
      title={props.label}
      type="button">
      {props.children}
    </button>
  );
}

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

/**
 * Surface card grouping related controls or metadata.
 *
 * @param props Card props.
 *
 * @returns Rendered card.
 */
export function Card(props: CardProps): JSX.Element {
  return <div class={props.class ? `card ${props.class}` : 'card'}>{props.children}</div>;
}

/**
 * Horizontal progress meter with semantic tone.
 *
 * @param props Meter props.
 *
 * @returns Rendered meter.
 */
export function Meter(props: MeterProps): JSX.Element {
  const clamped = (): number => Math.min(100, Math.max(0, Number(props.value)));

  return (
    <Show when={props.value !== null}>
      <div
        aria-label={props.label}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={clamped()}
        class="meter"
        data-tone={props.tone ?? 'primary'}
        role="progressbar">
        <span style={{ width: `${clamped()}%` }} />
      </div>
    </Show>
  );
}

/**
 * Inline confirmation row used before destructive or session-changing actions.
 *
 * @param props Confirmation props.
 *
 * @returns Rendered confirmation row.
 */
export function ConfirmRow(props: ConfirmRowProps): JSX.Element {
  const { t } = useContext(Locale);

  let row: HTMLDivElement | undefined;

  onSettled(() => row?.querySelector('button')?.focus());

  return (
    <div
      class="confirm-row"
      ref={(element) => {
        row = element;
      }}
      role="alert">
      <span>{props.message}</span>

      <div class="row-start">
        <Button disabled={Boolean(props.busy)} label={t('common.cancel')} onClick={() => props.onCancel()} size="sm" variant="ghost" />

        <Button
          disabled={Boolean(props.busy)}
          label={props.confirmLabel}
          onClick={() => props.onConfirm()}
          size="sm"
          variant={props.confirmVariant ?? 'destructive'}
        />
      </div>
    </div>
  );
}

/**
 * Key/value metadata row.
 *
 * @param props Field row props.
 *
 * @returns Rendered metadata row.
 */
export function FieldRow(props: FieldRowProps): JSX.Element {
  return (
    <div class="field-row">
      <span class="field-label">{props.label}</span>

      <span class={props.mono ? 'field-value mono' : 'field-value'}><TextLinks text={props.value} /></span>
    </div>
  );
}

/**
 * Skeleton placeholder bars shown while loading initial data.
 *
 * @param props Line count.
 *
 * @returns Rendered skeleton bars.
 */
export function SkeletonLines(props: SkeletonLinesProps): JSX.Element {
  const widths = (): readonly string[] => Array.from({ length: props.count }, (_, index) => (index % 2 === 0 ? '85%' : '62%'));

  return (
    <div aria-busy="true" class="card">
      <For each={widths()}>{(width) => <div class="skeleton" style={{ width }} />}</For>
    </div>
  );
}

/**
 * Outcome line for an action's feedback: a polite status for success and an alert for failure, each with a text cue
 * (`Done:` or `Error:`) so the result does not rely on color.
 *
 * @param props Feedback to show.
 *
 * @returns Rendered outcome line, or nothing without feedback.
 */
export function Outcome(props: OutcomeProps): JSX.Element {
  const { t } = useContext(Locale);

  return (
    <Show when={props.feedback}>
      {(feedback) => (
        <p class={feedback().ok ? 'outcome success-text' : 'outcome error-text'} role={feedback().ok ? 'status' : 'alert'}>
          <strong>{feedback().ok ? t('common.done') : t('common.error')}</strong>

          <TextLinks text={messageText(feedback().text, t)} />
        </p>
      )}
    </Show>
  );
}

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
