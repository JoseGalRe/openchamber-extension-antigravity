import { mountTabs } from '@openchamber/sdk/ui';

import { kit } from '../kit/kit.ts';

import type { TabsProps } from '@openchamber/sdk/ui';
import type { JSX } from '@solidjs/web';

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
