import { mountTextField } from '@openchamber/sdk/ui';
import { untrack } from 'solid-js';

import { kit } from '../kit/kit.ts';

import type { FieldProps } from './text-field.types.ts';
import type { JSX } from '@solidjs/web';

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
