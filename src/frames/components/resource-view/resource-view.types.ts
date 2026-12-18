import type { FrameMessage } from 'frames/locale/locale.types.ts';
import type { JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';

/**
 * Load state of a resource read from the local service.
 */
export type ResourceStatus = 'error' | 'loading' | 'ready';

/**
 * One resource read from the local service, with its own load state and error.
 */
export type ResourceState<T> = {
  /**
   * Message of the last failed read, when `status` is `error`.
   */
  readonly error?: FrameMessage;
  /**
   * Whether the resource is loading, loaded, or failed to load.
   */
  readonly status: ResourceStatus;
  /**
   * Last value read, kept after a later read fails.
   */
  readonly value?: T;
};

/**
 * Props for the view that shows a resource's skeleton, error banner, or content.
 */
export type ResourceViewProps<T extends object> = {
  /**
   * Renders the loaded value.
   *
   * @param value Accessor of the loaded value.
   *
   * @example
   * ```tsx
   * {(servers) => <ServerList servers={servers()} />}
   * ```
   *
   * @returns The resource's content.
   */
  readonly children: (value: Accessor<NonNullable<T>>) => JSX.Element;
  /**
   * Title of the error banner.
   */
  readonly errorTitle: string;
  /**
   * Number of skeleton lines while the first read is in flight.
   */
  readonly lines: number;
  /**
   * The resource to show.
   */
  readonly resource: ResourceState<T>;
};
