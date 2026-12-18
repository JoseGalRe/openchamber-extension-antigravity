import { createSignal } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  deferred,
  flush,
  getByLabelText,
  getByRole,
  mountView,
  queryAllByRole,
  typeInto,
} from 'frames/testing/testing.ts';
import { done, makeFailingApi, noFeedback, ready } from 'tests/fixtures/tabs.ts';

import { RemoteControlSection } from './remote-control.tsx';

import type { CommandActionResult, RemoteControlStatus } from 'agy/commands/commands.types.ts';
import type { AntigravityApi, ServiceResult } from 'frames/client/client.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
import type { ResourceState } from 'frames/components/resource-view/resource-view.types.ts';

const INACTIVE_DAEMON: ResourceState<RemoteControlStatus> = ready({
  active: false,
  instanceName: '',
  logHint: '',
  rawStatus: 'inactive',
});

const ACTIVE_DAEMON: RemoteControlStatus = {
  active: true,
  instanceName: 'agamotto-deep-aurora',
  instanceUrl: 'https://antigravity.google.com',
  logHint: 'journalctl --user -u antigravity-cli-daemon.service',
  rawStatus: 'active',
};

/**
 * Opens the Remote Control section over a daemon status signal.
 *
 * @param api Service API the tab calls.
 * @param initial First Remote Control resource.
 * @param onOpenUrl What opening a link answers.
 *
 * @returns The mounted view, the Remote Control refresh mock, and the resource setter.
 */
function mountDaemon(
  api: AntigravityApi,
  initial: ResourceState<RemoteControlStatus>,
  onOpenUrl: (url: string) => Promise<ActionFeedback | null> = noFeedback,
) {
  const [remoteControl, setRemoteControl] = createSignal(initial);
  const onRefreshRemoteControl = vi.fn<() => Promise<void>>(() => Promise.resolve());

  const view = mountView(() => (
    <RemoteControlSection
      api={api}
      onOpenUrl={onOpenUrl}
      onRefresh={onRefreshRemoteControl}
      remoteControl={remoteControl()}
    />
  ));

  getByRole(view.root, 'button', 'Remote Control').click();

  return { ...view, onRefreshRemoteControl, setRemoteControl };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('RemoteControlSection', () => {
  it('shows the instance without the log hint, opens it, and stops the daemon only after confirming', async () => {
    const api = makeFailingApi();

    const onOpenUrl = vi
      .fn<(url: string) => Promise<ActionFeedback | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ok: false, text: 'OpenChamber could not open the link.' });

    vi.mocked(api.setRemoteControl).mockReturnValueOnce(done('Remote Control daemon stopped.'));

    const { dispose, onRefreshRemoteControl, root } = mountDaemon(api, ready(ACTIVE_DAEMON), onOpenUrl);

    await flush();

    expect(getByRole(root, 'button', 'Remote Control').getAttribute('aria-expanded')).toBe('true');
    expect(root.textContent).toContain('Instanceagamotto-deep-aurora');
    expect(root.textContent).not.toContain('journalctl');

    getByRole(root, 'button', 'Open in Antigravity').click();

    await flush();

    expect(onOpenUrl).toHaveBeenCalledWith('https://antigravity.google.com');
    expect(queryAllByRole(root, 'alert')).toHaveLength(0);

    getByRole(root, 'button', 'Stop daemon').click();

    await flush();

    expect(getByRole(root, 'alert').textContent)
      .toContain('Stop the Remote Control daemon? This instance is unregistered until you start it again.');

    getByRole(getByRole(root, 'alert'), 'button', 'Cancel').click();

    await flush();

    expect(queryAllByRole(root, 'alert')).toHaveLength(0);
    expect(api.setRemoteControl).not.toHaveBeenCalled();

    getByRole(root, 'button', 'Stop daemon').click();

    await flush();

    getByRole(getByRole(root, 'alert'), 'button', 'Stop daemon').click();

    await flush();

    expect(api.setRemoteControl).toHaveBeenCalledWith({ action: 'stop' });
    expect(getByRole(root, 'status', 'Done: Remote Control daemon stopped.')).toBeTruthy();
    expect(queryAllByRole(root, 'alert')).toHaveLength(0);
    expect(onRefreshRemoteControl).toHaveBeenCalledTimes(1);

    getByRole(root, 'button', 'Open in Antigravity').click();

    await flush();

    expect(getByRole(root, 'alert', 'Error: OpenChamber could not open the link.')).toBeTruthy();

    dispose();
  });

  it('starts an inactive daemon, reports failures, hides a link that is not https, and shows its own error', async () => {
    const api = makeFailingApi();

    const { dispose, onRefreshRemoteControl, root, setRemoteControl } = mountDaemon(
      api,
      ready({
        ...ACTIVE_DAEMON,
        active: false,
        instanceName: '',
        instanceUrl: 'ftp://antigravity.google.com/',
        rawStatus: 'inactive',
      }),
    );

    await flush();

    expect(root.textContent).not.toContain(ACTIVE_DAEMON.instanceName);
    expect(getByLabelText(root, 'Instance name (optional)').value).toBe('');
    expect(queryAllByRole(root, 'button', 'Open in Antigravity')).toHaveLength(0);

    getByRole(root, 'button', 'Start daemon').click();

    await flush();

    expect(api.setRemoteControl).toHaveBeenCalledWith({ action: 'start' });
    expect(getByRole(root, 'alert', 'Error: rc set failed')).toBeTruthy();
    expect(onRefreshRemoteControl).not.toHaveBeenCalled();

    vi.mocked(api.setRemoteControl).mockResolvedValueOnce({
      ok: true,
      value: { message: 'agy could not reach the user bus.', ok: false },
    });

    await typeInto(getByLabelText(root, 'Instance name (optional)'), '  My laptop  ');
    getByRole(root, 'switch', 'Stop at OS logout instead of starting at boot').click();

    await flush();

    getByRole(root, 'button', 'Start daemon').click();

    await flush();

    expect(api.setRemoteControl).toHaveBeenLastCalledWith({ action: 'start', name: 'My laptop', session: true });
    expect(getByRole(root, 'alert', 'Error: agy could not reach the user bus.')).toBeTruthy();
    expect(onRefreshRemoteControl).toHaveBeenCalledTimes(1);

    setRemoteControl({ error: 'rc down', status: 'error' });

    await flush();

    expect(root.textContent).toContain('Remote Control unavailable');
    expect(root.textContent).toContain('rc down');

    expect(getByRole(root, 'button', 'Remote Control')).toBeTruthy();

    dispose();
  });

  it('writes nothing once unmounted while a daemon action is running', async () => {
    const api = makeFailingApi();
    const running = deferred<ServiceResult<CommandActionResult>>();

    vi.mocked(api.setRemoteControl).mockReturnValueOnce(running.promise);

    const { dispose, onRefreshRemoteControl, root } = mountDaemon(api, INACTIVE_DAEMON);

    await flush();

    getByRole(root, 'button', 'Start daemon').click();

    await flush();

    expect(getByRole(root, 'button', 'Start daemon').hasAttribute('disabled')).toBe(true);

    dispose();

    running.resolve({ ok: true, value: { message: 'Remote Control daemon started.', ok: true } });

    await flush();

    expect(root.textContent).toBe('');
    expect(onRefreshRemoteControl).not.toHaveBeenCalled();
  });
});
