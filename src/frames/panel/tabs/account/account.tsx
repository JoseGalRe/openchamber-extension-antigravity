import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack, useContext } from 'solid-js';

import { isValidLoginCode, LOGIN_CODE_MAX } from 'agy/login-code/login-code.ts';
import { formatQuotaMeters, httpsUrlOf } from 'frames/client/client.ts';
import { Badge } from 'frames/components/badge/badge.tsx';
import { Banner } from 'frames/components/banner/banner.tsx';
import { Button } from 'frames/components/button/button.tsx';
import { Card } from 'frames/components/card/card.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { FieldRow } from 'frames/components/field-row/field-row.tsx';
import { Meter } from 'frames/components/meter/meter.tsx';
import { Outcome } from 'frames/components/outcome/outcome.tsx';
import { ResourceView } from 'frames/components/resource-view/resource-view.tsx';
import { Section } from 'frames/components/section/section.tsx';
import { TextField } from 'frames/components/text-field/text-field.tsx';
import { TextLinks } from 'frames/components/text-links/text-links.tsx';
import {
  INVALID_CODE,
  MISSING_CODE,
  SIGN_IN_FAILED,
  SIGN_IN_STOPPED,
  SIGN_IN_TIMEOUT,
  SIGNED_IN,
} from 'frames/locale/locale.messages.ts';
import { Locale, signedOutSummary } from 'frames/locale/locale.ts';
import { messageText } from 'openchamber/i18n/i18n.ts';

import type { AccountTabProps, HiddenLogin, WaitingLoginState } from './account.types.ts';
import type { AgyLoginState } from 'agy/cli/cli.types.ts';
import type { AccountSnapshot } from 'agy/commands/commands.types.ts';
import type { QuotaMeterItem } from 'frames/client/client.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
import type { FrameMessage } from 'frames/locale/locale.types.ts';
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

