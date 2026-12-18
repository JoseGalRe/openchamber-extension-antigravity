import { mountSwitch } from '@openchamber/sdk/ui';

import { kit } from '../kit/kit.ts';

import type { CheckboxProps } from '@openchamber/sdk/ui';
import type { JSX } from '@solidjs/web';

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
