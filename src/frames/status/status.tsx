import { createEffect, createMemo, createSignal, For, onCleanup, onSettled, Show, untrack } from 'solid-js';

import { createAntigravityApi, formatQuotaMeters } from '../client/client.ts';
import { AntigravityMark } from '../components/antigravity-mark/antigravity-mark.tsx';
import { IconButton } from '../components/icon-button/icon-button.tsx';
import { Meter } from '../components/meter/meter.tsx';
import { OpenPanelIcon } from '../components/open-panel-icon/open-panel-icon.tsx';
import { Outcome } from '../components/outcome/outcome.tsx';
import { RefreshIcon } from '../components/refresh-icon/refresh-icon.tsx';
import { SkeletonLines } from '../components/skeleton-lines/skeleton-lines.tsx';
import { PANEL_FAILED } from '../locale/locale.messages.ts';
import { createLocale, Locale, signedOutSummary } from '../locale/locale.ts';

import type { QuotaMeterItem } from '../client/client.types.ts';
import type { ActionFeedback } from '../components/outcome/outcome.types.ts';
import type { StatusSectionProps, StatusTone } from './status.types.ts';
import type { AccountSnapshot } from 'agy/commands/commands.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * The account changes slowly: read it every minute while the section is visible.
 */
const ACCOUNT_POLL_MS = 60_000;

/**
 * Rail surfaces of extension panels are addressed as `plugin:<panel id>`.
 */
const PANEL_SURFACE = 'plugin:antigravity';

/**
 * Compact Work Status section: a toolbar with the sign-in state and small actions, a low-quota line when a window is
 * at 90% or more, and the first two quota meters. It reads the account every minute while visible.
 *
 * @param props Status host bridge.
 *
 * @returns Rendered Work Status summary.
 */
export function StatusSection(props: StatusSectionProps): JSX.Element {
  // The host is connected once in `index.tsx` and never replaced: the client is built from it once.
  const host = untrack(() => props.host);

  const locale = createLocale(host);

  const { t } = locale;
  const api = createAntigravityApi(host);

  let reportedHeight = 0;

  createEffect(() => t('status.title'), (title) => {
    document.title = title;
  });

  // The manifest's height is only where the section starts: the frame asks for its content's height whenever it
  // changes (touch-sized buttons, the low-quota line), so it never scrolls. A refused height leaves the frame as is.
  const resizeObserver = new ResizeObserver(async () => {
    const height = Math.ceil(document.body.getBoundingClientRect().height);

    if (height === reportedHeight) {
      return;
    }

    reportedHeight = height;

    try {
      await host.setHeight(height);
    } catch {
      // The host keeps the frame's current height.
    }
  });

  const [account, setAccount] = createSignal<AccountSnapshot | null>(null);
  const [error, setError] = createSignal<ActionFeedback | null>(null);
  const [inFlight, setInFlight] = createSignal(0);

  let sequence = 0;
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let isDisposed = false;

  function readPrimaryMeters(): readonly QuotaMeterItem[] {
    const current = account();

    return current ? formatQuotaMeters(current.usage, locale.language).slice(0, 2) : [];
  }

  const primaryMeters = createMemo(readPrimaryMeters);

  // Text, not the meter's color alone: every primary window at 90% or more, with when it resets. It takes the account
  // line's place, since the section's 144 px fit one line under the toolbar.
  const lowQuota = createMemo(() => {
    return primaryMeters()
      .filter((item) => item.tone === 'error')
      .map((item) => `${item.label} ${item.usedPercent}% ${t('quota.used')} · ${item.resetLabel}`)
      .join('; ');
  });

  const statusTone = (): StatusTone => {
    return account()?.installed && account()?.auth.signedIn ? 'success' : 'warning';
  };

  const statusLabel = (): string => {
    const current = account();

    if (!current) {
      return 'Antigravity';
    }

    if (!current.installed) {
      return t('status.cli-missing');
    }

    return current.auth.signedIn ? t('status.connected') : t('account.signed-out');
  };

  // Only the answer to the latest read is applied; the spinner stops when the last read in flight ends.
  async function refresh(isFresh = false): Promise<void> {
    sequence += 1;

    const ticket = sequence;

    setInFlight((count) => count + 1);

    const result = await api.getAccount(isFresh);

    if (isDisposed) {
      return;
    }

    setInFlight((count) => count - 1);

    if (ticket !== sequence) {
      return;
    }

    if (result.ok) {
      setError(null);
      setAccount(result.value);
    } else {
      setError({ ok: false, text: result.message });
    }
  }

  async function openPanel(): Promise<void> {
    try {
      await host.openSurface(PANEL_SURFACE);
    } catch {
      setError(PANEL_FAILED);
    }
  }

  function stopPolling(): void {
    clearInterval(pollTimer);
    pollTimer = undefined;
  }

  function startPolling(): void {
    stopPolling();
    pollTimer = setInterval(() => void refresh(), ACCOUNT_POLL_MS);
  }

  // A hidden frame (a background tab, a folded section) stops polling; showing it again reads at once.
  function handleVisibilityChange(): void {
    if (document.hidden) {
      stopPolling();

      return;
    }

    void refresh();
    startPolling();
  }

  function handleMount(): void {
    resizeObserver.observe(document.body);
    void refresh();

    if (!document.hidden) {
      startPolling();
    }
  }

  function handleUnmount(): void {
    isDisposed = true;
    api.dispose();
    stopPolling();
    resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  }

  document.addEventListener('visibilitychange', handleVisibilityChange);
  onCleanup(handleUnmount);
  onSettled(handleMount);

  return (
    <div class="status-shell">
      <div class="status-toolbar">
        <div class="status-state">
          <AntigravityMark />

          <span class="dot" data-tone={statusTone()} />

          <span class="truncate">{statusLabel()}</span>
        </div>

        <div class="status-actions">
          <IconButton
            disabled={inFlight() > 0}
            label={t('common.refresh')}
            onClick={() => void refresh(true)}
            turning={inFlight() > 0}>
            <RefreshIcon />
          </IconButton>

          <IconButton label={t('status.open-panel')} onClick={() => void openPanel()}>
            <OpenPanelIcon />
          </IconButton>
        </div>
      </div>

      <Show when={lowQuota()}>
        {(text) => (
          <p class="status-warning truncate" role="status" title={`${t('status.low-quota')} ${text()}`}>
            <strong>{t('status.low-quota')}</strong>

            {` ${text()}`}
          </p>
        )}
      </Show>

      <Locale value={locale}>
        <Outcome feedback={error()} />
      </Locale>

      <Show fallback={<Show when={!error()}><SkeletonLines count={2} /></Show>} when={account()}>
        {(current) => (
          <Show
            fallback={(
              <p class="outcome muted">
                {current().auth.signedIn ? t('quota.empty') : signedOutSummary(current().auth, t)}
              </p>
            )}
            when={primaryMeters().length > 0}>
            <div class="status-meters">
              <For each={primaryMeters()} keyed={(item) => item.label}>
                {(item) => (
                  <div class="status-meter-item" title={item().resetTitle ?? item().resetLabel}>
                    <div class="row">
                      <span>{item().label}</span>

                      <span class="num muted">
                        {item().usedPercent === null ? t('common.unavailable') : `${item().usedPercent}%`}
                      </span>
                    </div>

                    <Meter label={item().label} tone={item().tone} value={item().usedPercent} />
                  </div>
                )}
              </For>
            </div>
          </Show>
        )}
      </Show>
    </div>
  );
}
