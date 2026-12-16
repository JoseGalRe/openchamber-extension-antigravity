import type { FrameServiceHost } from '../service-client/service-client.types.ts';
import type { HostClient } from '@openchamber/sdk';

/**
 * The part of OpenChamber's frame host the Work Status section uses: the local service, opening the Panel, and asking
 * for the frame height its content needs.
 */
export type StatusHost = FrameServiceHost & Pick<HostClient, 'onLocale' | 'openSurface' | 'setHeight'>;

/**
 * Tone of the Work Status sign-in dot.
 */
export type StatusTone = 'success' | 'warning';

/**
 * Props for the Work Status component.
 */
export type StatusSectionProps = {
  /**
   * OpenChamber frame host.
   */
  readonly host: StatusHost;
};
