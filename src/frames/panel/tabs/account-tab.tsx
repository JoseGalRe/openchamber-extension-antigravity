import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack } from 'solid-js';

import { isValidLoginCode } from '../../../agy/login-code/login-code.ts';
import { formatQuotaMeters, httpsUrlOf } from '../../service-client/service-client.ts';
import {
  Badge,
  Banner,
  Button,
  Card,
  ConfirmRow,
  FieldRow,
  Meter,
  Outcome,
  ResourceView,
  Section,
  TextField,
} from '../../ui/ui.tsx';

import { RemoteControlSection } from './remote-control-section.tsx';

import type { AgyLoginState } from '../../../agy/cli/cli.types.ts';
import type { AccountSnapshot } from '../../../agy/commands/commands.types.ts';
import type { QuotaMeterItem } from '../../service-client/service-client.types.ts';
import type { ActionFeedback } from '../../ui/ui.types.ts';
import type { AccountTabProps, HiddenLogin, WaitingLoginState } from '../panel.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * How often the tab asks for the account while `agy` is starting or completing a sign-in.
 */
const LOGIN_POLL_MS = 2000;

/**
 * Polls before giving up on a sign-in that stays starting or completing: 5 minutes 20 seconds, past the 5 minutes the
 * service gives `agy login` (`LOGIN_TIMEOUT_MS`).
 */
const LOGIN_POLL_LIMIT = 160;

const CODE_MAX_LENGTH = 512;

const WAITING_TEXT: Readonly<Record<WaitingLoginState, string>> = {
  completing: 'Completing sign-in in agy…',
  starting: 'Waiting for agy to print the sign-in URL…',
};

function failure(text: string): ActionFeedback {
  return { ok: false, text };
}

/**
 * Identifies one login state: its state and, once `agy` printed it, its sign-in URL.
 *
 * @param login A login state, or `null` for none.
 *
 * @returns The key: the same for every snapshot of that login while it stays in that state; empty for none.
 */
function loginKey(login: AgyLoginState | null): string {
  if (login === null) {
    return '';
  }

  return 'url' in login ? `${login.state} ${login.url}` : login.state;
}

/**
 * Account tab: `agy` sign-in status, interactive `--no-browser` sign-in, inline-confirmed sign-out,
 * detailed quota meters, G1 credits balance, and the Remote Control daemon.
 *
 * @param props Account snapshot, Remote Control state, and callbacks.
 *
 * @returns Rendered Account workspace.
 */
