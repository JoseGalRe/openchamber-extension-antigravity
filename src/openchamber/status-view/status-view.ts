import { QUOTA_WINDOWS } from '../i18n/i18n.messages.ts';
import { messageText, translate } from '../i18n/i18n.ts';

import type { AccountSnapshot, ServicesSnapshot } from '../../agy/commands/commands.types.ts';
import type { UsageGroup } from '../../agy/usage/usage.types.ts';
import type { Translator } from '../i18n/i18n.types.ts';
import type { GuestStatusRow, GuestStatusView } from '@openchamber/sdk';

/**
 * Builds Work Status and its folded summary from one account sample, without identity or sign-in links.
 *
 * @param account The local CLI account snapshot.
 * @param locale The requesting frame's language, or null for English.
 * @param services Optional shared server status on capable builds.
 *
 * @returns A native view with Gemini's short and weekly windows.
 */
export function statusView(
  account: AccountSnapshot,
  locale: null | string,
  services?: null | ServicesSnapshot,
): GuestStatusView {
  const t: Translator = translate.bind(null, locale);
  const connected = account.installed && account.auth.signedIn;
  const state = account.installed ? (connected ? t('status.connected') : t('account.signed-out')) : t('status.cli-missing');

  const rows: GuestStatusRow[] = [];

  const summary: string[] = [];

  if (connected && account.usage.ok) {
    const group = account.usage.groups.find((item) => item.buckets.some((bucket) => bucket.id.startsWith('gemini-')));

    if (group) {
      appendWindows(group, rows, summary, t, locale ?? 'en');
    }
  }

  if (connected && rows.length === 0) {
    rows.push({ id: 'quota', kind: 'note', text: t('quota.unavailable') });
  }

  rows.push({ dot: connected ? 'success' : 'warning', id: 'account', kind: 'line', label: state });
  appendServer(services, rows, t);

  return {
    controls: [{ id: 'refresh', kind: 'button', label: '↻' }],
    rows,
    summary: summary.length > 0 ? `${summary.join(' · ')} ${t('quota.used')}` : state,
  };
}

function appendServer(services: null | ServicesSnapshot | undefined, rows: GuestStatusRow[], t: Translator): void {
  if (!services || services.server === 'unsupported') {
    return;
  }

  const states = {
    active: t('services.active'),
    inactive: t('services.inactive'),
    unknown: t('common.unavailable'),
  };

  rows.push({ id: 'server', kind: 'line', label: t('services.server'), value: states[services.server] });
}

function appendWindows(group: UsageGroup, rows: GuestStatusRow[], summary: string[], t: Translator, locale: string): void {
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

    const used = Math.round((1 - Math.max(0, Math.min(1, bucket.remaining_fraction))) * 100);
    const isLow = used >= 90;
    const reset = Date.parse(bucket.reset_time ?? '');

    summary.push(`${label} ${used}%`);

    rows.push({
      content: { kind: 'bar', tone: isLow ? 'warning' : 'accent', value: used },
      id,
      kind: 'line',
      label: `Gemini ${label}`,
      value: `${used}% ${t('quota.used')}`,
      ...(reset > 0 && { tooltip: new Date(reset).toLocaleString(locale, { dateStyle: 'full', timeStyle: 'long' }) }),
    });
  }
}
