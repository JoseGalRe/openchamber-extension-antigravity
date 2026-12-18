import type { HostClient } from '@openchamber/sdk';
import type { Accessor } from 'solid-js';

/**
 * Device-local JSON operations used for the panel's disclosure controls.
 */
export type SectionStorage = Pick<HostClient['storage'], 'get' | 'set'>;

/**
 * Shared by all tabs of one panel, including hosts without device storage.
 */
export type SectionPreferences = {
  /**
   * Whether the device could not read or save a preference.
   */
  readonly failed: Accessor<boolean>;
  /**
   * Reads the latest in-memory choice, falling back to the section default.
   *
   * @param id Stable section identifier.
   *
   * @example const folded = preferences.get('account.session');
   *
   * @returns The choice, or undefined before the first read or click.
   */
  readonly get: (id: string) => boolean | undefined;
  /**
   * Tracks device storage availability for the lifetime of a mounted section.
   *
   * @param id Stable section identifier.
   *
   * @example preferences.load('account.session');
   */
  readonly load: (id: string) => void;
  /**
   * Records a user toggle before requesting persistence.
   *
   * @param id Stable section identifier.
   * @param collapsed Whether the section is folded.
   *
   * @example preferences.set('account.session', true);
   */
  readonly set: (id: string, collapsed: boolean) => void;
};
