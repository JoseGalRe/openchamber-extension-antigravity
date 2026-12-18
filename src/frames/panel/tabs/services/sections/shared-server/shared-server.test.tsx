import { expect, it, vi } from 'vite-plus/test';

import { flush, getByRole, mountView, queryAllByRole } from 'frames/testing/testing.ts';
import { makeFailingApi, ready } from 'tests/fixtures/tabs.ts';

import { SharedServerSection } from './shared-server.tsx';

it('keeps the CLI host visible when the CLI does not support the shared server', () => {
  const api = makeFailingApi();
  const onRefresh = vi.fn<() => Promise<void>>();
  const { dispose, root } = mountView(() => (
    <SharedServerSection
      api={api}
      onRefresh={onRefresh}
      services={ready({ machine: 'dev-host', server: 'unsupported', serverVersion: null, turns: null })}
    />
  ));

  expect(root.textContent).toContain('dev-host');
  expect(queryAllByRole(root, 'button', 'Shared server')).toHaveLength(0);

  dispose();
});

it('reports a failed start and refreshes the server state after confirmation', async () => {
  const api = makeFailingApi();
  const onRefresh = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const { dispose, root } = mountView(() => (
    <SharedServerSection
      api={api}
      onRefresh={onRefresh}
      services={ready({ machine: 'dev-host', server: 'inactive', serverVersion: null, turns: null })}
    />
  ));

  getByRole(root, 'button', 'Start server').click();

  await flush();

  expect(api.setServer).not.toHaveBeenCalled();
  getByRole(getByRole(root, 'alert'), 'button', 'Start server').click();

  await flush();

  expect(api.setServer).toHaveBeenCalledExactlyOnceWith('start');
  expect(getByRole(root, 'alert', 'Error: server failed')).toBeTruthy();
  expect(onRefresh).toHaveBeenCalledTimes(1);

  dispose();
});
