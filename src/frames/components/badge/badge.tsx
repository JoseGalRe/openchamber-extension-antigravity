import { mountBadge } from '@openchamber/sdk/ui';

import { kit } from '../kit/kit.ts';

import type { BadgeProps } from '@openchamber/sdk/ui';
import type { JSX } from '@solidjs/web';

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
