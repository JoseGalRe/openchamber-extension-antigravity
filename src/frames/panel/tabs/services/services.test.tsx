import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { flush, getByRole, mountView } from 'frames/testing/testing.ts';
import { done, makeFailingApi, noFeedback, ready } from 'tests/fixtures/tabs.ts';

import { ServicesTab } from './services.tsx';

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('ServicesTab', () => {
  it('stops the shared server only after confirmation and refreshes it independently of Remote Control', async () => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const onRefreshRemoteControl = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    vi.mocked(api.setServer).mockReturnValueOnce(done('Server stopped.'));

    const { dispose, root } = mountView(() => (
      <ServicesTab
        api={api}
        onOpenUrl={noFeedback}
        onRefresh={onRefresh}
        onRefreshRemoteControl={onRefreshRemoteControl}
        remoteControl={ready({ active: false, instanceName: '', logHint: '', rawStatus: 'inactive' })}
        services={ready({ machine: 'dev-host', server: 'active', serverVersion: '1.6.0', turns: 2 })}
      />
    ));

    getByRole(root, 'button', 'Stop server').click();

    await flush();

    expect(api.setServer).not.toHaveBeenCalled();

    getByRole(getByRole(root, 'alert'), 'button', 'Stop server').click();

    await flush();

    expect(api.setServer).toHaveBeenCalledExactlyOnceWith('stop');
    expect(getByRole(root, 'status', 'Done: Server stopped.')).toBeTruthy();
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(onRefreshRemoteControl).not.toHaveBeenCalled();

    dispose();
  });
});
