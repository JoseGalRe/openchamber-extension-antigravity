import { createSignal } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  chooseOption,
  deferred,
  flush,
  getByLabelText,
  getByRole,
  mountView,
  queryAllByRole,
  typeInto,
} from '../../testing/testing.ts';

import { AccountTab } from './account-tab.tsx';
import { DiagnosticsTab } from './diagnostics-tab.tsx';
import { MaintenanceTab } from './maintenance-tab.tsx';
import { RemoteControlSection } from './remote-control-section.tsx';
import { ToolsTab } from './tools-tab.tsx';

import type { AgyLoginState } from '../../../agy/cli/cli.types.ts';
import type {
  AccountSnapshot,
  CommandActionResult,
  ConversationsPreview,
  RemoteControlStatus,
} from '../../../agy/commands/commands.types.ts';
import type { AntigravityApi, ServiceResult } from '../../service-client/service-client.types.ts';
import type { ActionFeedback, ResourceState } from '../../ui/ui.types.ts';

function fail(message: string): Promise<ServiceResult<never>> {
  return Promise.resolve({ failure: 'refused', message, ok: false });
}

function makeFailingApi(): AntigravityApi {
  return {
    addMcpServer: vi.fn<AntigravityApi['addMcpServer']>(() => fail('add failed')),
    cancelLogin: vi.fn<AntigravityApi['cancelLogin']>(() => Promise.resolve({ ok: true, value: { ok: true } })),
    cleanConversations: vi.fn<AntigravityApi['cleanConversations']>(() => fail('clean failed')),
    compactConversations: vi.fn<AntigravityApi['compactConversations']>(() => fail('compact failed')),
    deleteBackups: vi.fn<AntigravityApi['deleteBackups']>(() => fail('delete backups failed')),
    dispose: vi.fn<AntigravityApi['dispose']>(),
    getAccount: vi.fn<AntigravityApi['getAccount']>(() => fail('account failed')),
    getDiagnostics: vi.fn<AntigravityApi['getDiagnostics']>(() => fail('diag failed')),
    getRemoteControl: vi.fn<AntigravityApi['getRemoteControl']>(() => fail('rc failed')),
    getServices: vi.fn<AntigravityApi['getServices']>(() => fail('services failed')),
    getUpdate: vi.fn<AntigravityApi['getUpdate']>(() => fail('check failed')),
    importPlugins: vi.fn<AntigravityApi['importPlugins']>(() => fail('import failed')),
    installPlugin: vi.fn<AntigravityApi['installPlugin']>(() => fail('install failed')),
    listBackups: vi.fn<AntigravityApi['listBackups']>(() => fail('backups failed')),
    listConversations: vi.fn<AntigravityApi['listConversations']>(() => fail('list failed')),
    listMcpServers: vi.fn<AntigravityApi['listMcpServers']>(() => fail('mcp failed')),
    listModels: vi.fn<AntigravityApi['listModels']>(() => fail('models failed')),
    listPlugins: vi.fn<AntigravityApi['listPlugins']>(() => fail('plugins failed')),
    logout: vi.fn<AntigravityApi['logout']>(() => fail('logout failed')),
    previewClean: vi.fn<AntigravityApi['previewClean']>(() => fail('preview clean failed')),
    previewCompact: vi.fn<AntigravityApi['previewCompact']>(() => fail('preview compact failed')),
    removeMcpServer: vi.fn<AntigravityApi['removeMcpServer']>(() => fail('remove failed')),
    runUpdate: vi.fn<AntigravityApi['runUpdate']>(() => fail('update failed')),
    setRemoteControl: vi.fn<AntigravityApi['setRemoteControl']>(() => fail('rc set failed')),
    setServer: vi.fn<AntigravityApi['setServer']>(() => fail('server failed')),
    startLogin: vi.fn<AntigravityApi['startLogin']>(() => fail('start failed')),
    submitLoginCode: vi.fn<AntigravityApi['submitLoginCode']>(() => fail('submit failed')),
    toggleMcpServer: vi.fn<AntigravityApi['toggleMcpServer']>(() => fail('toggle failed')),
    togglePlugin: vi.fn<AntigravityApi['togglePlugin']>(() => fail('toggle plugin failed')),
    undoCompact: vi.fn<AntigravityApi['undoCompact']>(() => fail('undo failed')),
    uninstallPlugin: vi.fn<AntigravityApi['uninstallPlugin']>(() => fail('uninstall failed')),
    validatePlugin: vi.fn<AntigravityApi['validatePlugin']>(() => fail('Enter an absolute local plugin path.')),
  };
}

function snapshot(login: AgyLoginState | null, overrides: Partial<AccountSnapshot> = {}): AccountSnapshot {
  return {
    auth: { signedIn: false, summary: 'Not signed in' },
    binaryPath: '/bin/agy',
    credits: null,
    installed: true,
    login,
    usage: { groups: [], ok: true },
    ...overrides,
  };
}

function ready<T>(value: T): ResourceState<T> {
  return { status: 'ready', value };
}

const EMPTY_BACKUPS: ResourceState<ConversationsPreview> = {
  status: 'ready',
  value: { count: 0, items: [], totalSize: '0 B' },
};

function done(message: string): Promise<ServiceResult<CommandActionResult>> {
  return Promise.resolve({ ok: true, value: { message, ok: true } });
}

/**
 * Renders the Maintenance tab over no saved conversations.
 *
 * @param api Service API the tab calls.
 * @param backups Pre-compact backups resource.
 *
 * @returns The mounted view and the `onRefresh` mock.
 */
function mountMaintenance(api: AntigravityApi, backups: ResourceState<ConversationsPreview> = EMPTY_BACKUPS) {
  const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

  const view = mountView(() => (
    <MaintenanceTab
      api={api}
      backups={backups}
      conversations={ready({ items: [], totalCount: 0, totalSize: '0 B' })}
      onChangeSort={vi.fn<() => void>()}
      onRefresh={onRefresh}
      sort="size"
    />
  ));

  return { ...view, onRefresh };
}

const INACTIVE_DAEMON: ResourceState<RemoteControlStatus> = ready({
  active: false,
  instanceName: '',
  logHint: '',
  rawStatus: 'inactive',
});

