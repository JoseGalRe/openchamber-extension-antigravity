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
import { makeFailingApi, noFeedback, ready } from 'tests/fixtures/tabs.ts';

import { AccountTab } from './account.tsx';

import type { AgyLoginState } from 'agy/cli/cli.types.ts';
import type { AccountSnapshot } from 'agy/commands/commands.types.ts';
import type { AntigravityApi, ServiceResult } from 'frames/client/client.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
import type { ResourceState } from 'frames/components/resource-view/resource-view.types.ts';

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

function refreshNothing(): Promise<void> {
  return Promise.resolve();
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
