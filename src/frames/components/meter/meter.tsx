import { Show } from 'solid-js';

import type { MeterProps } from './meter.types.ts';
import type { JSX } from '@solidjs/web';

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
