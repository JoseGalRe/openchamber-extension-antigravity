import { QUOTA_PROVIDER_ERROR_MESSAGE_MAX, QUOTA_PROVIDER_NAME_MAX, QUOTA_PROVIDER_WINDOWS_MAX } from '@openchamber/sdk';

import { QUOTA_WINDOWS } from '../i18n/i18n.messages.ts';
import { messageText, translate } from '../i18n/i18n.ts';

import type { UsageBucket, UsageGroup, UsageReading } from '../../agy/usage/usage.types.ts';
import type { Translator } from '../i18n/i18n.types.ts';
import type { QuotaProviderUsageData, QuotaProviderWindow } from '@openchamber/sdk';

function toWindow(bucket: UsageBucket, remaining: number, seconds: number): QuotaProviderWindow {
  const used = Math.min(100, Math.max(0, (1 - remaining) * 100));
  const reset = Date.parse(bucket.reset_time ?? '');
  const resetAt = Number.isFinite(reset) && reset > 0 ? reset : null;

  return {
    resetAt,
    usedPercent: Math.round(used * 10) / 10,
    windowSeconds: seconds,
  };
}

function isGeminiGroup(group: UsageGroup): boolean {
  return group.buckets.some((bucket) => bucket.id.startsWith('gemini-'));
}

function windowsOf(group: UsageGroup, t: Translator): Record<string, QuotaProviderWindow> {
  const windows: Record<string, QuotaProviderWindow> = {};

  for (const [window, label, seconds] of QUOTA_WINDOWS) {
    const bucket = group.buckets.find((candidate) => candidate.window === window);

    if (bucket?.remaining_fraction !== undefined) {
      windows[messageText(label, t)] = toWindow(bucket, bucket.remaining_fraction, seconds);
    }
  }

  return windows;
}

/**
 * Adds the other Model groups `/usage` lists (Claude and GPT) to the card's windows, one window of its own per
 * window, named `Others` and the window: as a model OpenChamber would show it beside that window's label and repeat
 * it (`Others (5h) · 5 horas`), while a window is shown under its own key. A second group with the same window keeps
 * its own name, so neither is lost.
 *
 * @param windows Map of window labels to quota windows to populate.
 * @param groups All usage groups returned by `/usage`.
 * @param t Translator for this read.
 */
function otherWindows(
  windows: Record<string, QuotaProviderWindow>,
  groups: readonly UsageGroup[],
  t: Translator,
): void {
  const prefix = t('quota.others');

  for (const group of groups) {
    if (isGeminiGroup(group)) {
      continue;
    }

    const entries = Object.entries(windowsOf(group, t));

    for (const [key, window] of entries) {
      const others = `${prefix} (${key})`;
      const name = (Object.hasOwn(windows, others) ? `${group.name} (${key})` : others).slice(0, QUOTA_PROVIDER_NAME_MAX);

      if (Object.keys(windows).length < QUOTA_PROVIDER_WINDOWS_MAX) {
        windows[name] = window;
      }
    }
  }
}

/**
 * The card OpenChamber shows when there is no reading: the reason, and its last sample kept.
 *
 * @param error Why there is no reading, written for the user.
 * @param configured `false` when `agy` is not installed, which OpenChamber shows as not configured.
 *
 * @returns The failed card.
 */
export function failedCard(error: string, configured = true): QuotaProviderUsageData {
  return { configured, error: error.slice(0, QUOTA_PROVIDER_ERROR_MESSAGE_MAX), ok: false, usage: null };
}

/**
 * The Usage card for a reading: the Gemini Model group's 5-hour and weekly windows as the card's windows, named
 * `Gemini` and the window, and each other group `/usage` lists (Claude and GPT, for the plugin's `"models": "all"`)
 * as windows of their own, named `Others` and the window. A window with no usage yet shows `0%`, and has no reset
 * until `agy` starts it.
 *
 * @param reading What the usage read found out.
 * @param locale Host language for this request, defaulting to English.
 *
 * @returns The card, as a built-in usage provider answers it.
 */
export function usageCard(reading: UsageReading, locale = 'en'): QuotaProviderUsageData {
  const t: Translator = translate.bind(null, locale);

  if (!reading.ok) {
    return failedCard(messageText(reading.error, t), reading.installed);
  }

  const group = reading.groups.find((candidate) => isGeminiGroup(candidate));

  if (!group) {
    return reading.groups.length > 0 && reading.groups.every((item) => item.buckets.length === 0)
      ? failedCard(t('quota.no-meters'))
      : failedCard(t('quota.no-gemini'));
  }

  const gemini = windowsOf(group, t);

  const windows: Record<string, QuotaProviderWindow> = {};

  for (const [key, window] of Object.entries(gemini)) {
    windows[`Gemini (${key})`] = window;
  }

  otherWindows(windows, reading.groups, t);

  if (Object.keys(windows).length === 0) {
    return failedCard(group.buckets.some((bucket) => bucket.remaining_fraction === undefined)
      ? t('quota.unknown-remaining')
      : t('quota.no-windows'));
  }

  return {
    configured: true,
    ok: true,
    planLabel: t('quota.plan'),
    usage: { windows },
  };
}
