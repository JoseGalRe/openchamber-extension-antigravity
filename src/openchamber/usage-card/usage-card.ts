import { QUOTA_PROVIDER_ERROR_MESSAGE_MAX, QUOTA_PROVIDER_MODELS_MAX, QUOTA_PROVIDER_NAME_MAX } from '@openchamber/sdk';

import type { UsageBucket, UsageGroup, UsageReading } from '../../agy/usage/usage.types.ts';
import type { UsageCardWindow } from './usage-card.types.ts';
import type { QuotaProviderUsage, QuotaProviderUsageData, QuotaProviderWindow } from '@openchamber/sdk';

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
 * The name the card gives the windows of the Model groups other than Gemini.
 */
const OTHERS = 'Others';

function toWindow(bucket: UsageBucket, seconds: number): QuotaProviderWindow {
  const used = Math.min(100, Math.max(0, (1 - bucket.remaining_fraction) * 100));
  const reset = Date.parse(bucket.reset_time ?? '');

  return {
    usedPercent: Math.round(used * 10) / 10,
    windowSeconds: seconds,
    resetAt: Number.isFinite(reset) && reset > 0 ? reset : null,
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
 * The other Model groups `/usage` lists (Claude and GPT), one entry per window: OpenChamber shows a model's first
 * window only, so each window is its own entry, named `Others` and the window. A second group with the same window
 * keeps its own name, so neither is lost.
 */
function otherGroups(groups: readonly UsageGroup[]): NonNullable<QuotaProviderUsage['models']> {
  const models: NonNullable<QuotaProviderUsage['models']> = {};

  for (const group of groups) {
    if (isGeminiGroup(group)) {
      continue;
    }

    for (const [key, window] of Object.entries(windowsOf(group))) {
      const others = `${OTHERS} (${key})`;
      const name = (Object.hasOwn(models, others) ? `${group.name} (${key})` : others).slice(0, QUOTA_PROVIDER_NAME_MAX);

      if (Object.keys(models).length < QUOTA_PROVIDER_MODELS_MAX) {
        models[name] = { windows: { [key]: window } };
      }
    }
  }

  return models;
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
 * The Usage card for a reading: the Gemini Model group's 5-hour and weekly windows as the card's windows, and each other
 * group `/usage` lists (Claude and GPT, for the plugin's `"models": "all"`) under the card's model quotas, as `Others`. A window not
 * used yet has no reset.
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

  const windows = windowsOf(group);

  if (Object.keys(windows).length === 0) {
    return failedCard("agy's /usage has no Gemini windows.");
  }

  const models = otherGroups(reading.groups);
  const usage: QuotaProviderUsage = Object.keys(models).length > 0 ? { windows, models } : { windows };

  return { ok: true, configured: true, planLabel: 'Gemini models', usage };
}