export function AccountTab(props: AccountTabProps): JSX.Element {
  const [loginState, setLoginState] = createSignal<AgyLoginState | null>(null);
  const [hiddenLogin, setHiddenLogin] = createSignal<HiddenLogin>();

  // The login this tab gave up following: hidden in every snapshot until a different login state appears.
  const [abandonedLogin, setAbandonedLogin] = createSignal<null | string>(null);
  const [authCode, setAuthCode] = createSignal('');
  const [isBusy, setBusy] = createSignal(false);
  const [isCancelling, setCancelling] = createSignal(false);
  const [isConfirmingLogout, setConfirmingLogout] = createSignal(false);
  const [feedback, setFeedback] = createSignal<ActionFeedback | null>(null);
  const [creditsFeedback, setCreditsFeedback] = createSignal<ActionFeedback | null>(null);

  // Bumped by a cancel: an answer to a code sent before it belongs to a sign-in that no longer runs.
  let loginRun = 0;
  let isDisposed = false;

  function readSnapshot(): AccountSnapshot | undefined {
    return props.account.value;
  }

  // A snapshot read before a cancel or a completed sign-in still carries the old login; it stays hidden until a
  // snapshot read afterwards arrives.
  function readSnapshotLogin(): AgyLoginState | null {
    const snapshot = props.account.value;
    const hidden = hiddenLogin();

    if (snapshot === undefined || hidden === 'any' || hidden === snapshot) {
      return null;
    }

    return loginKey(snapshot.login) === abandonedLogin() ? null : snapshot.login;
  }

  const snapshotLogin = createMemo(readSnapshotLogin);

  const activeLogin = createMemo(() => loginState() ?? snapshotLogin());

  function readWaitingState(): null | WaitingLoginState {
    const state = activeLogin()?.state;

    return state === 'completing' || state === 'starting' ? state : null;
  }

  const waitingState = createMemo(readWaitingState);

  function isWaiting(): boolean {
    return waitingState() !== null;
  }

  function readLoginUrl(): null | string {
    const login = activeLogin();

    return login?.state === 'awaiting-code' ? login.url : null;
  }

  const activeLoginUrl = createMemo(readLoginUrl);

  function readUsageFallback(): string {
    const usage = props.account.value?.usage;

    if (!usage) {
      return '';
    }

    return usage.ok ? 'No quota windows reported.' : usage.error;
  }

  const usageFallback = createMemo(readUsageFallback);

  function readMeters(): readonly QuotaMeterItem[] {
    const snapshot = props.account.value;

    return snapshot ? formatQuotaMeters(snapshot.usage) : [];
  }

  const meters = createMemo(readMeters);

  onCleanup(() => {
    isDisposed = true;
  });

  async function refreshAfterLogin(): Promise<void> {
    setHiddenLogin('any');

    const before = untrack(readSnapshot);

    await Promise.all([props.onRefresh(), props.onRefreshRemoteControl()]);

    if (isDisposed) {
      return;
    }

    const after = untrack(readSnapshot);

    // Unchanged: the refresh failed, so that old snapshot keeps its login hidden; a new one shows its own.
    setHiddenLogin(after === before ? after : undefined);
  }

  function endLogin(after: AccountSnapshot | undefined, login: AgyLoginState | null): void {
    if (login?.state === 'awaiting-code') {
      setLoginState(login);

      return;
    }

    setLoginState(null);

    if (login?.state === 'failed') {
      setFeedback(failure(login.message));
    } else if (after?.auth.signedIn) {
      setFeedback({ ok: true, text: 'Signed in to Antigravity.' });
    } else {
      setFeedback(failure('Sign-in stopped before agy finished it.'));
    }
  }

  /**
   * Follows a sign-in while it is starting or completing, whoever started it (this tab, or a tab that was unmounted
   * meanwhile): the account is read every 2 seconds until its login leaves those states, for about two minutes.
   *
   * @param isFollowing Whether the visible login is starting or completing.
   *
   * @returns The cleanup that stops following, or nothing when there is nothing to follow.
   */
  function followLogin(isFollowing: boolean): (() => void) | undefined {
    if (!isFollowing) {
      return undefined;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    let pollsLeft = LOGIN_POLL_LIMIT;
    let isStopped = false;

    function stop(): void {
      isStopped = true;
      clearTimeout(timer);
    }

    function keepFollowing(): void {
      if (pollsLeft > 0) {
        timer = setTimeout(() => void poll(), LOGIN_POLL_MS);

        return;
      }

      // Hide that login in later snapshots too, so the effect does not start over on it.
      setAbandonedLogin(loginKey(untrack(activeLogin)));
      setLoginState(null);
      setFeedback(failure('agy did not finish the sign-in in time. Try again.'));
    }

    async function poll(): Promise<void> {
      pollsLeft -= 1;

      const before = untrack(readSnapshot);

      await props.onRefresh();

      if (isStopped || isDisposed) {
        return;
      }

      const after = untrack(readSnapshot);

      // Unchanged: the refresh failed or was superseded; ask again.
      if (after === before) {
        keepFollowing();

        return;
      }

      const login = after?.login ?? null;

      if (login?.state === 'completing' || login?.state === 'starting') {
        setLoginState(login);
        keepFollowing();

        return;
      }

      endLogin(after, login);

      // The daemon can change with the account. Do not run its status command on every poll.
      if (after?.auth.signedIn) {
        await props.onRefreshRemoteControl();
      }
    }

    keepFollowing();

    return stop;
  }

  createEffect(isWaiting, followLogin);

  async function handleStartLogin(): Promise<void> {
    setAbandonedLogin(null);
    setBusy(true);
    setFeedback(null);
    setAuthCode('');

    const result = await props.api.startLogin();

    // Unmounted (another tab) while `agy` started: the account snapshot carries the sign-in back to a new tab.
    if (isDisposed) {
      return;
    }

    setBusy(false);

    if (!result.ok) {
      setFeedback(failure(result.message));

      return;
    }

    setLoginState(result.value);

    if (result.value.state === 'failed') {
      setFeedback(failure(result.value.message));
    }
  }

  async function handleSubmitCode(): Promise<void> {
    const code = authCode().trim();

    if (!code) {
      setFeedback(failure('Paste the authorization code from Google first.'));

      return;
    }

    if (!isValidLoginCode(code)) {
      setFeedback(failure(`The authorization code must be one line of at most ${CODE_MAX_LENGTH} characters, without tabs or control characters.`));

      return;
    }

    const run = loginRun;

    setBusy(true);
    setFeedback(null);

    const result = await props.api.submitLoginCode(code);

    // Cancelled or unmounted meanwhile: the cancel owns the sign-in's state now.
    if (isDisposed || run !== loginRun) {
      return;
    }

    setAuthCode('');
    setBusy(false);

    if (!result.ok) {
      setFeedback(failure(result.message));

      return;
    }

    if (result.value.state === 'succeeded') {
      setLoginState(null);
      setFeedback({ ok: true, text: 'Signed in to Antigravity.' });
      await refreshAfterLogin();

      return;
    }

    // `completing` is followed by the poll; `failed` ends the sign-in.
    setLoginState(result.value);

    if (result.value.state === 'failed') {
      setFeedback(failure(result.value.message));
    }
  }

  async function handleCancelLogin(): Promise<void> {
    loginRun += 1;
    setCancelling(true);
    setFeedback(null);

    const result = await props.api.cancelLogin();

    setLoginState(null);
    setAuthCode('');
    setBusy(false);
    setCancelling(false);

    if (!result.ok) {
      setFeedback(failure(result.message));
    }

    await refreshAfterLogin();
  }

  async function handleLogout(): Promise<void> {
    setBusy(true);
    setFeedback(null);

    const result = await props.api.logout();

    setBusy(false);
    setConfirmingLogout(false);

    if (!result.ok) {
      setFeedback(failure(result.message));

      return;
    }

    setFeedback({ ok: result.value.ok, text: result.value.message });
    await Promise.all([props.onRefresh(), props.onRefreshRemoteControl()]);
  }

  async function handleOpenUrl(url: string): Promise<void> {
    const outcome = await props.onOpenUrl(url);

    if (outcome) {
      setFeedback(outcome);
    }
  }

  return (
    <div class="tab-page">
      <div class="tab-grid">
        <ResourceView errorTitle="Service unavailable" lines={4} resource={props.account}>
          {(account) => (
            <>
              <Section title="Session">
                <Show
                  fallback={(
                    <Banner
                      body="Install the official agy CLI (on PATH or ~/.local/bin) and refresh to manage your account."
                      title="agy CLI not found"
                      tone="warning"
                    />
                  )}
                  when={account().installed}>
                  <Card>
                    <div class="row">
                      <div class="row-start truncate">
                        <span class="dot" data-tone={account().auth.signedIn ? 'success' : 'warning'} />

                        <strong class="truncate">
                          {account().auth.account ?? (account().auth.signedIn ? 'Signed in' : 'Signed out')}
                        </strong>
                      </div>

                      <Badge
                        label={account().auth.signedIn ? (account().auth.method ?? 'Signed in') : 'Not signed in'}
                        tone={account().auth.signedIn ? 'success' : 'warning'}
                      />
                    </div>

                    <Show when={!account().auth.signedIn}>
                      <p class="outcome muted">{account().auth.summary}</p>
                    </Show>

                    <div class="row-start">
                      <Show
                        fallback={(
                          <Button
                            disabled={isBusy() || isWaiting()}
                            label="Sign in with Google"
                            onClick={() => void handleStartLogin()}
                            size="sm"
                            variant="default"
                          />
                        )}
                        when={account().auth.signedIn}>
                        <Button
                          disabled={isBusy()}
                          label="Sign out"
                          onClick={() => setConfirmingLogout(true)}
                          size="sm"
                          variant="outline"
                        />
                      </Show>
                    </div>

                    <Show when={isConfirmingLogout()}>
                      <ConfirmRow
                        busy={isBusy()}
                        confirmLabel="Sign out"
                        message="Clear saved agy credentials on this machine?"
                        onCancel={() => setConfirmingLogout(false)}
                        onConfirm={() => void handleLogout()}
                      />
                    </Show>

                    <Show when={waitingState()}>
                      {(state) => (
                        <div class="form-grid">
                          <p class="outcome muted" role="status">
                            {WAITING_TEXT[state()]}
                          </p>

                          <div class="row-start">
                            <Button
                              ariaLabel="Cancel sign-in"
                              disabled={isCancelling()}
                              label="Cancel"
                              onClick={() => void handleCancelLogin()}
                              size="sm"
                              variant="ghost"
                            />
                          </div>
                        </div>
                      )}
                    </Show>

                    <Show when={activeLoginUrl()}>
                      {(url) => (
                        <div class="form-grid">
                          <p class="outcome muted">
                            Open the Google authorization URL in your browser, then paste the returned code below.
                          </p>

                          <div class="login-url-box mono">{url()}</div>

                          <div class="row-start">
                            <Button
                              disabled={isBusy()}
                              label="Open sign-in URL"
                              onClick={() => void handleOpenUrl(url())}
                              size="sm"
                              variant="default"
                            />

                            <Button
                              disabled={isBusy()}
                              label="Copy URL"
                              onClick={() => void props.onCopy(url()).then((outcome) => setFeedback(outcome))}
                              size="sm"
                              variant="outline"
                            />

                            <Button
                              ariaLabel="Cancel sign-in"
                              disabled={isCancelling()}
                              label="Cancel"
                              onClick={() => void handleCancelLogin()}
                              size="sm"
                              variant="ghost"
                            />
                          </div>

                          <TextField
                            autocomplete="off"
                            disabled={isBusy()}
                            label="Authorization code"
                            maxLength={CODE_MAX_LENGTH}
                            onChange={setAuthCode}
                            password={true}
                            placeholder="Paste authorization code"
                            spellcheck={false}
                            value={authCode()}
                          />

                          <div class="row-start">
                            <Button
                              disabled={isBusy()}
                              label={isBusy() ? 'Completing…' : 'Complete sign-in'}
                              onClick={() => void handleSubmitCode()}
                              size="sm"
                              variant="default"
                            />
                          </div>
                        </div>
                      )}
                    </Show>

                    <Outcome feedback={feedback()} />
                  </Card>
                </Show>
              </Section>

              <Section title="Quota & Credits">
                <Card>
                  <Show fallback={<p class="outcome muted">{usageFallback()}</p>} when={meters().length > 0}>
                    <div class="item-list">
                      <For each={meters()} keyed={(item) => item.label}>
                        {(item) => (
                          <div class="quota-row">
                            <div class="quota-meta">
                              <span>{item().label}</span>

                              <span class="num muted">
                                <Show when={item().tone === 'error'}>
                                  <strong class="quota-low error-text">Low · </strong>
                                </Show>

                                {`${item().usedPercent}% used · ${item().resetLabel}`}
                              </span>
                            </div>

                            <Meter label={item().label} tone={item().tone} value={item().usedPercent} />
                          </div>
                        )}
                      </For>
                    </div>
                  </Show>

                  <Show when={account().credits}>
                    {(credits) => (
                      <div class="field-list">
                        <FieldRow label="G1 Credits remaining" mono={true} value={String(credits().remainingCredits)} />

                        <Show when={httpsUrlOf(credits().upgradeUri)}>
                          {(uri) => (
                            <div class="row-start">
                              <Button
                                label="Manage G1 credits"
                                onClick={() => void props.onOpenUrl(uri()).then((outcome) => setCreditsFeedback(outcome))}
                                size="sm"
                                variant="outline"
                              />
                            </div>
                          )}
                        </Show>

                        <Outcome feedback={creditsFeedback()} />
                      </div>
                    )}
                  </Show>
                </Card>
              </Section>
            </>
          )}
        </ResourceView>

        <RemoteControlSection
          api={props.api}
          onOpenUrl={props.onOpenUrl}
          onRefresh={props.onRefreshRemoteControl}
          remoteControl={props.remoteControl}
        />
      </div>

      <p class="tab-footnote">
        This extension never calls Google and never reads your credentials: everything runs through the official agy
        CLI on this machine.
      </p>
    </div>
  );
}
