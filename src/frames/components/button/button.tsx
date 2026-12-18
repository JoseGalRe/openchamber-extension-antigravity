import { mountButton } from '@openchamber/sdk/ui';
import { createEffect } from 'solid-js';

import { kit } from '../kit/kit.ts';

import type { ActionButtonProps } from './button.types.ts';
import type { JSX } from '@solidjs/web';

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
