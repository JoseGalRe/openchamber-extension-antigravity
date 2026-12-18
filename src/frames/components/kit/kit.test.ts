import { createRoot, createSignal, flush } from 'solid-js';
import { expect, it, vi } from 'vite-plus/test';

import { kit } from './kit.ts';

import type { Handle } from '@openchamber/sdk/ui';

it('tracks nested SDK options and stops updating the control after disposal', () => {
  const [label, setLabel] = createSignal('Account');

  const dispose = vi.fn<() => void>();

  const props = {
    items: [{
      get label() {
        return label();
      },
    }],
  };

  const update = vi.fn<Handle<typeof props>['update']>();
  const mount = vi.fn<(root: Element, initial: typeof props) => Handle<typeof props>>(() => ({ dispose, update }));

  const stop = createRoot((cleanup) => {
    kit(mount, props);

    return cleanup;
  });

  flush();

  expect(mount).toHaveBeenCalledExactlyOnceWith(expect.any(HTMLElement), { items: [{ label: 'Account' }] });
  expect(update).not.toHaveBeenCalled();
  setLabel('Tools');

  flush();

  expect(update).toHaveBeenCalledExactlyOnceWith({ items: [{ label: 'Tools' }] });

  stop();
  setLabel('Services');

  flush();

  expect(dispose).toHaveBeenCalledTimes(1);
  expect(update).toHaveBeenCalledTimes(1);
});
