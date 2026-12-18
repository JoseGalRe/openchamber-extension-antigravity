import { createEffect, onCleanup, untrack } from 'solid-js';

import type { Handle } from '@openchamber/sdk/ui';

function touchDeep(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      touchDeep(item);
    }

    return;
  }

  if (value === null || typeof value !== 'object' || (Object.getPrototypeOf(value) !== Object.prototype)) {
    return;
  }

  for (const item of Object.values(value)) {
    touchDeep(item);
  }
}

/**
 * Mounts a kit control and binds its updates and disposal to the current Solid owner.
 *
 * @param mount SDK factory for the control.
 * @param props Reactive control properties.
 *
 * @returns The host element containing the control.
 */
export function kit<P extends object>(mount: (root: Element, initial: P) => Handle<P>, props: P): HTMLSpanElement {
  const host = document.createElement('span');

  host.style.display = 'contents';

  function readProps(): P {
    const copy = { ...props };

    touchDeep(copy);

    return copy;
  }

  const handle = mount(host, untrack(readProps));

  createEffect(readProps, (next) => handle.update(next), { defer: true });
  onCleanup(() => handle.dispose());

  return host;
}
