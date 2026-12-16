import type { LocalizedText, Message, TranslationKey, Translator } from '../../openchamber/i18n/i18n.types.ts';
import type { HostClient } from '@openchamber/sdk';

/**
 * CLI output stays verbatim. The frame resolves its own messages at render time so errors
 * and action results already on screen follow a language change.
 */
export type FrameMessage = Message;

/**
 * Only static notification titles may leave the frame.
 */
export type NotificationTitle = LocalizedText<Extract<TranslationKey, `notifications.${string}`>>;

/**
 * A frame's own host, never shared across machines or installations.
 */
export type LocaleHost = Partial<Pick<HostClient, 'notify'>> & Pick<HostClient, 'onLocale'>;

/**
 * Reactive copy and optional notifications for the current frame.
 */
export type FrameLocale = {
  /**
   * Supported date and label language, read reactively by quota meters.
   */
  readonly language: string;
  /**
   * Notifies once per completed action. A refusal never changes the action result.
   *
   * @param title Selects a static notification in the language active at delivery.
   *
   * @example
   * ```ts
   * notify(MAINTENANCE_COMPLETED);
   * ```
   */
  readonly notify: (title: NotificationTitle) => void;
  /**
   * Looks up a label under the current locale. Can be called repeatedly in JSX.
   *
   * @param key Dotted message path.
   * @param values Optional interpolation values.
   *
   * @example
   * ```ts
   * const label = t('common.refresh');
   * ```
   *
   * @returns Localized copy or the English fallback.
   */
  readonly t: Translator;
};
