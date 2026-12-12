import type { HostClient } from '@openchamber/sdk';

/**
 * The part of OpenChamber's frame host the Work Status section uses: the local service and opening the Panel.
 */
export type StatusHost = Pick<HostClient, 'openSurface' | 'serviceRequest'>;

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