function refreshNothing(): Promise<void> {
  return Promise.resolve();
}

function noFeedback(): Promise<ActionFeedback | null> {
  return Promise.resolve(null);
}

function copied(): Promise<ActionFeedback> {
  return Promise.resolve({ ok: true, text: 'Sign-in URL copied.' });
}

/**
 * Renders the Account tab over a snapshot signal; `onRefresh` replaces the snapshot with `next()` unless `next`
 * answers `undefined`, which plays a failed refresh.
 *
 * @param api Service API the tab calls.
 * @param initial First account snapshot.
 * @param next Snapshot each refresh reads, or `undefined` for a failed refresh.
 *
 * @returns The mounted view, the `onRefresh` mock, and the snapshot setter.
 */
function mountAccount(api: AntigravityApi, initial: AccountSnapshot, next: () => AccountSnapshot | undefined) {
  const [account, setAccount] = createSignal<ResourceState<AccountSnapshot>>(ready(initial));
  const onRefreshRemoteControl = vi.fn<() => Promise<void>>(refreshNothing);

  const onRefresh = vi.fn<() => Promise<void>>(() => {
    const value = next();

    if (value) {
      setAccount(ready(value));
    }

    return Promise.resolve();
  });

  const view = mountView(() => (
    <AccountTab
      account={account()}
      api={api}
      onCopy={copied}
      onOpenUrl={noFeedback}
      onRefresh={onRefresh}
      onRefreshRemoteControl={onRefreshRemoteControl}
    />
  ));

  return { ...view, onRefresh, onRefreshRemoteControl, setAccount };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('AccountTab', () => {
  it('shows the loading skeleton and the service error banner', async () => {
    const [account, setAccount] = createSignal<ResourceState<AccountSnapshot>>({ status: 'loading' });

    const view = mountView(() => (
      <AccountTab
        account={account()}
        api={makeFailingApi()}
        onCopy={copied}
        onOpenUrl={noFeedback}
        onRefresh={refreshNothing}
        onRefreshRemoteControl={refreshNothing}
      />
    ));

    expect(view.root.querySelector('[aria-busy="true"]')).not.toBeNull();

    setAccount({ error: 'Service down', status: 'error' });
    await flush();

    expect(view.root.textContent).toContain('Service unavailable');
    expect(view.root.textContent).toContain('Service down');

    view.dispose();
  });

  it('explains who reads credentials and how updates are checked even when the account read fails', () => {
    const view = mountView(() => (
      <AccountTab
        account={{ error: 'Service down', status: 'error' }}
        api={makeFailingApi()}
        onCopy={copied}
        onOpenUrl={noFeedback}
        onRefresh={refreshNothing}
        onRefreshRemoteControl={refreshNothing}
      />
    ));

    const footnote = 'Only agy connects to Google and reads your credentials. '
      + 'The extension checks the public CLI changelog on GitHub for updates.';

    expect(view.root.textContent.replaceAll(/\s+/gu, ' ').trimEnd().endsWith(footnote)).toBe(true);

    view.dispose();
  });

  it('reports every failed sign-in step as an alert', async () => {
    const api = makeFailingApi();
    const login: AgyLoginState = { state: 'awaiting-code', url: 'https://accounts.google.com/auth' };
    const view = mountAccount(api, snapshot(login), () => undefined);

    expect(view.root.textContent).toContain('No quota windows reported.');

    getByRole(view.root, 'button', 'Sign in with Google').click();
    await flush();

    expect(getByRole(view.root, 'alert', 'Error: start failed')).toBeTruthy();

    vi.mocked(api.startLogin).mockResolvedValueOnce({ ok: true, value: { message: 'OAuth down', state: 'failed' } });
    getByRole(view.root, 'button', 'Sign in with Google').click();
    await flush();

    expect(getByRole(view.root, 'alert', 'Error: OAuth down')).toBeTruthy();

    vi.mocked(api.startLogin).mockResolvedValueOnce({
      ok: true,
      value: { state: 'awaiting-code', url: 'https://accounts.google.com/auth' },
    });

    getByRole(view.root, 'button', 'Sign in with Google').click();
    await flush();

    await typeInto(getByLabelText(view.root, 'Authorization code'), 'abc\tdef');
    getByRole(view.root, 'button', 'Complete sign-in').click();
    await flush();

    expect(api.submitLoginCode).not.toHaveBeenCalled();
    expect(view.root.textContent).toContain('without tabs or control characters');

    await typeInto(getByLabelText(view.root, 'Authorization code'), 'code-1');
    getByRole(view.root, 'button', 'Complete sign-in').click();
    await flush();

    expect(getByRole(view.root, 'alert', 'Error: submit failed')).toBeTruthy();
    expect(getByLabelText(view.root, 'Authorization code').value).toBe('');

    vi.mocked(api.submitLoginCode).mockResolvedValueOnce({
      ok: true,
      value: { state: 'completing', url: 'https://accounts.google.com/auth' },
    });

    await typeInto(getByLabelText(view.root, 'Authorization code'), 'code-3');
    getByRole(view.root, 'button', 'Complete sign-in').click();
    await flush();

    expect(getByRole(view.root, 'status', 'Completing sign-in in agy…')).toBeTruthy();
    expect(queryAllByRole(view.root, 'textbox', 'Authorization code')).toHaveLength(0);

    // Cancel stays available while `agy` completes the sign-in.
    vi.mocked(api.cancelLogin).mockResolvedValueOnce({ failure: 'refused', message: 'cancel failed', ok: false });
    getByRole(view.root, 'button', 'Cancel sign-in').click();
    await flush();

    expect(getByRole(view.root, 'alert', 'Error: cancel failed')).toBeTruthy();
    expect(view.onRefresh).toHaveBeenCalledTimes(1);

    // A failed state ends the sign-in: its form goes away.
    vi.mocked(api.startLogin).mockResolvedValueOnce({
      ok: true,
      value: { state: 'awaiting-code', url: 'https://accounts.google.com/auth' },
    });

    getByRole(view.root, 'button', 'Sign in with Google').click();
    await flush();

    vi.mocked(api.submitLoginCode).mockResolvedValueOnce({ ok: true, value: { message: 'Invalid code', state: 'failed' } });
    await typeInto(getByLabelText(view.root, 'Authorization code'), 'code-2');
    getByRole(view.root, 'button', 'Complete sign-in').click();
    await flush();

    expect(getByRole(view.root, 'alert', 'Error: Invalid code')).toBeTruthy();
    expect(queryAllByRole(view.root, 'textbox', 'Authorization code')).toHaveLength(0);
    view.dispose();
  });

  it('signs out only after confirming and reports a failed sign-out', async () => {
    const view = mountAccount(
      makeFailingApi(),
      snapshot(null, { auth: { signedIn: true, summary: 'Signed in' }, credits: { remainingCredits: 0 } }),
      () => undefined,
    );

    expect(view.root.textContent).toContain('G1 Credits remaining');
    expect(queryAllByRole(view.root, 'button', 'Manage G1 credits')).toHaveLength(0);

    getByRole(view.root, 'button', 'Sign out').click();
    await flush();

    getByRole(getByRole(view.root, 'alert'), 'button', 'Sign out').click();
    await flush();

    expect(getByRole(view.root, 'alert', 'Error: logout failed')).toBeTruthy();
    view.dispose();
  });

  it('polls the account while agy has not printed the sign-in URL, until it does', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const api = makeFailingApi();

    const answers: (AccountSnapshot | undefined)[] = [
      snapshot({ state: 'starting' }),
      undefined,
      snapshot({ state: 'awaiting-code', url: 'https://accounts.google.com/auth' }),
    ];

    vi.mocked(api.startLogin).mockResolvedValueOnce({ ok: true, value: { state: 'starting' } });

    const view = mountAccount(api, snapshot(null), () => answers.shift());

    getByRole(view.root, 'button', 'Sign in with Google').click();
    await vi.advanceTimersByTimeAsync(10);
    expect(getByRole(view.root, 'status', 'Waiting for agy to print the sign-in URL…')).toBeTruthy();
    expect(view.onRefresh).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2000);
    expect(view.onRefresh).toHaveBeenCalledTimes(1);
    expect(queryAllByRole(view.root, 'textbox', 'Authorization code')).toHaveLength(0);

    // A refresh that failed leaves the snapshot as it was: keep polling.
    await vi.advanceTimersByTimeAsync(2000);
    expect(view.onRefresh).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(2000);
    expect(view.onRefresh).toHaveBeenCalledTimes(3);
    expect(getByLabelText(view.root, 'Authorization code')).toBeTruthy();
    expect(view.root.textContent).toContain('https://accounts.google.com/auth');

    await vi.advanceTimersByTimeAsync(10_000);
    expect(view.onRefresh).toHaveBeenCalledTimes(3);
    view.dispose();
  });

  it('ends polling on a failed or vanished sign-in, on timeout, and on cancel', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const api = makeFailingApi();

    vi.mocked(api.startLogin).mockResolvedValue({ ok: true, value: { state: 'starting' } });

    let next: AccountSnapshot | undefined = snapshot({ message: 'OAuth refused', state: 'failed' });
    const view = mountAccount(api, snapshot(null), () => next);

    getByRole(view.root, 'button', 'Sign in with Google').click();
    await vi.advanceTimersByTimeAsync(2010);
    expect(getByRole(view.root, 'alert', 'Error: OAuth refused')).toBeTruthy();

    next = snapshot(null);
    getByRole(view.root, 'button', 'Sign in with Google').click();
    await vi.advanceTimersByTimeAsync(2010);
    expect(getByRole(view.root, 'alert', 'Error: Sign-in stopped before agy finished it.')).toBeTruthy();

    // Every poll still says `starting`: give up after 160 polls (past agy login's 5 minutes).
    view.onRefresh.mockClear();
    next = snapshot({ state: 'starting' });
    getByRole(view.root, 'button', 'Sign in with Google').click();
    await vi.advanceTimersByTimeAsync(2000 * 161);
    expect(view.onRefresh).toHaveBeenCalledTimes(160);
    expect(getByRole(view.root, 'alert', 'Error: agy did not finish the sign-in in time. Try again.')).toBeTruthy();

    // Cancelled while waiting: no poll after the cancel's own refresh.
    view.onRefresh.mockClear();
    next = snapshot(null);
    getByRole(view.root, 'button', 'Sign in with Google').click();
    await vi.advanceTimersByTimeAsync(10);
    getByRole(view.root, 'button', 'Cancel sign-in').click();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(api.cancelLogin).toHaveBeenCalledTimes(1);
    expect(view.onRefresh).toHaveBeenCalledTimes(1);
    expect(queryAllByRole(view.root, 'status', 'Waiting for agy to print the sign-in URL…')).toHaveLength(0);
    view.dispose();
  });

  it('keeps a completing sign-in it gave up on hidden in later snapshots, until a different login appears', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const completing: AgyLoginState = { state: 'completing', url: 'https://accounts.google.com/auth' };
    let next: AccountSnapshot = snapshot(completing);
    const view = mountAccount(makeFailingApi(), snapshot(completing), () => next);

    expect(getByRole(view.root, 'status', 'Completing sign-in in agy…')).toBeTruthy();

    // Each refresh brings a new snapshot object with the same login.
    function freshSnapshot(): AccountSnapshot {
      next = snapshot(completing);

      return next;
    }

    view.onRefresh.mockImplementation(() => {
      view.setAccount(ready(freshSnapshot()));

      return Promise.resolve();
    });

    await vi.advanceTimersByTimeAsync(2000 * 161);
    expect(view.onRefresh).toHaveBeenCalledTimes(160);
    expect(getByRole(view.root, 'alert', 'Error: agy did not finish the sign-in in time. Try again.')).toBeTruthy();

    view.setAccount(ready(snapshot(completing)));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(view.onRefresh).toHaveBeenCalledTimes(160);
    expect(queryAllByRole(view.root, 'status', 'Completing sign-in in agy…')).toHaveLength(0);

    view.setAccount(ready(snapshot({ state: 'awaiting-code', url: 'https://accounts.google.com/other' })));
    await vi.advanceTimersByTimeAsync(10);
    expect(getByLabelText(view.root, 'Authorization code')).toBeTruthy();
    view.dispose();
  });

  it('lets the user cancel while the code is still being sent, and ignores the late answer', async () => {
    const api = makeFailingApi();
    const late = deferred<ServiceResult<AgyLoginState>>();

    vi.mocked(api.startLogin).mockResolvedValueOnce({
      ok: true,
      value: { state: 'awaiting-code', url: 'https://accounts.google.com/auth' },
    });

    vi.mocked(api.submitLoginCode).mockReturnValueOnce(late.promise);

    const view = mountAccount(api, snapshot(null), () => snapshot(null));

    getByRole(view.root, 'button', 'Sign in with Google').click();
    await flush();

    await typeInto(getByLabelText(view.root, 'Authorization code'), 'code-1');
    getByRole(view.root, 'button', 'Complete sign-in').click();
    await flush();

    expect(getByRole(view.root, 'button', 'Completing…').hasAttribute('disabled')).toBe(true);
    expect(getByRole(view.root, 'button', 'Cancel sign-in').hasAttribute('disabled')).toBe(false);

    getByRole(view.root, 'button', 'Cancel sign-in').click();
    await flush();
    expect(api.cancelLogin).toHaveBeenCalledTimes(1);

    late.resolve({ ok: true, value: { message: 'Late failure', state: 'failed' } });
    await flush();

    expect(view.root.textContent).not.toContain('Late failure');
    expect(getByRole(view.root, 'button', 'Sign in with Google').hasAttribute('disabled')).toBe(false);
    view.dispose();
  });

  it('follows a completing sign-in until the account is signed in', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const api = makeFailingApi();

    const answers: (AccountSnapshot | undefined)[] = [
      snapshot({ state: 'completing', url: 'https://accounts.google.com/auth' }),
      snapshot(null, { auth: { account: 'dev@example.com', signedIn: true, summary: 'Signed in' } }),
    ];

    vi.mocked(api.submitLoginCode).mockResolvedValueOnce({
      ok: true,
      value: { state: 'completing', url: 'https://accounts.google.com/auth' },
    });

    const view = mountAccount(api, snapshot({ state: 'awaiting-code', url: 'https://accounts.google.com/auth' }), () =>
      answers.shift());

    // `typeInto` waits on a timer, which the fake clock advances.
    const typing = typeInto(getByLabelText(view.root, 'Authorization code'), 'code-1');

    await vi.advanceTimersByTimeAsync(10);
    await typing;

    getByRole(view.root, 'button', 'Complete sign-in').click();
    await vi.advanceTimersByTimeAsync(10);
    expect(getByRole(view.root, 'status', 'Completing sign-in in agy…')).toBeTruthy();

    await vi.advanceTimersByTimeAsync(2000);
    expect(getByRole(view.root, 'status', 'Completing sign-in in agy…')).toBeTruthy();
    expect(view.onRefreshRemoteControl).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2000);
    expect(view.onRefresh).toHaveBeenCalledTimes(2);
    expect(view.onRefreshRemoteControl).toHaveBeenCalledTimes(1);
    expect(getByRole(view.root, 'status', 'Done: Signed in to Antigravity.')).toBeTruthy();
    expect(view.root.textContent).toContain('dev@example.com');

    await vi.advanceTimersByTimeAsync(10_000);
    expect(view.onRefresh).toHaveBeenCalledTimes(2);

    view.dispose();
  });

  it('leaves a cancelled sign-in closed when its daemon refresh finishes after unmount', async () => {
    const pending = deferred<undefined>();
    const login: AgyLoginState = { state: 'awaiting-code', url: 'https://accounts.google.com/auth' };
    const view = mountAccount(makeFailingApi(), snapshot(login), () => snapshot(null));

    view.onRefreshRemoteControl.mockReturnValueOnce(pending.promise);
    getByRole(view.root, 'button', 'Cancel sign-in').click();
    await flush();

    expect(view.onRefreshRemoteControl).toHaveBeenCalledTimes(1);
    view.dispose();
    pending.resolve(undefined);
    await flush();

    expect(view.onRefresh).toHaveBeenCalledTimes(1);
  });

  it('resumes polling for a sign-in already starting and stops when unmounted mid-read', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const pending = deferred<undefined>();
    const account = ready(snapshot({ state: 'starting' }));
    const onRefresh = vi.fn<() => Promise<void>>(() => pending.promise);

    const view = mountView(() => (
      <AccountTab
        account={account}
        api={makeFailingApi()}
        onCopy={copied}
        onOpenUrl={noFeedback}
        onRefresh={onRefresh}
        onRefreshRemoteControl={refreshNothing}
      />
    ));

    expect(getByRole(view.root, 'status', 'Waiting for agy to print the sign-in URL…')).toBeTruthy();
    await vi.advanceTimersByTimeAsync(2000);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    view.dispose();
    pending.resolve(undefined);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

describe('AccountTab quota', () => {
  it('adds a Low cue beside the percent of every window at 90% or more', () => {
    const view = mountView(() => (
      <AccountTab
        account={ready(
          snapshot(null, {
            auth: { account: 'dev@example.com', signedIn: true, summary: 'Signed in' },
            usage: {
              groups: [
                {
                  buckets: [
                    { id: 'gemini-5h', remaining_fraction: 0.05, window: '5h' },
                    { id: 'gemini-weekly', remaining_fraction: 0.5, window: 'weekly' },
                  ],
                  name: 'Gemini Models',
                },
              ],
              ok: true,
            },
          }),
        )}
        api={makeFailingApi()}
        onCopy={copied}
        onOpenUrl={noFeedback}
        onRefresh={refreshNothing}
        onRefreshRemoteControl={refreshNothing}
      />
    ));

    // Each window's label is followed by its usage line.
    expect(view.root.textContent).toContain('Gemini (5h)Low · 95% used · Not started');
    expect(view.root.textContent).toContain('Gemini (weekly)50% used · Not started');
    view.dispose();
  });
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

describe('ServicesTab Remote Control', () => {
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

describe('MaintenanceTab', () => {
  it('reports failed actions, asks before cleaning, and pages long lists', async () => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const view = mountView(() => (
      <MaintenanceTab
        api={api}
        backups={EMPTY_BACKUPS}
        conversations={ready({
          items: [
            {
              id: '3c59dc04-8c1a-4a6e-9f2e-7d4b1a0c5e92',
              modified: '2026-12-08 16:57',
              size: '2 MB',
              status: 'idle',
              title: 'Thread',
            },
          ],
          totalCount: 1,
          totalSize: '2 MB',
        })}
        onChangeSort={vi.fn<() => void>()}
        onRefresh={onRefresh}
        sort="size"
      />
    ));

    getByRole(view.root, 'button', 'Compact Thread').click();
    await flush();
    expect(api.compactConversations).toHaveBeenCalledWith({ ids: ['3c59dc04-8c1a-4a6e-9f2e-7d4b1a0c5e92'] });
    expect(getByRole(view.root, 'alert', 'Error: compact failed')).toBeTruthy();

    getByRole(view.root, 'button', 'Delete Thread').click();
    await flush();
    getByRole(view.root, 'button', 'Cancel').click();
    await flush();
    expect(api.cleanConversations).not.toHaveBeenCalled();

    getByRole(view.root, 'button', 'Delete Thread').click();
    await flush();
    getByRole(view.root, 'button', 'Delete').click();
    await flush();
    expect(api.cleanConversations).toHaveBeenCalledWith({ ids: ['3c59dc04-8c1a-4a6e-9f2e-7d4b1a0c5e92'] });
    expect(getByRole(view.root, 'alert', 'Error: clean failed')).toBeTruthy();
    expect(onRefresh).not.toHaveBeenCalled();
    expect(queryAllByRole(view.root, 'button', 'Stop daemon')).toHaveLength(0);
    view.dispose();

    const empty = mountView(() => (
      <MaintenanceTab
        api={api}
        backups={EMPTY_BACKUPS}
        conversations={ready({ items: [], totalCount: 0, totalSize: '0 B' })}
        onChangeSort={vi.fn<() => void>()}
        onRefresh={onRefresh}
        sort="age"
      />
    ));

    expect(empty.root.textContent).toContain('No saved agy conversations on disk.');
    expect(empty.root.textContent).not.toContain('Remote Control');
    empty.dispose();

    const [sort, setSort] = createSignal<'age' | 'size'>('size');
    const onChangeSort = vi.fn<(next: 'age' | 'size') => void>(setSort);

    const manyItems = Array.from({ length: 12 }, (_, index) => ({
      id: `0b7d2f1e-5a3c-4e8f-9d61-${String(index + 1).padStart(12, '0')}`,
      modified: '2026-12-08 16:57',
      size: `${index + 1} MB`,
      status: 'idle',
      title: `Conversation #${index + 1}`,
    }));

    const paged = mountView(() => (
      <MaintenanceTab
        api={api}
        backups={EMPTY_BACKUPS}
        conversations={ready({ items: manyItems, totalCount: 12, totalSize: '78 MB' })}
        onChangeSort={onChangeSort}
        onRefresh={onRefresh}
        sort={sort()}
      />
    ));

    expect(paged.root.textContent).toContain('1-5 of 12 · Page 1 / 3');
    expect(queryAllByRole(paged.root, 'button', 'Delete Conversation #9')).toHaveLength(0);

    getByRole(paged.root, 'button', 'Next').click();
    await flush();

    expect(paged.root.textContent).toContain('6-10 of 12 · Page 2 / 3');
    expect(getByRole(paged.root, 'button', 'Delete Conversation #9')).toBeTruthy();

    getByRole(paged.root, 'button', 'Previous').click();
    await flush();

    expect(paged.root.textContent).toContain('1-5 of 12 · Page 1 / 3');

    await chooseOption(paged.root, 'Sort conversations', 'Oldest first');
    await chooseOption(paged.root, 'Sort conversations', 'Largest first');

    expect(onChangeSort.mock.calls).toEqual([['age'], ['size']]);
    paged.dispose();
  });
});

describe('MaintenanceTab previews and backups', () => {
  const MATCHES: ConversationsPreview = {
    count: 12,
    items: Array.from({ length: 12 }, (_, index) => ({
      id: `9a1f3c7e-2b4d-4e6f-8a0b-${String(index + 1).padStart(12, '0')}`,
      modified: '2026-10-01',
      size: '2.0 MB',
      title: `Old thread ${index + 1}`,
    })),
    totalSize: '24.0 MB',
  };

  const NOTHING: ConversationsPreview = { count: 0, items: [], totalSize: '0 B' };

  it('previews a clean from its filters and deletes exactly the previewed conversations', async () => {
    const api = makeFailingApi();
    const first = deferred<ServiceResult<ConversationsPreview>>();

    vi.mocked(api.previewClean)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ ok: true, value: MATCHES })
      .mockResolvedValueOnce({ ok: true, value: MATCHES })
      .mockResolvedValueOnce({ ok: true, value: NOTHING });

    vi.mocked(api.cleanConversations).mockReturnValueOnce(done('Deleted 12 conversations.'));

    const { dispose, onRefresh, root } = mountMaintenance(api);
    const keep = getByLabelText(root, 'Keep newest (0 for none)');

    expect(keep.getAttribute('inputmode')).toBe('numeric');
    expect(getByRole(root, 'button', 'Preview').hasAttribute('disabled')).toBe(true);

    await typeInto(keep, 'x');
    expect(root.textContent).toContain('Enter a whole number.');
    expect(getByRole(root, 'button', 'Preview').hasAttribute('disabled')).toBe(true);

    await typeInto(keep, '5');
    expect(root.textContent).not.toContain('Enter a whole number.');
    expect(getByRole(root, 'button', 'Preview').hasAttribute('disabled')).toBe(false);

    await chooseOption(root, 'Older than', '30 days');
    await chooseOption(root, 'Minimum size', '10 MB');
    getByRole(root, 'button', 'Preview').click();
    await flush();

    expect(api.previewClean).toHaveBeenLastCalledWith({ keepRecent: 5, minSize: '10MB', olderThan: '30d' });
    expect(root.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(getByRole(root, 'button', 'Preview').hasAttribute('disabled')).toBe(true);

    // A filter changed while the preview ran: its late answer is dropped.
    await chooseOption(root, 'Minimum size', 'Any size');
    first.resolve({ ok: true, value: MATCHES });
    await flush();
    expect(root.textContent).not.toContain('12 conversations');

    getByRole(root, 'button', 'Preview').click();
    await flush();

    expect(api.previewClean).toHaveBeenLastCalledWith({ keepRecent: 5, olderThan: '30d' });
    expect(root.textContent).toContain('12 conversations, 24.0 MB');
    expect(root.textContent).toContain('Old thread 5');
    expect(root.textContent).toContain('and 7 more');
    expect(root.textContent).not.toContain('Old thread 11');

    getByRole(root, 'button', 'Delete 12 conversations').click();
    await flush();
    expect(getByRole(root, 'alert').textContent).toContain('Permanently delete 12 conversations (24.0 MB)?');

    // Changing a filter drops the preview and its open question.
    await typeInto(keep, '');
    expect(queryAllByRole(root, 'alert')).toHaveLength(0);
    expect(root.textContent).not.toContain('Old thread 1');

    await typeInto(keep, '5');
    getByRole(root, 'button', 'Preview').click();
    await flush();
    getByRole(root, 'button', 'Delete 12 conversations').click();
    await flush();
    getByRole(root, 'button', 'Cancel').click();
    await flush();
    expect(queryAllByRole(root, 'alert')).toHaveLength(0);

    getByRole(root, 'button', 'Delete 12 conversations').click();
    await flush();
    getByRole(getByRole(root, 'alert'), 'button', 'Delete').click();
    await flush();

    expect(api.cleanConversations).toHaveBeenCalledWith({ ids: MATCHES.items.map((item) => item.id) });
    expect(getByRole(root, 'status', 'Done: Deleted 12 conversations.')).toBeTruthy();
    expect(root.textContent).not.toContain('and 2 more');
    expect(onRefresh).toHaveBeenCalledTimes(1);

    getByRole(root, 'button', 'Preview').click();
    await flush();
    expect(root.textContent).toContain('No conversations match these filters.');
    expect(queryAllByRole(root, 'button', 'Delete 0 conversations')).toHaveLength(0);

    getByRole(root, 'button', 'Preview').click();
    await flush();
    expect(root.textContent).toContain('Preview failed');
    expect(root.textContent).toContain('preview clean failed');
    dispose();
  });

  it('previews a compaction and compacts the previewed conversations after confirming', async () => {
    const api = makeFailingApi();

    const idle: ConversationsPreview = {
      count: 1,
      items: [{ id: 'c4ca4238-a0b9-4382-8dcc-509a6f75849b', modified: '2026-11-20', size: '9.0 MB', title: 'Idle thread' }],
      totalSize: '9.0 MB',
    };

    vi.mocked(api.previewCompact)
      .mockResolvedValueOnce({ ok: true, value: NOTHING })
      .mockResolvedValueOnce({ ok: true, value: idle });

    vi.mocked(api.compactConversations).mockReturnValueOnce(done('Compacted 1 conversation.'));

    const { dispose, onRefresh, root } = mountMaintenance(api);

    getByRole(root, 'button', 'Preview compaction').click();
    await flush();
    expect(api.previewCompact).toHaveBeenCalledWith({});
    expect(root.textContent).toContain('No idle conversations to compact.');

    getByRole(root, 'button', 'Preview compaction').click();
    await flush();
    expect(root.textContent).toContain('1 conversation, 9.0 MB');

    getByRole(root, 'button', 'Compact 1 conversation').click();
    await flush();

    expect(getByRole(root, 'alert').textContent)
      .toContain('Compact 1 conversation (9.0 MB)? The originals are kept as backups.');

    getByRole(getByRole(root, 'alert'), 'button', 'Cancel').click();
    await flush();
    expect(queryAllByRole(root, 'alert')).toHaveLength(0);

    getByRole(root, 'button', 'Compact 1 conversation').click();
    await flush();

    getByRole(getByRole(root, 'alert'), 'button', 'Compact').click();
    await flush();

    expect(api.compactConversations).toHaveBeenCalledWith({ ids: ['c4ca4238-a0b9-4382-8dcc-509a6f75849b'] });
    expect(getByRole(root, 'status', 'Done: Compacted 1 conversation.')).toBeTruthy();
    expect(root.textContent).not.toContain('Idle thread');
    expect(onRefresh).toHaveBeenCalledTimes(1);

    getByRole(root, 'button', 'Preview compaction').click();

    await flush();

    expect(root.textContent).toContain('Preview failed');
    expect(root.textContent).toContain('preview compact failed');
    expect(root.textContent).not.toContain('Idle thread');

    dispose();
  });

  it('writes nothing once unmounted while a preview or an action is running', async () => {
    const api = makeFailingApi();
    const reading = deferred<ServiceResult<ConversationsPreview>>();
    const running = deferred<ServiceResult<CommandActionResult>>();

    vi.mocked(api.previewCompact).mockReturnValueOnce(reading.promise);
    vi.mocked(api.undoCompact).mockReturnValueOnce(running.promise);

    const { dispose, onRefresh, root } = mountMaintenance(
      api,
      ready({
        count: 1,
        items: [
          { id: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', modified: '2026-11-02', size: '3.0 MB', title: 'Refactor auth' },
        ],
        totalSize: '3.0 MB',
      }),
    );

    getByRole(root, 'button', 'Preview compaction').click();
    getByRole(root, 'button', 'Restore Refactor auth').click();
    await flush();
    dispose();

    reading.resolve({ ok: true, value: NOTHING });
    running.resolve({ ok: true, value: { message: 'Restored 1 conversation.', ok: true } });
    await flush();

    expect(root.textContent).toBe('');
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('restores one backup, deletes all after confirming, and shows the empty and failed states', async () => {
    const api = makeFailingApi();

    vi.mocked(api.deleteBackups).mockReturnValueOnce(done('Deleted 2 backups.'));

    const backups = ready<ConversationsPreview>({
      count: 2,
      items: [
        { id: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', modified: '2026-11-02', size: '3.0 MB', title: 'Refactor auth' },
        { id: '6ec0bd7f-11c0-43da-975e-2a8ad9ebae0b', modified: '2026-10-28', size: '2.0 MB', title: '(untitled)' },
      ],
      totalSize: '5.0 MB',
    });

    const { dispose, onRefresh, root } = mountMaintenance(api, backups);

    expect(root.textContent).toContain('2 backups · 5.0 MB');

    getByRole(root, 'button', 'Restore Refactor auth').click();
    await flush();
    expect(api.undoCompact).toHaveBeenCalledWith(['1b4e28ba-2fa1-41d2-883f-0016d3cca427']);
    expect(getByRole(root, 'alert', 'Error: undo failed')).toBeTruthy();

    getByRole(root, 'button', 'Delete all backups').click();
    await flush();
    getByRole(root, 'button', 'Cancel').click();
    await flush();
    expect(api.deleteBackups).not.toHaveBeenCalled();

    getByRole(root, 'button', 'Delete all backups').click();
    await flush();

    expect(root.textContent)
      .toContain('Delete 2 backups (5.0 MB)? The compacted conversations stay, but can no longer be restored.');

    getByRole(root, 'button', 'Delete').click();
    await flush();
    expect(api.deleteBackups).toHaveBeenCalledWith();
    expect(getByRole(root, 'status', 'Done: Deleted 2 backups.')).toBeTruthy();
    expect(onRefresh).toHaveBeenCalledTimes(1);
    dispose();

    const empty = mountMaintenance(api);

    expect(empty.root.textContent).toContain('No pre-compact backups.');
    expect(queryAllByRole(empty.root, 'button', 'Delete all backups')).toHaveLength(0);
    empty.dispose();

    const failed = mountMaintenance(api, { error: 'backups down', status: 'error' });

    expect(failed.root.textContent).toContain('Backups unavailable');
    expect(failed.root.textContent).toContain('backups down');
    failed.dispose();
  });
});

describe('ToolsTab', () => {
  it('checks a local plugin separately from installation and drops findings when the path changes', async () => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { dispose, root } = mountView(() => (
      <ToolsTab api={api} mcpServers={ready([])} models={ready([])} onRefresh={onRefresh} plugins={ready([])} />
    ));

    getByRole(root, 'button', 'Plugins').click();
    await flush();
    getByRole(root, 'button', 'Check plugin').click();
    await flush();

    expect(getByRole(root, 'button', 'Validate').hasAttribute('disabled')).toBe(true);
    await typeInto(getByLabelText(root, 'Local plugin path'), 'demo');

    getByRole(root, 'button', 'Validate').click();
    await flush();

    expect(getByRole(root, 'alert', 'Error: Enter an absolute local plugin path.')).toBeTruthy();

    await typeInto(getByLabelText(root, 'Local plugin path'), ' /work/my plugin.zip ');
    expect(queryAllByRole(root, 'alert')).toHaveLength(0);

    vi.mocked(api.validatePlugin).mockResolvedValueOnce({ ok: true, value: { message: 'Missing version', ok: false } });
    getByRole(root, 'button', 'Validate').click();
    await flush();

    expect(api.validatePlugin).toHaveBeenLastCalledWith('/work/my plugin.zip');
    expect(getByRole(root, 'alert', 'Error: Missing version')).toBeTruthy();

    vi.mocked(api.validatePlugin).mockReturnValueOnce(done('Strict validation passed.'));
    getByRole(root, 'button', 'Validate').click();
    await flush();

    expect(getByRole(root, 'status', 'Done: Strict validation passed.')).toBeTruthy();
    expect(api.installPlugin).not.toHaveBeenCalled();
    expect(onRefresh).not.toHaveBeenCalled();

    const pending = deferred<ServiceResult<CommandActionResult>>();

    vi.mocked(api.validatePlugin).mockReturnValueOnce(pending.promise);
    getByRole(root, 'button', 'Validate').click();
    await flush();

    expect(getByLabelText(root, 'Local plugin path').disabled).toBe(true);
    dispose();

    pending.resolve({ ok: true, value: { message: 'Late', ok: true } });
    await flush();

    expect(root.textContent).toBe('');
  });

  it.each(['Remove fs', 'Uninstall demo'])('does not refresh a closed tab after %s completes', async (label) => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const pending = deferred<ServiceResult<CommandActionResult>>();

    vi.mocked(api.removeMcpServer).mockReturnValueOnce(pending.promise);
    vi.mocked(api.uninstallPlugin).mockReturnValueOnce(pending.promise);

    const { dispose, root } = mountView(() => (
      <ToolsTab
        api={api}
        mcpServers={ready([{ detail: '', enabled: true, name: 'fs' }])}
        models={ready([])}
        onRefresh={onRefresh}
        plugins={ready([{ enabled: true, name: 'demo' }])}
      />
    ));

    getByRole(root, 'button', 'Plugins').click();
    await flush();
    getByRole(root, 'button', label).click();
    await flush();

    getByRole(getByRole(root, 'alert'), 'button', label.split(' ', 1)[0]).click();
    dispose();

    pending.resolve({ ok: true, value: { message: 'Late', ok: true } });
    await flush();

    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('keeps the MCP form and the plugin target when the action fails', async () => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const view = mountView(() => (
      <ToolsTab
        api={api}
        mcpServers={ready([{ detail: '', enabled: false, name: 'api' }])}
        models={ready([{ id: 'g1', name: 'Gemini' }])}
        onRefresh={onRefresh}
        plugins={ready([{ enabled: false, name: 'plug' }])}
      />
    ));

    getByRole(view.root, 'button', 'Add server').click();
    await flush();

    getByRole(view.root, 'button', 'Save server').click();
    await flush();

    expect(getByRole(view.root, 'alert', 'Error: Enter both a server name and a command or URL.')).toBeTruthy();

    await typeInto(getByLabelText(view.root, 'Server name'), 'remote');
    await chooseOption(view.root, 'Transport', 'http endpoint');
    expect(queryAllByRole(view.root, 'textbox', 'Arguments (optional)')).toHaveLength(0);
    await typeInto(getByLabelText(view.root, 'Server URL'), 'https://example.com/mcp');
    getByRole(view.root, 'button', 'Save server').click();
    await flush();

    expect(api.addMcpServer).toHaveBeenCalledWith({ name: 'remote', target: 'https://example.com/mcp', type: 'http' });
    expect(getByRole(view.root, 'alert', 'Error: add failed')).toBeTruthy();
    expect(getByLabelText(view.root, 'Server name').value).toBe('remote');
    expect(getByLabelText(view.root, 'Server URL').value).toBe('https://example.com/mcp');

    // The service ran it, but agy refused: still kept.
    vi.mocked(api.addMcpServer).mockResolvedValueOnce({ ok: true, value: { message: 'agy refused', ok: false } });
    getByRole(view.root, 'button', 'Save server').click();
    await flush();

    expect(getByRole(view.root, 'alert', 'Error: agy refused')).toBeTruthy();
    expect(getByLabelText(view.root, 'Server name').value).toBe('remote');

    await chooseOption(view.root, 'Transport', 'stdio command');
    await typeInto(getByLabelText(view.root, 'Command'), 'local-server');
    await typeInto(getByLabelText(view.root, 'Arguments (optional)'), ' '.repeat(3));

    getByRole(view.root, 'button', 'Save server').click();
    await flush();

    expect(api.addMcpServer).toHaveBeenLastCalledWith({ name: 'remote', target: 'local-server', type: 'stdio' });

    getByRole(view.root, 'button', 'Close').click();
    await flush();

    getByRole(view.root, 'button', 'Plugins').click();
    getByRole(view.root, 'button', 'Available Models').click();
    await flush();
    getByRole(view.root, 'button', 'Install').click();
    await flush();

    expect(getByRole(view.root, 'alert', 'Error: Enter a plugin name or marketplace target.')).toBeTruthy();

    await typeInto(getByLabelText(view.root, 'Plugin to install'), 'new-plugin');
    getByRole(view.root, 'button', 'Install').click();
    await flush();

    expect(getByRole(view.root, 'alert', 'Error: install failed')).toBeTruthy();
    expect(getByLabelText(view.root, 'Plugin to install').value).toBe('new-plugin');

    getByRole(view.root, 'switch', 'api').click();
    await flush();

    getByRole(view.root, 'switch', 'plug').click();
    await flush();

    expect(api.toggleMcpServer).toHaveBeenCalledWith('api', true);
    expect(api.togglePlugin).toHaveBeenCalledWith('plug', true);

    getByRole(view.root, 'button', 'Remove api').click();
    await flush();

    getByRole(view.root, 'button', 'Cancel').click();
    await flush();

    getByRole(view.root, 'button', 'Uninstall plug').click();
    await flush();

    getByRole(view.root, 'button', 'Cancel').click();
    await flush();

    expect(api.removeMcpServer).not.toHaveBeenCalled();
    expect(api.uninstallPlugin).not.toHaveBeenCalled();

    await typeInto(getByLabelText(view.root, 'Filter models', 'searchbox'), 'nonexistent');
    expect(view.root.textContent).toContain('No models match your filter.');
    view.dispose();
  });

  it('shows each failed list in its own banner and empty lists as empty states', async () => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const failed = mountView(() => (
      <ToolsTab
        api={api}
        mcpServers={{ error: 'mcp down', status: 'error' }}
        models={{ status: 'loading' }}
        onRefresh={onRefresh}
        plugins={{ error: 'plugins down', status: 'error', value: [{ enabled: true, name: 'kept' }] }}
      />
    ));

    getByRole(failed.root, 'button', 'Plugins').click();

    await flush();

    expect(failed.root.textContent).toContain('MCP servers unavailable');
    expect(failed.root.textContent).toContain('mcp down');
    expect(failed.root.textContent).toContain('plugins down');
    expect(getByRole(failed.root, 'switch', 'kept')).toBeTruthy();

    failed.dispose();

    const empty = mountView(() => (
      <ToolsTab api={api} mcpServers={ready([])} models={ready([])} onRefresh={onRefresh} plugins={ready([])} />
    ));

    getByRole(empty.root, 'button', 'Plugins').click();
    getByRole(empty.root, 'button', 'Available Models').click();

    await flush();

    expect(empty.root.textContent).toContain('No MCP servers configured');
    expect(empty.root.textContent).toContain('No agy plugins installed');
    expect(empty.root.textContent).toContain('Sign in to agy to inspect available models.');

    empty.dispose();
  });
});

describe('DiagnosticsTab', () => {
  it('asks before updating agy, reports a failed update, and handles a missing CLI', async () => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const view = mountView(() => (
      <DiagnosticsTab
        api={api}
        diagnostics={ready({
          agyVersion: null,
          binaryPath: null,
          bundledPluginVersion: '0.13.1',
          changelogNotes: [],
          extensionVersion: '0.9.0',
          globalPlugin: { hasDuplicate: true, location: null },
          installed: true,
        })}
        onRefresh={onRefresh}
        services={{ status: 'loading' }}
        update={{ status: 'loading' }}
      />
    ));

    expect(view.root.textContent).toContain('OpenCode global config');
    expect(view.root.textContent).toContain('Release notes are unavailable');

    getByRole(view.root, 'button', 'Update agy').click();
    await flush();

    getByRole(view.root, 'button', 'Cancel').click();
    await flush();

    expect(api.runUpdate).not.toHaveBeenCalled();

    getByRole(view.root, 'button', 'Update agy').click();
    await flush();

    getByRole(view.root, 'button', 'Update').click();
    await flush();

    expect(getByRole(view.root, 'alert', 'Error: update failed')).toBeTruthy();
    expect(onRefresh).not.toHaveBeenCalled();

    view.dispose();

    const failed = mountView(() => (
      <DiagnosticsTab
        api={api}
        diagnostics={{ error: 'diag down', status: 'error' }}
        onRefresh={onRefresh}
        services={{ status: 'loading' }}
        update={{ status: 'loading' }}
      />
    ));

    expect(failed.root.textContent).toContain('Diagnostics unavailable');
    failed.dispose();
  });
});
