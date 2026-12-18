import { TextLinks } from '../text-links/text-links.tsx';

import type { FieldRowProps } from './field-row.types.ts';
import type { JSX } from '@solidjs/web';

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
