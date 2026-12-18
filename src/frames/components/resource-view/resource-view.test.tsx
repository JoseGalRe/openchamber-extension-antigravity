import { createSignal, flush } from 'solid-js';
import { expect, it } from 'vite-plus/test';

import { mountView } from 'frames/testing/testing.ts';

import { ResourceView } from './resource-view.tsx';

import type { ResourceState } from './resource-view.types.ts';

it('shows loading, error or content and keeps the last value after a refresh error', () => {
  const [resource, setResource] = createSignal<ResourceState<{ readonly name: string }>>({ status: 'loading' });

  const { dispose, root } = mountView(() => (
    <ResourceView errorTitle="Thing unavailable" lines={2} resource={resource()}>
      {(value) => <p>{value().name}</p>}
    </ResourceView>
  ));

  expect(root.firstElementChild?.getAttribute('aria-busy')).toBe('true');
  expect(root.firstElementChild?.childElementCount).toBe(2);
  setResource({ error: 'Down', status: 'error' });

  flush();

  expect(root.textContent).toContain('Thing unavailable');
  expect(root.textContent).toContain('Down');
  expect(root.firstElementChild?.hasAttribute('aria-busy')).toBe(false);

  setResource({ status: 'ready', value: { name: 'First' } });

  flush();

  expect(root.textContent).toBe('First');

  setResource({ error: 'Down again', status: 'error', value: { name: 'First' } });

  flush();

  expect(root.textContent).toContain('Down again');
  expect(root.textContent).toContain('First');

  dispose();
});
