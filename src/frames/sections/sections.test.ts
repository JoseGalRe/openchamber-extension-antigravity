import { createRoot, createSignal } from 'solid-js';
import { describe, expect, it, vi } from 'vite-plus/test';

import { deferred, flush } from '../testing/testing.ts';

import { createSectionPreferences } from './sections.ts';

import type { SectionStorage } from './sections.types.ts';

describe('section preferences', () => {
  it('syncs once when storage arrives and only saves the section toggled afterwards', async () => {
    const [storage, setStorage] = createSignal<SectionStorage>();
    const get = vi.fn<SectionStorage['get']>().mockResolvedValue(false);
    const set = vi.fn<SectionStorage['set']>().mockResolvedValue(undefined);
    const warn = vi.spyOn(console, 'warn');

    const { dispose, preferences } = createRoot((stop) => ({
      dispose: stop,
      preferences: createSectionPreferences(storage),
    }));

    try {
      preferences.load('account.session');
      preferences.set('account.session', true);

      await flush();

      setStorage({ get, set });

      await flush();

      expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('[STRICT_READ_UNTRACKED]'));
      expect(set).toHaveBeenCalledExactlyOnceWith('sections.v1.account.session', true, { scope: 'device' });
      expect(get).not.toHaveBeenCalled();

      preferences.load('tools.plugins');

      await flush();

      expect(preferences.get('tools.plugins')).toBe(false);
      preferences.set('tools.plugins', true);

      await flush();

      expect(get).toHaveBeenCalledTimes(1);
      expect(set).toHaveBeenCalledTimes(2);
      expect(set).toHaveBeenLastCalledWith('sections.v1.tools.plugins', true, { scope: 'device' });
    } finally {
      warn.mockRestore();

      dispose();
    }
  });

  it('shares a pending read across mounts and keeps a newer choice for the same section', async () => {
    const read = deferred<boolean>();

    const storage = {
      get: vi.fn<SectionStorage['get']>().mockReturnValue(read.promise),
      set: vi.fn<SectionStorage['set']>().mockResolvedValue(undefined),
    };

    const { dispose, preferences } = createRoot((stop) => ({
      dispose: stop,
      preferences: createSectionPreferences(() => storage),
    }));

    try {
      await flush();

      preferences.load('tools.plugins');
      preferences.load('tools.plugins');
      expect(storage.get).toHaveBeenCalledExactlyOnceWith('sections.v1.tools.plugins', { scope: 'device' });

      preferences.set('tools.plugins', false);
      read.resolve(true);

      await flush();

      expect(preferences.get('tools.plugins')).toBe(false);
      expect(storage.set).toHaveBeenCalledExactlyOnceWith('sections.v1.tools.plugins', false, { scope: 'device' });
    } finally {
      dispose();
    }
  });
});
