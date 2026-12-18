import { mountSelect } from '@openchamber/sdk/ui';

import { kit } from '../kit/kit.ts';

import type { SelectProps } from '@openchamber/sdk/ui';
import type { JSX } from '@solidjs/web';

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
