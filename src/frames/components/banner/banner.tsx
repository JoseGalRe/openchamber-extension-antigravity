import { mountBanner } from '@openchamber/sdk/ui';

import { kit } from '../kit/kit.ts';

import type { BannerProps } from '@openchamber/sdk/ui';
import type { JSX } from '@solidjs/web';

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
