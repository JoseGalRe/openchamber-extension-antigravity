import { mountSearchField } from '@openchamber/sdk/ui';

import { kit } from '../kit/kit.ts';

import type { SearchFieldProps } from '@openchamber/sdk/ui';
import type { JSX } from '@solidjs/web';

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