function failure(text: FrameMessage): ActionFeedback {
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
 * detailed quota meters and G1 credits balance.
 *
 * @param props Account snapshot and callbacks.
 *
 * @returns Rendered Account workspace.
 */
export function AccountTab(props: AccountTabProps): JSX.Element {
  const locale = useContext(Locale);

  const { notify, t } = locale;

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

    return usage.ok ? t('quota.empty') : messageText(usage.error, t);
  }

  const usageFallback = createMemo(readUsageFallback);

  function readMeters(): readonly QuotaMeterItem[] {
    const snapshot = props.account.value;

    return snapshot ? formatQuotaMeters(snapshot.usage, locale.language) : [];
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
      notify(SIGN_IN_FAILED);
      setFeedback(failure(login.message));
    } else if (after?.auth.signedIn) {
      setFeedback(SIGNED_IN);
    } else {
      setFeedback(SIGN_IN_STOPPED);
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
      setFeedback(SIGN_IN_TIMEOUT);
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

    if (result.value.state !== 'failed') {
      return;
    }

    notify(SIGN_IN_FAILED);
    setFeedback(failure(result.value.message));
  }

  async function handleSubmitCode(): Promise<void> {
    const code = authCode().trim();

    if (!code) {
      setFeedback(MISSING_CODE);

      return;
    }

    if (!isValidLoginCode(code)) {
      setFeedback(INVALID_CODE);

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
      setFeedback(SIGNED_IN);
      await refreshAfterLogin();

      return;
    }

    // `completing` is followed by the poll; `failed` ends the sign-in.
    setLoginState(result.value);

    if (result.value.state !== 'failed') {
      return;
    }

    notify(SIGN_IN_FAILED);
    setFeedback(failure(result.value.message));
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
        <ResourceView errorTitle={t('service.unavailable')} lines={4} resource={props.account}>
          {(account) => (
            <>
              <Section id="account.session" title={t('account.session')}>
                <Show when={account().machine}>
                  {(machine) => <FieldRow label={t('account.cli-host')} mono={true} value={machine()} />}
                </Show>

                <Show
                  fallback={(
                    <Banner
                      body={t('account.install-cli')}
                      title={t('account.cli-missing')}
                      tone="warning"
                    />
                  )}
                  when={account().installed}>
                  <Card>
                    <div class="row">
                      <div class="row-start truncate">
                        <span class="dot" data-tone={account().auth.signedIn ? 'success' : 'warning'} />

                        <strong class="truncate">
                          {account().auth.account ?? (account().auth.signedIn ? t('account.signed-in') : t('account.signed-out'))}
                        </strong>
                      </div>

                      <Badge
                        label={account().auth.signedIn ? (account().auth.method ?? t('account.signed-in')) : t('account.not-signed-in')}
                        tone={account().auth.signedIn ? 'success' : 'warning'}
                      />
                    </div>

                    <Show when={!account().auth.signedIn}>
                      <p class="outcome muted"><TextLinks text={signedOutSummary(account().auth, t)} /></p>
                    </Show>

                    <div class="row-start">
                      <Show
                        fallback={(
                          <Button
                            disabled={isBusy() || isWaiting()}
                            label={t('account.sign-in.google')}
                            onClick={() => void handleStartLogin()}
                            size="sm"
                            variant="default"
                          />
                        )}
                        when={account().auth.signedIn}>
                        <Button
                          disabled={isBusy()}
                          label={t('account.sign-out')}
                          onClick={() => setConfirmingLogout(true)}
                          size="sm"
                          variant="outline"
                        />
                      </Show>
                    </div>

                    <Show when={isConfirmingLogout()}>
                      <ConfirmRow
                        busy={isBusy()}
                        confirmLabel={t('account.sign-out')}
                        message={t('account.confirm-sign-out')}
                        onCancel={() => setConfirmingLogout(false)}
                        onConfirm={() => void handleLogout()}
                      />
                    </Show>

                    <Show when={waitingState()}>
                      {(state) => (
                        <div class="form-grid">
                          <p class="outcome muted" role="status">
                            {state() === 'completing'
                              ? t('account.sign-in.waiting-completion')
                              : t('account.sign-in.waiting-url')}
                          </p>

                          <div class="row-start">
                            <Button
                              ariaLabel={t('account.sign-in.cancel')}
                              disabled={isCancelling()}
                              label={t('common.cancel')}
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
                            {t('account.sign-in.instructions')}
                          </p>

                          <div class="login-url-box mono">
                            <button
                              class="text-link"
                              disabled={isBusy()}
                              onClick={() => void handleOpenUrl(url())}
                              type="button">
                              {url()}
                            </button>
                          </div>

                          <div class="row-start">
                            <Button
                              disabled={isBusy()}
                              label={t('account.sign-in.open-url')}
                              onClick={() => void handleOpenUrl(url())}
                              size="sm"
                              variant="default"
                            />

                            <Button
                              disabled={isBusy()}
                              label={t('account.sign-in.copy-url')}
                              onClick={() => void props.onCopy(url()).then((outcome) => setFeedback(outcome))}
                              size="sm"
                              variant="outline"
                            />

                            <Button
                              ariaLabel={t('account.sign-in.cancel')}
                              disabled={isCancelling()}
                              label={t('common.cancel')}
                              onClick={() => void handleCancelLogin()}
                              size="sm"
                              variant="ghost"
                            />
                          </div>

                          <TextField
                            autocomplete="off"
                            disabled={isBusy()}
                            label={t('account.sign-in.code')}
                            maxLength={LOGIN_CODE_MAX}
                            onChange={setAuthCode}
                            password={true}
                            placeholder={t('account.sign-in.placeholder')}
                            spellcheck={false}
                            value={authCode()}
                          />

                          <div class="row-start">
                            <Button
                              disabled={isBusy()}
                              label={isBusy() ? t('account.sign-in.completing') : t('account.sign-in.submit')}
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

              <Section id="account.quota" title={t('quota.title')}>
                <Card>
                  <Show fallback={<p class="outcome muted"><TextLinks text={usageFallback()} /></p>} when={meters().length > 0}>
                    <div class="item-list">
                      <For each={meters()} keyed={(item) => item.label}>
                        {(item) => (
                          <div class="quota-row">
                            <div class="quota-meta">
                              <span>{item().label}</span>

                              <span class="num muted">
                                <Show when={item().tone === 'error'}>
                                  <strong class="quota-low error-text">{`${t('quota.low')} · `}</strong>
                                </Show>

                                {item().usedPercent === null
                                  ? t('common.unavailable')
                                  : `${item().usedPercent}% ${t('quota.used')} · ${item().resetLabel}`}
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
                        <FieldRow label={t('quota.credits-remaining')} mono={true} value={String(credits().remainingCredits)} />

                        <Show when={httpsUrlOf(credits().upgradeUri)}>
                          {(uri) => (
                            <div class="row-start">
                              <Button
                                label={t('quota.manage-credits')}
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
      </div>

      <p class="tab-footnote">
        {t('account.privacy')}
      </p>
    </div>
  );
}
