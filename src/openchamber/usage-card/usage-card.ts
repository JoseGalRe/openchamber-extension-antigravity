import { QUOTA_PROVIDER_ERROR_MESSAGE_MAX, QUOTA_PROVIDER_NAME_MAX, QUOTA_PROVIDER_WINDOWS_MAX } from '@openchamber/sdk';

import type { UsageBucket, UsageGroup, UsageReading } from '../../agy/usage/usage.types.ts';
import type { UsageCardWindow } from './usage-card.types.ts';
import type { QuotaProviderUsageData, QuotaProviderWindow } from '@openchamber/sdk';

/**
 * The windows the card shows, in order.
 */
const WINDOWS: readonly UsageCardWindow[] = [
  {
    key: '5h',
    window: '5h',
    seconds: 5 * 3600,
  },
  {
    key: 'weekly',
    window: 'weekly',
    seconds: 7 * 24 * 3600,
  },
];

/**
 * The name the card gives the Gemini group's windows.
 */
const GEMINI = 'Gemini';

/**
 * The name the card gives the windows of the Model groups other than Gemini.
 */
const OTHERS = 'Others';

/**
 * The label a window with no usage shows instead of a percentage: OpenChamber shows `valueLabel` where it would
 * show the percentage, so a window `agy` has not started says `Unused` rather than `0%`.
 */
const UNUSED = 'Unused';

function toWindow(bucket: UsageBucket, seconds: number): QuotaProviderWindow {
  const used = Math.min(100, Math.max(0, (1 - bucket.remaining_fraction) * 100));
  const reset = Date.parse(bucket.reset_time ?? '');
  const resetAt = Number.isFinite(reset) && reset > 0 ? reset : null;

  if (used === 0) {
    return { usedPercent: null, windowSeconds: seconds, resetAt, valueLabel: UNUSED };
  }

  return {
    usedPercent: Math.round(used * 10) / 10,
    windowSeconds: seconds,
    resetAt,
  };
}

function isGeminiGroup(group: UsageGroup): boolean {
  return group.buckets.some((bucket) => bucket.id.startsWith('gemini-'));
}

function windowsOf(group: UsageGroup): Record<string, QuotaProviderWindow> {
  const windows: Record<string, QuotaProviderWindow> = {};

  for (const { key, window, seconds } of WINDOWS) {
    const bucket = group.buckets.find((candidate) => candidate.window === window);

    if (bucket) {
      windows[key] = toWindow(bucket, seconds);
    }
  }

  return windows;
}

/**
 * Adds the other Model groups `/usage` lists (Claude and GPT) to the card's windows, one window of its own per
 * window, named `Others` and the window: as a model OpenChamber would show it beside that window's label and repeat
 * it (`Others (5h) · 5 horas`), while a window is shown under its own key. A second group with the same window keeps
 * its own name, so neither is lost.
 */
function otherWindows(
  windows: Record<string, QuotaProviderWindow>,
  groups: readonly UsageGroup[],
): Record<string, QuotaProviderWindow> {
  for (const group of groups) {
    if (isGeminiGroup(group)) {
      continue;
    }

    for (const [key, window] of Object.entries(windowsOf(group))) {
      const others = `${OTHERS} (${key})`;
      const name = (Object.hasOwn(windows, others) ? `${group.name} (${key})` : others).slice(0, QUOTA_PROVIDER_NAME_MAX);

      if (Object.keys(windows).length < QUOTA_PROVIDER_WINDOWS_MAX) {
        windows[name] = window;
      }
    }
  }

  return windows;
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
  return { ok: false, configured, error: error.slice(0, QUOTA_PROVIDER_ERROR_MESSAGE_MAX), usage: null };
}

/**
 * The Usage card for a reading: the Gemini Model group's 5-hour and weekly windows as the card's windows, named `Gemini` and the window, and each other
 * group `/usage` lists (Claude and GPT, for the plugin's `"models": "all"`) as windows of their own, named `Others` and the window. A window with no
 * usage yet shows `Unused` instead of a percentage, and has no reset until `agy` starts it.
 *
 * @param reading What the usage read found out.
 *
 * @returns The card, as a built-in usage provider answers it.
 */
export function usageCard(reading: UsageReading): QuotaProviderUsageData {
  if (!reading.ok) {
    return failedCard(reading.error, reading.installed);
  }

  const group = reading.groups.find(isGeminiGroup);

  if (!group) {
    return failedCard("agy's /usage has no Gemini group.");
  }

  const gemini = windowsOf(group);

  if (Object.keys(gemini).length === 0) {
    return failedCard("agy's /usage has no Gemini windows.");
  }

  const windows: Record<string, QuotaProviderWindow> = {};

  for (const [key, window] of Object.entries(gemini)) {
    windows[`${GEMINI} (${key})`] = window;
  }

  otherWindows(windows, reading.groups);

  return { ok: true, configured: true, planLabel: 'Gemini models', usage: { windows } };
}
