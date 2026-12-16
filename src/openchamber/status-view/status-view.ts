import { QUOTA_WINDOWS } from '../i18n/i18n.messages.ts';
import { messageText, translate } from '../i18n/i18n.ts';

import type { AccountSnapshot } from '../../agy/commands/commands.types.ts';
import type { UsageGroup } from '../../agy/usage/usage.types.ts';
import type { Translator } from '../i18n/i18n.types.ts';
import type { GuestStatusRow, GuestStatusView } from '@openchamber/sdk';

/**
 * Builds Work Status and its folded summary from one account sample, without identity or sign-in links.
 *
 * @param account The local CLI account snapshot.
 * @param locale The requesting frame's language, or null for English.
 *
 * @returns A native view with Gemini's short and weekly windows.
 */
export function statusView(account: AccountSnapshot, locale: null | string): GuestStatusView {
  const t: Translator = translate.bind(null, locale);
  const connected = account.installed && account.auth.signedIn;
  const state = account.installed ? (connected ? t('status.connected') : t('account.signed-out')) : t('status.cli-missing');

  const rows: GuestStatusRow[] = [
    { dot: connected ? 'success' : 'warning', id: 'account', kind: 'line', label: state },
  ];

  const summary: string[] = [];

  if (connected && account.usage.ok) {
    const group = account.usage.groups.find((item) => item.buckets.some((bucket) => bucket.id.startsWith('gemini-')));

    if (group) {
      appendWindows(group, rows, summary, t);
    }
  }

  if (connected && rows.length === 1) {
    rows.push({ id: 'quota', kind: 'note', text: t('quota.unavailable') });
  }

  return {
    controls: [{ id: 'refresh', kind: 'button', label: t('common.refresh') }],
    rows,
    summary: summary.length > 0 ? `${summary.join(' · ')} ${t('quota.left')}` : state,
  };
}

function appendWindows(group: UsageGroup, rows: GuestStatusRow[], summary: string[], t: Translator): void {
  for (const [window, windowLabel] of QUOTA_WINDOWS) {
    const bucket = group.buckets.find((item) => item.window === window);

    if (!bucket) {
      continue;
    }

    const label = messageText(windowLabel, t);
    const id = `gemini-${window}`;

    if (bucket.remaining_fraction === undefined) {
      rows.push({ id, kind: 'line', label: `Gemini ${label}`, value: t('common.unavailable') });
      continue;
    }

    const remaining = Math.round(Math.max(0, Math.min(1, bucket.remaining_fraction)) * 100);
    const isLow = remaining <= 10;
    const reset = Date.parse(bucket.reset_time ?? '');

    summary.push(`${label} ${remaining}%`);

    rows.push({
      content: { kind: 'bar', tone: isLow ? 'warning' : 'accent', value: remaining },
      id,
      kind: 'line',
      label: `Gemini ${label}`,
      value: `${remaining}% ${t('quota.left')}`,
      ...(isLow && { badge: { label: t('quota.low'), tone: 'warning' } }),
      ...(reset > 0 && { tooltip: new Date(reset).toISOString() }),
    });
  }
}
