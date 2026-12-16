import { t } from './i18n.ts';

import type { LocalizedText } from './i18n.types.ts';

/**
 * Known daemon states. Other values are CLI diagnostics, such as a missing user bus.
 */
export const DAEMON_STATES: ReadonlyMap<string, LocalizedText> = new Map<string, LocalizedText>([
  ['activating', t('remote-control.state.activating')],
  ['active', t('remote-control.state.active')],
  ['deactivating', t('remote-control.state.deactivating')],
  ['failed', t('remote-control.state.failed')],
  ['inactive', t('remote-control.state.inactive')],
  ['maintenance', t('remote-control.state.maintenance')],
  ['reloading', t('remote-control.state.reloading')],
  ['running', t('remote-control.state.running')],
  ['stopped', t('remote-control.state.stopped')],
  ['unavailable', t('common.unavailable')],
  ['unknown', t('remote-control.state.unknown')],
]);

/**
 * Bucket id, display label and duration in seconds, in display order across all three surfaces.
 */
export const QUOTA_WINDOWS: readonly (readonly [string, LocalizedText, number])[] = [
  ['5h', t('quota.short-window'), 5 * 3600],
  ['weekly', t('quota.weekly'), 7 * 24 * 3600],
];
