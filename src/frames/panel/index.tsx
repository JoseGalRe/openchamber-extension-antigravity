import { connectHost } from '@openchamber/sdk';
import { applyHostReady } from '@openchamber/sdk/ui';
import { render } from '@solidjs/web';
import { createSignal } from 'solid-js';

import { Panel } from './panel.tsx';

const root = document.querySelector('#root');

if (root === null) {
  throw new Error('[antigravity]: The Panel page has no #root.');
}

const host = connectHost();
const [storage, setStorage] = createSignal<typeof host.storage>();

host.onReady((ready) => {
  applyHostReady(ready, document.documentElement);
  setStorage(ready.features?.deviceStorage ? host.storage : undefined);
});

render(() => <Panel host={host} storage={storage()} />, root);
