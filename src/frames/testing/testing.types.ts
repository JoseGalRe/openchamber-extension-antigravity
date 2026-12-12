import type { JSX } from '@solidjs/web';

/**
 * A promise a test settles by hand, to hold a service answer back and release it later.
 */
export type Deferred<T> = {
  /**
   * The promise the code under test awaits.
   */
  readonly promise: Promise<T>;
  /**
   * Settles `promise` with `value`.
   *
   * @param value The answer to release.
   *
   * @example
   * ```ts
   * slow.resolve({ body: '{}', status: 200 });
   * ```
   */
  readonly resolve: (value: T) => void;
};

/**
 * A view rendered into a container attached to `document.body`.
 */
export type MountedView = {
  /**
   * Unmounts the view, running its cleanups.
   *
   * @example
   * ```ts
   * view.dispose();
   * ```
   */
  readonly dispose: () => void;
  /**
   * The container the view renders into.
   */
  readonly root: HTMLDivElement;
};

/**
 * Renders a view for a test.
 *
 * @example
 * ```tsx
 * mountView(() => <Panel host={host} />);
 * ```
 *
 * @returns The view's elements.
 */
export type ViewFactory = () => JSX.Element;
