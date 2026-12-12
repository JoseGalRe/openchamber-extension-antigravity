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
    seconds: 5 * 3600,
    window: '5h',
  },
  {
    key: 'weekly',
    seconds: 7 * 24 * 3600,
    window: 'weekly',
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

function toWindow(bucket: UsageBucket, seconds: number): QuotaProviderWindow {
  const used = Math.min(100, Math.max(0, (1 - bucket.remaining_fraction) * 100));
  const reset = Date.parse(bucket.reset_time ?? '');
  const resetAt = Number.isFinite(reset) && reset > 0 ? reset : null;

  return {
    resetAt,
    usedPercent: Math.round(used * 10) / 10,
    windowSeconds: seconds,
  };
}

function isGeminiGroup(group: UsageGroup): boolean {
  for (const bucket of group.buckets) {
    if (bucket.id.startsWith('gemini-')) {
      return true;
    }
  }

  return false;
}

function windowsOf(group: UsageGroup): Record<string, QuotaProviderWindow> {
  const windows: Record<string, QuotaProviderWindow> = {};

  for (const { key, seconds, window } of WINDOWS) {
    for (const bucket of group.buckets) {
      if (bucket.window === window) {
        windows[key] = toWindow(bucket, seconds);

        break;
      }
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
 *
 * @returns The updated windows map.
 */
function otherWindows(
  windows: Record<string, QuotaProviderWindow>,
  groups: readonly UsageGroup[],
): Record<string, QuotaProviderWindow> {
  for (const group of groups) {
    if (isGeminiGroup(group)) {
      continue;
    }

    const entries = Object.entries(windowsOf(group));

    for (const [key, window] of entries) {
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
  return { configured, error: error.slice(0, QUOTA_PROVIDER_ERROR_MESSAGE_MAX), ok: false, usage: null };
}

/**
 * The Usage card for a reading: the Gemini Model group's 5-hour and weekly windows as the card's windows, named
 * `Gemini` and the window, and each other group `/usage` lists (Claude and GPT, for the plugin's `"models": "all"`)
 * as windows of their own, named `Others` and the window. A window with no usage yet shows `0%`, and has no reset
 * until `agy` starts it.
 *
 * @param reading What the usage read found out.
 *
 * @returns The card, as a built-in usage provider answers it.
 */
export function usageCard(reading: UsageReading): QuotaProviderUsageData {
  if (!reading.ok) {
    return failedCard(reading.error, reading.installed);
  }

  let group: undefined | UsageGroup;

  for (const candidate of reading.groups) {
    if (isGeminiGroup(candidate)) {
      group = candidate;

      break;
    }
  }

  if (!group) {
    return failedCard(`agy's /usage has no Gemini group.`);
  }

  const gemini = windowsOf(group);

  if (Object.keys(gemini).length === 0) {
    return failedCard(`agy's /usage has no Gemini windows.`);
  }

  const windows: Record<string, QuotaProviderWindow> = {};

  for (const [key, window] of Object.entries(gemini)) {
    windows[`${GEMINI} (${key})`] = window;
  }

  otherWindows(windows, reading.groups);

  return {
    configured: true,
    ok: true,
    planLabel: 'Gemini models',
    usage: { windows },
  };
}
