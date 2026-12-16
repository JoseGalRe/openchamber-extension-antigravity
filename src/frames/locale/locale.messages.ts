import { LOGIN_CODE_MAX } from '../../agy/login-code/login-code.ts';
import { t } from '../../openchamber/i18n/i18n.ts';

import type { LocalizedText } from '../../openchamber/i18n/i18n.types.ts';
import type { ServiceFailure } from '../service-client/service-client.types.ts';
import type { ActionFeedback } from '../ui/ui.types.ts';
import type { NotificationTitle } from './locale.types.ts';

export const OPEN_REFUSED: ActionFeedback = { ok: false, text: t('links.https-only') };
export const OPEN_FAILED: ActionFeedback = { ok: false, text: t('links.open-failed') };
export const COPIED: ActionFeedback = { ok: true, text: t('account.sign-in.copied') };
export const COPY_FAILED: ActionFeedback = { ok: false, text: t('links.copy-failed') };
export const PANEL_FAILED: ActionFeedback = { ok: false, text: t('links.panel-failed') };

export const SIGNED_IN: ActionFeedback = { ok: true, text: t('account.sign-in.success') };
export const SIGN_IN_STOPPED: ActionFeedback = { ok: false, text: t('account.sign-in.stopped') };
export const SIGN_IN_TIMEOUT: ActionFeedback = { ok: false, text: t('account.sign-in.timeout') };
export const MISSING_CODE: ActionFeedback = { ok: false, text: t('account.sign-in.missing-code') };

export const INVALID_CODE: ActionFeedback = { ok: false, text: t('account.sign-in.invalid-code', { limit: LOGIN_CODE_MAX }) };

export const MISSING_FIELDS: ActionFeedback = { ok: false, text: t('tools.servers.missing-fields') };
export const MISSING_TARGET: ActionFeedback = { ok: false, text: t('tools.plugins.missing-target') };

export const SIGN_IN_FAILED: NotificationTitle = t('notifications.sign-in-failed');
export const UPDATE_COMPLETED: NotificationTitle = t('notifications.update-completed');
export const UPDATE_FAILED: NotificationTitle = t('notifications.update-failed');
export const MAINTENANCE_COMPLETED: NotificationTitle = t('notifications.maintenance-completed');
export const MAINTENANCE_FAILED: NotificationTitle = t('notifications.maintenance-failed');

export const SIGNED_OUT_MESSAGES: readonly LocalizedText[] = [
  t('account.signed-out-summary'),
  t('account.not-signed-in'),
];

export const FAILURE_MESSAGES: Readonly<Record<ServiceFailure, LocalizedText>> = {
  'bad-answer': t('service.bad-answer'),
  'cancelled': t('service.cancelled'),
  'job-lost': t('service.job-lost'),
  'needs-approval': t('service.needs-approval'),
  'paused': t('service.paused'),
  'refused': t('service.refused'),
  'service-failed': t('service.service-failed'),
  'still-running': t('service.still-running'),
  'unreachable': t('service.unreachable'),
};
