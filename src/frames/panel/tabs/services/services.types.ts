import type { RemoteControlSectionProps } from './sections/remote-control/remote-control.types.ts';
import type { SharedServerSectionProps } from './sections/shared-server/shared-server.types.ts';

/**
 * Services tab resources with a separate refresh callback for each section.
 */
export type ServicesTabProps = Omit<RemoteControlSectionProps, 'onRefresh'> & SharedServerSectionProps & {
  /**
   * Reads the Remote Control status again after a daemon action.
   *
   * @example
   * ```ts
   * await onRefreshRemoteControl();
   * ```
   *
   * @returns A promise that settles after the status read.
   */
  readonly onRefreshRemoteControl: RemoteControlSectionProps['onRefresh'];
};
