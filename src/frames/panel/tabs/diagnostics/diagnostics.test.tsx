import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { flush, getByRole, mountView } from 'frames/testing/testing.ts';
import { makeFailingApi, ready } from 'tests/fixtures/tabs.ts';

import { DiagnosticsTab } from './diagnostics.tsx';

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('DiagnosticsTab', () => {
  it('asks before updating agy, reports a failed update, and handles a missing CLI', async () => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const view = mountView(() => (
      <DiagnosticsTab
        api={api}
        diagnostics={ready({
          agyVersion: null,
          binaryPath: null,
          bundledPluginVersion: '0.13.1',
          changelogNotes: [],
          extensionVersion: '0.9.0',
          globalPlugin: { hasDuplicate: true, location: null },
          installed: true,
        })}
        onRefresh={onRefresh}
        services={{ status: 'loading' }}
        update={{ status: 'loading' }}
      />
    ));

    expect(view.root.textContent).toContain('OpenCode global config');
    expect(view.root.textContent).toContain('Release notes are unavailable');

    getByRole(view.root, 'button', 'Update agy').click();

    await flush();

    getByRole(view.root, 'button', 'Cancel').click();

    await flush();

    expect(api.runUpdate).not.toHaveBeenCalled();

    getByRole(view.root, 'button', 'Update agy').click();

    await flush();

    getByRole(view.root, 'button', 'Update').click();

    await flush();

    expect(getByRole(view.root, 'alert', 'Error: update failed')).toBeTruthy();
    expect(onRefresh).not.toHaveBeenCalled();

    view.dispose();

    const failed = mountView(() => (
      <DiagnosticsTab
        api={api}
        diagnostics={{ error: 'diag down', status: 'error' }}
        onRefresh={onRefresh}
        services={{ status: 'loading' }}
        update={{ status: 'loading' }}
      />
    ));

    expect(failed.root.textContent).toContain('Diagnostics unavailable');

    failed.dispose();
  });
});
