import { createSignal } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { t } from 'openchamber/i18n/i18n.ts';

import {
  chooseOption,
  deferred,
  flush,
  getByLabelText,
  getByRole,
  mountView,
  queryAllByRole,
  typeInto,
} from '../testing/testing.ts';

import { Panel } from './panel.tsx';

import type { SectionStorage } from '../sections/sections.types.ts';
import type { MountedView } from '../testing/testing.types.ts';
import type { PanelHost } from './panel.types.ts';
import type { GuestRequest, GuestRequestResult } from '@openchamber/sdk';
import type { Mock } from 'vite-plus/test';

const DEFERRED = {
  messages: 'deferred',
};

function ok(body: unknown): GuestRequestResult {
  return { body: JSON.stringify(body), status: 200 };
}

function refused(message: string): GuestRequestResult {
  return { body: JSON.stringify({ message }), status: 500 };
}

function accountBody(
  isSignedIn: boolean,
  login: unknown = null,
  upgradeUri = 'https://antigravity.google/g1-upgrade',
) {
  return {
    auth: isSignedIn
      ? { account: 'dev@example.com', method: 'Google OAuth', signedIn: true, summary: 'Signed in' }
      : { signedIn: false, summary: 'Not signed in.' },
    binaryPath: '/bin/agy',
    credits: isSignedIn ? { remainingCredits: 25, upgradeUri } : null,
    installed: true,
    login,
    usage: {
      groups: [
        {
          buckets: [
            { id: 'gemini-5h', remaining_fraction: 0.75, reset_time: '2026-12-11T20:00:00Z', window: '5h' },
            { id: 'gemini-weekly', remaining_fraction: 0.9, window: 'weekly' },
          ],
          name: 'Gemini Models',
        },
      ],
      ok: true,
    },
  };
}

/**
 * A conversation id as `agy conversations list` prints it (a UUID), which the service's id check accepts.
 */
const CONVERSATION_ID = '8f14e45f-ceea-467a-9d6b-2c1f0e5a7b31';

function conversationsBody(title: string): unknown {
  return {
    items: [{ id: CONVERSATION_ID, modified: '2026-12-08 16:57', size: '29.7 MB', status: 'idle', title }],
    totalCount: 1,
    totalSize: '29.7 MB',
  };
}

/**
 * A pre-compact backup id, a conversation UUID as `agy` lists it.
 */
const BACKUP_ID = '1b4e28ba-2fa1-41d2-883f-0016d3cca427';

const NO_BACKUPS = { count: 0, items: [], totalSize: '0 B' };

const STATIC: Readonly<Record<string, () => GuestRequestResult>> = {
  '/conversations/backups': () => {
    return ok(NO_BACKUPS);
  },
  '/diagnostics': () => {
    return ok({
      agyVersion: '1.5.29',
      binaryPath: '/bin/agy',
      bundledPluginVersion: '0.13.1',
      changelogNotes: ['Improved speed'],
      extensionVersion: '0.9.0',
      globalPlugin: { hasDuplicate: true, location: '/home/dev/.config/opencode/opencode.json' },
      installed: true,
    });
  },
  '/mcp': () => {
    return ok({ items: [{ detail: 'stdio · enabled', enabled: true, name: 'fs' }] });
  },
  '/models': () => {
    return ok({
      items: [
        { id: 'gemini-4-neon', name: 'Gemini 4 Neon' },
        { id: 'claude-opus', name: 'Claude Opus' },
      ],
    });
  },
  '/plugins': () => {
    return ok({ items: [{ description: 'Helper', enabled: true, name: 'demo', version: '1.0.0' }] });
  },
  '/remote-control': () => {
    return ok({ active: false, instanceName: 'dev-host', logHint: 'journalctl --user', rawStatus: 'inactive' });
  },
  '/services': () => ok({
    machine: 'dev-host',
    server: 'inactive',
    serverVersion: null,
    turns: null,
  }),
  '/updates': () => ok({ available: false, installed: '1.5.29', published: '1.5.29' }),
};

/**
 * A stand-in for the local service: `routes` answers by path (and may hold an answer back), everything else answers
 * from fixtures, and POSTs without a route succeed.
 *
 * @param routes Answers by path.
 *
 * @returns The `serviceRequest` mock.
 */
function makeService(
  routes: Readonly<Record<string, (request: GuestRequest) => GuestRequestResult | Promise<GuestRequestResult>>>,
): Mock<PanelHost['serviceRequest']> {
  function answer(request: GuestRequest): Promise<GuestRequestResult> {
    const path = request.path.split('?', 1)[0] ?? request.path;
    const route = Object.hasOwn(routes, path) ? routes[path] : undefined;

    if (route) {
      return Promise.resolve(route(request));
    }

    const fixture = request.method === 'GET' && Object.hasOwn(STATIC, path) ? STATIC[path] : undefined;

    return Promise.resolve(fixture ? fixture() : ok({ message: 'Action completed.', ok: true }));
  }

  return vi.fn<PanelHost['serviceRequest']>(answer);
}

function makeHost(serviceRequest: PanelHost['serviceRequest']): PanelHost {
  return {
    openUrl: vi.fn<PanelHost['openUrl']>(() => Promise.resolve()),
    serviceRequest,
    writeClipboard: vi.fn<PanelHost['writeClipboard']>(() => Promise.resolve()),
  };
}

function mount(host: PanelHost): MountedView {
  return mountView(() => <Panel host={host} />);
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('Panel', () => {
  it('remembers folded sections per device across tab changes, language changes and panel reloads', async () => {
    const onLocale = vi.fn<NonNullable<PanelHost['onLocale']>>();
    const host = { ...makeHost(makeService({ '/account': () => ok(accountBody(true)) })), onLocale };
    const values = new Map<string, boolean>();

    const storage = {
      get: vi.fn<SectionStorage['get']>((key) => Promise.resolve(values.get(key))),
      set: vi.fn<SectionStorage['set']>((key, value) => {
        values.set(key, value === true);

        return Promise.resolve();
      }),
    };

    const view = mountView(() => <Panel host={host} storage={storage} />);

    await flush();

    getByRole(view.root, 'button', 'Session').click();

    await flush();

    expect(storage.set).toHaveBeenCalledWith('sections.v1.account.session', true, { scope: 'device' });
    getByRole(view.root, 'tab', 'Tools').click();

    await flush();

    getByRole(view.root, 'button', 'Plugins').click();

    await flush();

    expect(storage.set).toHaveBeenCalledWith('sections.v1.tools.plugins', false, { scope: 'device' });
    getByRole(view.root, 'tab', 'Account').click();

    await flush();

    onLocale.mock.calls[0]?.[0]('es');

    await flush();

    expect(getByRole(view.root, 'button', 'Sesión').getAttribute('aria-expanded')).toBe('false');

    view.dispose();

    const next = mountView(() => <Panel host={host} storage={storage} />);

    await flush();

    expect(getByRole(next.root, 'button', 'Session').getAttribute('aria-expanded')).toBe('false');
    getByRole(next.root, 'tab', 'Tools').click();

    await flush();

    expect(getByRole(next.root, 'button', 'Plugins').getAttribute('aria-expanded')).toBe('true');
    expect(storage.get).toHaveBeenCalledWith('sections.v1.tools.plugins', { scope: 'device' });
    expect(storage.set).toHaveBeenCalledTimes(2);

    next.dispose();
  });

  it('keeps the last toggle through late device readiness, racing reads and failed writes', async () => {
    const [storage, setStorage] = createSignal<SectionStorage>();
    const host = makeHost(makeService({ '/account': () => ok(accountBody(true)) }));
    const read = deferred<boolean>();
    const write = deferred<void>();
    const get = vi.fn<SectionStorage['get']>().mockReturnValue(read.promise);
    const set = vi.fn<SectionStorage['set']>().mockReturnValueOnce(write.promise).mockRejectedValue(new Error('storage'));
    const view = mountView(() => <Panel host={host} storage={storage()} />);

    await flush();

    const session = getByRole(view.root, 'button', 'Session');

    session.click();

    await flush();

    setStorage({ get, set });

    await flush();

    expect(set).toHaveBeenCalledWith('sections.v1.account.session', true, { scope: 'device' });

    session.click();

    await flush();

    expect(set).toHaveBeenCalledTimes(1);

    write.resolve();

    await flush();

    expect(set).toHaveBeenLastCalledWith('sections.v1.account.session', false, { scope: 'device' });
    expect(view.root.textContent).toContain('Could not read or save section preferences');

    const quota = getByRole(view.root, 'button', 'Quota & Credits');

    quota.click();

    await flush();

    read.resolve(false);

    await flush();

    expect(quota.getAttribute('aria-expanded')).toBe('false');

    view.dispose();
  });

  it('does not schedule more preference writes or report a storage failure after disposal', async () => {
    const write = Promise.withResolvers<void>();
    const host = makeHost(makeService({ '/account': () => ok(accountBody(true)) }));

    const storage = {
      get: vi.fn<SectionStorage['get']>().mockResolvedValue(undefined),
      set: vi.fn<SectionStorage['set']>().mockReturnValue(write.promise),
    };

    const { dispose, root } = mountView(() => <Panel host={host} storage={storage} />);

    await flush();

    getByRole(root, 'button', 'Session').click();

    await flush();

    getByRole(root, 'button', 'Session').click();

    await flush();

    dispose();

    write.reject(new Error('closed'));

    await flush();

    expect(storage.set).toHaveBeenCalledTimes(1);
    expect(root.textContent).toBe('');
  });

  it('opens only HTTPS links in CLI text through the host and reports a rejected open', async () => {
    const host = makeHost(makeService({
      '/account': () => ok(accountBody(true)),
      '/mcp': () => ok({
        items: [{ detail: 'See https://mcp.example/api. Skip http://localhost:9999', enabled: true, name: 'demo' }],
      }),
      '/plugins': () => ok({ items: [{ description: 'See https://docs.example/help', enabled: true, name: 'demo' }] }),
    }));

    const { dispose, root } = mount(host);

    await flush();

    getByRole(root, 'tab', 'Tools').click();

    await flush();

    expect(queryAllByRole(root, 'button', 'http://localhost:9999')).toHaveLength(0);
    getByRole(root, 'button', 'https://mcp.example/api').click();

    await flush();

    expect(host.openUrl).toHaveBeenCalledExactlyOnceWith('https://mcp.example/api');
    getByRole(root, 'button', 'Plugins').click();

    await flush();

    vi.mocked(host.openUrl).mockRejectedValueOnce(new Error('blocked'));
    getByRole(root, 'button', 'https://docs.example/help').click();

    await flush();

    expect(root.textContent).toContain('OpenChamber could not open the link.');

    const opening = Promise.withResolvers<void>();

    vi.mocked(host.openUrl).mockReturnValueOnce(opening.promise);
    getByRole(root, 'button', 'https://docs.example/help').click();

    dispose();

    opening.reject(new Error('closed'));

    await flush();

    expect(root.textContent).toBe('');
  });

  it('checks on mount, reviews a newer version without installing it and stops checking after disposal', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });

    const serviceRequest = makeService({
      '/account': () => ok(accountBody(true)),
      '/updates': () => ok({ available: true, installed: '1.5.32', published: '1.6.0' }),
    });

    const { dispose, root } = mount(makeHost(serviceRequest));

    await flush();

    expect(root.textContent).toContain('New release: agy 1.6.0. Installed: 1.5.32.');
    getByRole(root, 'tab', 'Services').click();

    await flush();

    getByRole(root, 'button', 'Review update').click();

    await flush();

    expect(root.textContent).toContain('CLI capabilities');
    expect(root.textContent).toContain('1.5.32');
    expect(root.textContent).toContain('New release: agy 1.6.0.');
    expect(serviceRequest.mock.calls.some(([request]) => request.method === 'POST')).toBe(false);

    const count = serviceRequest.mock.calls.length;

    await vi.advanceTimersByTimeAsync(300_000);
    expect(serviceRequest).toHaveBeenCalledTimes(count + 1);

    dispose();

    await vi.advanceTimersByTimeAsync(300_000);
    expect(serviceRequest).toHaveBeenCalledTimes(count + 1);
  });

  it('does not report an unknown release as current or advertise missing CLI capabilities', async () => {
    const { dispose, root } = mount(makeHost(makeService({
      '/account': () => ok(accountBody(true)),
      '/services': () => ok({
        machine: 'old',
        server: 'unsupported',
        serverVersion: null,
        turns: null,
      }),
      '/updates': () => ok({ available: false, installed: '1.5.32', published: null }),
    })));

    await flush();

    getByRole(root, 'tab', 'Services').click();

    await flush();

    expect(root.textContent).not.toContain('Shared server');
    getByRole(root, 'tab', 'Diagnostics').click();

    await flush();

    expect(root.textContent).toContain('Could not verify the latest release on GitHub.');
    expect(root.textContent).toContain('Not supported by this CLI');

    dispose();
  });

  it('keeps Remote Control and diagnostics usable if service discovery fails or status is unknown', async () => {
    const services = vi.fn<() => GuestRequestResult>()
      .mockReturnValueOnce(ok({
        machine: 'dev-host',
        server: 'unknown',
        serverVersion: null,
        turns: null,
      }))
      .mockReturnValue(refused('Discovery failed'));

    const { dispose, root } = mount(makeHost(makeService({
      '/account': () => ok(accountBody(true)),
      '/services': services,
    })));

    await flush();

    getByRole(root, 'tab', 'Services').click();

    await flush();

    expect(root.textContent).toContain('Could not read CLI services.');
    expect(queryAllByRole(root, 'button', 'Start server')).toHaveLength(0);
    getByRole(root, 'button', 'Refresh').click();

    await flush();

    expect(root.textContent).toContain('Discovery failed');
    expect(getByRole(root, 'button', 'Remote Control')).toBeTruthy();
    getByRole(root, 'tab', 'Diagnostics').click();

    await flush();

    expect(root.textContent).toContain('Discovery failed');
    expect(root.textContent).toContain('CLI updates');

    dispose();
  });

  it('confirms start, restart and stop, refreshes state and ignores actions after the panel closes', async () => {
    const pending = deferred<GuestRequestResult>();

    let isActive = false;

    const serviceRequest = makeService({
      '/account': () => ok(accountBody(true)),
      '/services': () => ok({
        machine: 'dev-host',
        server: isActive ? 'active' : 'inactive',
        serverVersion: '1.6.0',
        turns: 0,
      }),
      '/services/server': (request) => {
        if (request.body === '{"action":"restart"}') {
          return refused('Server busy');
        }

        if (isActive) {
          return pending.promise;
        }

        isActive = true;

        return ok({ message: 'Server started.', ok: true });
      },
    });

    const { dispose, root } = mount(makeHost(serviceRequest));

    await flush();

    getByRole(root, 'tab', 'Services').click();

    await flush();

    expect(root.textContent).toContain('dev-host');

    getByRole(root, 'button', 'Start server').click();

    await flush();

    getByRole(getByRole(root, 'alert'), 'button', 'Cancel').click();

    await flush();

    expect(isActive).toBe(false);

    async function confirmServer(action: string): Promise<void> {
      getByRole(root, 'button', action).click();

      await flush();

      getByRole(getByRole(root, 'alert'), 'button', action).click();

      await flush();
    }

    await confirmServer('Start server');
    expect(root.textContent).toContain('Server started.');
    expect(root.textContent).toContain('Active turns');
    await confirmServer('Restart when idle');
    expect(root.textContent).toContain('Server busy');
    await confirmServer('Stop server');

    const calls = serviceRequest.mock.calls.length;

    dispose();

    pending.resolve(ok({ message: 'Stopped.', ok: true }));

    await flush();

    expect(serviceRequest).toHaveBeenCalledTimes(calls);
  });

  it('keeps account data, unknown windows and sign-in actions local to their host', async () => {
    const signedIn = accountBody(true);

    const primary = makeService({
      '/account': () => ok({
        ...signedIn,
        machine: 'workstation',
        usage: {
          groups: [{
            buckets: [{ id: 'gemini-weekly', window: 'weekly' }],
            name: 'Gemini',
          }],
          ok: true,
        },
      }),
    });

    const secondary = makeService({
      '/account': () => ok(accountBody(false)),
      '/login/start': () => ok({ message: 'Private CLI failure', state: 'failed' }),
    });

    const notify = vi.fn<NonNullable<PanelHost['notify']>>().mockResolvedValue({ delivered: true });
    const first = mount(makeHost(primary));
    const second = mount({ ...makeHost(secondary), notify });

    await flush();

    expect(first.root.textContent).toContain('dev@example.com');
    expect(first.root.textContent).toContain('workstation');
    expect(first.root.textContent).toContain('Unavailable');
    expect(queryAllByRole(first.root, 'progressbar')).toHaveLength(0);
    expect(second.root.textContent).not.toContain('dev@example.com');
    expect(second.root.textContent).not.toContain('workstation');

    getByRole(second.root, 'button', 'Sign in with Google').click();

    await flush();

    expect(primary).not.toHaveBeenCalledWith(expect.objectContaining({ path: '/login/start' }));
    expect(notify).toHaveBeenCalledExactlyOnceWith({ title: 'Antigravity: Sign-in failed' });

    first.dispose();

    second.dispose();
  });

  it('retranslates a cached quota failure and daemon error without another service call', async () => {
    const onLocale = vi.fn<NonNullable<PanelHost['onLocale']>>();
    const error = t('quota.command-failed', { detail: 'CLI: {{label}}', label: '/usage' });

    const serviceRequest = makeService({
      '/account': () => ok({ ...accountBody(true), usage: { error, installed: true, ok: false } }),
      '/remote-control': () => ok({
        active: false,
        instanceName: '',
        logHint: '',
        rawStatus: 'ENOENT',
      }),
    });

    const { dispose, root } = mount({ ...makeHost(serviceRequest), onLocale });

    await flush();

    expect(root.textContent).toContain('agy failed on /usage: CLI: {{label}}');
    onLocale.mock.calls[0]?.[0]('es');

    await flush();

    expect(root.textContent).toContain('Falló /usage en agy: CLI: {{label}}');
    onLocale.mock.calls[0]?.[0]('en');

    await flush();

    getByRole(root, 'tab', 'Services').click();

    await flush();

    expect(root.textContent).toContain('Could not read the daemon status: ENOENT');

    const calls = serviceRequest.mock.calls.length;

    onLocale.mock.calls[0]?.[0]('es');

    await flush();

    expect(root.textContent).toContain('No se pudo consultar el estado del servicio: ENOENT');
    expect(serviceRequest).toHaveBeenCalledTimes(calls);

    dispose();
  });

  it('shows a status command failure instead of the empty sign-out summary in the current language', async () => {
    const onLocale = vi.fn<NonNullable<PanelHost['onLocale']>>();
    const error = t('cli.timeout', { action: 'login --status' });

    const serviceRequest = makeService({
      '/account': () => ok({ ...accountBody(false), auth: { error, signedIn: false, summary: '' } }),
    });

    const { dispose, root } = mount({ ...makeHost(serviceRequest), onLocale });

    await flush();

    expect(root.textContent).toContain('agy login --status timed out.');

    onLocale.mock.calls[0]?.[0]('es');

    await flush();

    expect(root.textContent).toContain('Se agotó el tiempo de espera de agy login --status.');

    dispose();
  });

  it('retranslates visible errors and notifications while preserving literal CLI messages', async () => {
    const onLocale = vi.fn<NonNullable<PanelHost['onLocale']>>();
    const notify = vi.fn<NonNullable<PanelHost['notify']>>().mockResolvedValue({ delivered: true });

    const serviceRequest = makeService({
      '/account': () => ok(accountBody(false)),
      '/login/start': () => ok({ message: 'common.refresh', state: 'failed' }),
      '/remote-control': () => ok({}),
    });

    const { dispose, root } = mount({ ...makeHost(serviceRequest), notify, onLocale });

    await flush();

    getByRole(root, 'tab', 'Services').click();

    await flush();

    getByRole(root, 'button', 'Remote Control').click();

    await flush();

    expect(root.textContent).toContain('The local service answered with something unexpected.');

    const language = onLocale.mock.calls[0]?.[0];

    language?.('es');

    await flush();

    expect(root.textContent).toContain('El servicio local devolvió una respuesta inesperada.');

    getByRole(root, 'tab', 'Cuenta').click();

    await flush();

    getByRole(root, 'button', 'Iniciar sesión con Google').click();

    await flush();

    expect(getByRole(root, 'alert', 'Error: common.refresh')).toBeTruthy();
    expect(notify).toHaveBeenCalledExactlyOnceWith({ title: 'Antigravity: Error de inicio de sesión' });

    dispose();
  });

  it.each([
    ['activating', 'Activando'],
    ['active', 'Activo'],
    ['deactivating', 'Desactivando'],
    ['failed', 'Error'],
    ['inactive', 'Inactivo'],
    ['maintenance', 'En mantenimiento'],
    ['reloading', 'Recargando'],
    ['running', 'En ejecución'],
    ['stopped', 'Detenido'],
    ['unavailable', 'No disponible'],
    ['unknown', 'Desconocido'],
    ['CLI diagnostic', 'CLI diagnostic'],
  ])('renders daemon state %s in Spanish and preserves CLI diagnostics', async (rawStatus, label) => {
    const onLocale = vi.fn<NonNullable<PanelHost['onLocale']>>();

    const serviceRequest = makeService({
      '/account': () => ok({ ...accountBody(false), auth: { signedIn: false, summary: 'CLI unavailable on host' } }),
      '/remote-control': () => ok({ active: false, instanceName: '', logHint: '', rawStatus }),
    });

    const { dispose, root } = mount({ ...makeHost(serviceRequest), onLocale });

    onLocale.mock.calls[0]?.[0]('es');

    await flush();

    expect(root.textContent).toContain('CLI unavailable on host');
    expect(getByRole(root, 'button', 'Iniciar sesión con Google')).toBeTruthy();
    getByRole(root, 'tab', 'Servicios').click();

    await flush();

    expect(root.textContent).toContain(label);

    dispose();
  });

  it('keeps drafts and host ownership through live language changes and notification failures', async () => {
    const stop = vi.fn<() => void>();
    const notify = vi.fn<NonNullable<PanelHost['notify']>>().mockRejectedValue(new Error('disabled'));
    const serviceRequest = makeService({});

    const onLocale = vi.fn<NonNullable<PanelHost['onLocale']>>(() => stop);

    const { dispose, root } = mount({
      ...makeHost(serviceRequest),
      notify,
      onLocale,
    });

    await flush();

    getByRole(root, 'tab', 'Tools').click();

    await flush();

    getByRole(root, 'button', 'Plugins').click();

    await flush();

    await typeInto(getByLabelText(root, 'Plugin to install'), 'draft');

    const language = onLocale.mock.calls[0]?.[0];

    language?.('es');

    await flush();

    expect(getByRole(root, 'tab', 'Herramientas')).toBeTruthy();
    expect(getByRole(root, 'button', 'Actualizar')).toBeTruthy();
    expect(getByLabelText(root, 'Plugin que instalar').value).toBe('draft');
    expect(getByRole(root, 'button', 'Instalar')).toBeTruthy();

    language?.('en');

    await flush();

    getByRole(root, 'tab', 'Diagnostics').click();

    await flush();

    getByRole(root, 'button', 'Update agy').click();

    await flush();

    getByRole(root, 'button', 'Update').click();

    await flush();

    expect(notify).toHaveBeenCalledWith({ title: 'Antigravity: Update completed' });
    expect(getByRole(root, 'status', 'Done: Action completed.')).toBeTruthy();

    dispose();

    expect(stop).toHaveBeenCalledOnce();
  });

  it('signs in with the code, copies with writeClipboard, and signs out after an inline confirmation', async () => {
    let isSignedIn = false;
    let login: unknown = null;

    const serviceRequest = makeService({
      '/account': () => {
        return ok(accountBody(isSignedIn, login));
      },
      '/login/code': () => {
        isSignedIn = true;
        login = null;

        return ok({ state: 'succeeded' });
      },
      '/login/start': () => {
        login = { state: 'awaiting-code', url: 'https://accounts.google.com/auth' };

        return ok(login);
      },
      '/logout': () => {
        isSignedIn = false;

        return ok({ message: 'Signed out.', ok: true });
      },
      '/remote-control': () => ok({
        active: isSignedIn,
        instanceName: isSignedIn ? 'signed-in-host' : '',
        logHint: '',
        rawStatus: isSignedIn ? 'active' : 'inactive',
      }),
    });

    const host = makeHost(serviceRequest);
    const { dispose, root } = mount(host);

    await flush();

    expect(getByRole(root, 'button', 'Sign in with Google')).toBeTruthy();

    getByRole(root, 'button', 'Sign in with Google').click();

    await flush();

    expect(root.textContent).toContain('https://accounts.google.com/auth');
    getByRole(root, 'button', 'https://accounts.google.com/auth').click();

    await flush();

    expect(host.openUrl).toHaveBeenCalledExactlyOnceWith('https://accounts.google.com/auth');

    getByRole(root, 'button', 'Open sign-in URL').click();
    getByRole(root, 'button', 'Copy URL').click();

    await flush();

    expect(host.openUrl).toHaveBeenCalledWith('https://accounts.google.com/auth');
    expect(host.writeClipboard).toHaveBeenCalledWith('https://accounts.google.com/auth');
    expect(getByRole(root, 'status', 'Done: Sign-in URL copied.')).toBeTruthy();

    getByRole(root, 'button', 'Complete sign-in').click();

    await flush();

    expect(getByRole(root, 'alert', 'Error: Paste the authorization code from Google first.')).toBeTruthy();

    await typeInto(getByLabelText(root, 'Authorization code'), 'x'.repeat(513));
    getByRole(root, 'button', 'Complete sign-in').click();

    await flush();

    expect(getByRole(root, 'alert').textContent).toBe(
      'Error: The authorization code must be one line of at most 512 characters, without tabs or control characters.',
    );

    await typeInto(getByLabelText(root, 'Authorization code'), 'valid-code');
    getByRole(root, 'button', 'Complete sign-in').click();

    await flush();

    expect(serviceRequest).toHaveBeenCalledWith({
      body: '{"code":"valid-code"}',
      method: 'POST',
      path: '/login/code',
      query: DEFERRED,
    });

    expect(getByRole(root, 'status', 'Done: Signed in to Antigravity.')).toBeTruthy();
    expect(root.textContent).toContain('dev@example.com');
    expect(root.textContent).not.toContain('signed-in-host');
    expect(queryAllByRole(root, 'textbox', 'Authorization code')).toHaveLength(0);

    getByRole(root, 'button', 'Manage G1 credits').click();

    await flush();

    expect(host.openUrl).toHaveBeenCalledWith('https://antigravity.google/g1-upgrade');

    getByRole(root, 'tab', 'Services').click();

    await flush();

    getByRole(root, 'button', 'Remote Control').click();

    await flush();

    expect(root.textContent).toContain('signed-in-host');
    getByRole(root, 'tab', 'Account').click();

    await flush();

    getByRole(root, 'button', 'Sign out').click();

    await flush();

    const confirm = getByRole(root, 'alert');

    expect(confirm.textContent).toContain('Clear saved agy credentials');
    expect(document.activeElement).toBe(getByRole(confirm, 'button', 'Cancel'));
    getByRole(confirm, 'button', 'Cancel').click();

    await flush();

    expect(queryAllByRole(root, 'alert')).toHaveLength(0);

    getByRole(root, 'button', 'Sign out').click();

    await flush();

    getByRole(getByRole(root, 'alert'), 'button', 'Sign out').click();

    await flush();

    expect(getByRole(root, 'status', 'Done: Signed out.')).toBeTruthy();
    expect(root.textContent).not.toContain('signed-in-host');
    expect(getByRole(root, 'button', 'Sign in with Google')).toBeTruthy();

    dispose();
  });

  it('hides a cancelled sign-in even when the snapshot read before the cancel still shows it', async () => {
    let isAccountDown = false;
    let login: unknown = null;

    const serviceRequest = makeService({
      '/account': () => {
        return isAccountDown ? refused('Service down') : ok(accountBody(false, login));
      },
      '/login/cancel': () => {
        login = null;

        return ok({ ok: true });
      },
      '/login/start': () => {
        login = { state: 'awaiting-code', url: 'https://accounts.google.com/auth' };

        return ok(login);
      },
    });

    const { dispose, root } = mount(makeHost(serviceRequest));

    await flush();

    getByRole(root, 'button', 'Sign in with Google').click();

    await flush();

    // A refresh now brings a snapshot that carries the login too.
    getByRole(root, 'button', 'Refresh').click();

    await flush();

    expect(getByLabelText(root, 'Authorization code')).toBeTruthy();

    await typeInto(getByLabelText(root, 'Authorization code'), 'half-typed');
    getByRole(root, 'button', 'Cancel sign-in').click();

    await flush();

    expect(queryAllByRole(root, 'textbox', 'Authorization code')).toHaveLength(0);
    expect(root.textContent).not.toContain('https://accounts.google.com/auth');

    // Cancel again while the refresh after it fails: the old snapshot's login stays hidden.
    getByRole(root, 'button', 'Sign in with Google').click();

    await flush();

    getByRole(root, 'button', 'Refresh').click();

    await flush();

    isAccountDown = true;
    getByRole(root, 'button', 'Cancel sign-in').click();

    await flush();

    expect(queryAllByRole(root, 'textbox', 'Authorization code')).toHaveLength(0);
    expect(root.textContent).toContain('Service down');

    // The next snapshot read shows its own login.
    isAccountDown = false;
    login = { state: 'awaiting-code', url: 'https://accounts.google.com/other' };

    getByRole(root, 'button', 'Refresh').click();

    await flush();

    expect(root.textContent).toContain('https://accounts.google.com/other');

    dispose();
  });

  it('opens only https links and reports host failures', async () => {
    const onLocale = vi.fn<NonNullable<PanelHost['onLocale']>>();

    let login: unknown = { state: 'awaiting-code', url: 'http://accounts.example/auth' };

    const serviceRequest = makeService({
      '/account': () => ok(accountBody(false, login)),
    });

    const host = { ...makeHost(serviceRequest), onLocale };

    vi.mocked(host.writeClipboard).mockRejectedValueOnce(new Error('denied'));

    const { dispose, root } = mount(host);

    await flush();

    getByRole(root, 'button', 'Open sign-in URL').click();

    await flush();

    expect(host.openUrl).not.toHaveBeenCalled();
    expect(getByRole(root, 'alert', 'Error: Only https links can be opened.')).toBeTruthy();

    const language = onLocale.mock.calls[0]?.[0];

    language?.('es');

    const other = mount(makeHost(makeService({ '/account': () => ok(accountBody(false, login)) })));

    await flush();

    getByRole(other.root, 'button', 'Open sign-in URL').click();

    await flush();

    expect(getByRole(other.root, 'alert', 'Error: Only https links can be opened.')).toBeTruthy();
    expect(getByRole(root, 'alert', 'Error: Solo se admiten enlaces https.')).toBeTruthy();

    other.dispose();

    language?.('en');

    await flush();

    getByRole(root, 'button', 'Copy URL').click();

    await flush();

    expect(getByRole(root, 'alert', 'Error: OpenChamber could not copy the sign-in URL.')).toBeTruthy();

    login = { state: 'awaiting-code', url: 'https://accounts.google.com/auth' };
    vi.mocked(host.openUrl).mockRejectedValueOnce(new Error('blocked'));
    getByRole(root, 'button', 'Refresh').click();

    await flush();

    getByRole(root, 'button', 'Open sign-in URL').click();

    await flush();

    expect(host.openUrl).toHaveBeenCalledWith('https://accounts.google.com/auth');
    expect(getByRole(root, 'alert', 'Error: OpenChamber could not open the link.')).toBeTruthy();

    dispose();

    const unsafe = mount(makeHost(makeService({ '/account': () => ok(accountBody(true, null, 'javascript:alert(1)')) })));

    await flush();

    expect(unsafe.root.textContent).toContain('25');
    expect(queryAllByRole(unsafe.root, 'button', 'Manage G1 credits')).toHaveLength(0);

    unsafe.dispose();
  });

  it('reads Remote Control in Services, acts on the daemon, and opens its instance', async () => {
    let isActive = true;

    const serviceRequest = makeService({
      '/account': () => ok(accountBody(true)),
      '/remote-control': (request) => {
        if (request.method === 'POST') {
          isActive = false;

          return ok({ message: 'Remote Control daemon stopped.', ok: true });
        }

        return ok({
          account: 'remote@example.com',
          active: isActive,
          instanceName: isActive ? 'agamotto-deep-aurora' : '',
          ...(isActive && { instanceUrl: 'https://antigravity.google.com' }),
          logHint: 'journalctl --user -u antigravity-cli-daemon.service',
          rawStatus: isActive ? 'active' : 'inactive',
        });
      },
    });

    const host = makeHost(serviceRequest);
    const { dispose, root } = mount(host);

    await flush();

    getByRole(root, 'tab', 'Services').click();

    await flush();

    getByRole(root, 'button', 'Remote Control').click();

    await flush();

    expect(serviceRequest).toHaveBeenCalledWith({ method: 'GET', path: '/remote-control', query: DEFERRED });
    expect(root.textContent).toContain('agamotto-deep-aurora');
    expect(root.textContent).toContain('remote@example.com');
    expect(root.textContent).not.toContain('journalctl');

    getByRole(root, 'button', 'Open in Antigravity').click();

    await flush();

    expect(host.openUrl).toHaveBeenCalledWith('https://antigravity.google.com');

    getByRole(root, 'button', 'Stop daemon').click();

    await flush();

    getByRole(getByRole(root, 'alert'), 'button', 'Stop daemon').click();

    await flush();

    expect(serviceRequest).toHaveBeenCalledWith({
      body: JSON.stringify({ action: 'stop' }),
      method: 'POST',
      path: '/remote-control',
      query: DEFERRED,
    });

    expect(serviceRequest).toHaveBeenCalledWith({ method: 'GET', path: '/remote-control?fresh=1', query: DEFERRED });
    expect(getByRole(root, 'status', 'Done: Remote Control daemon stopped.')).toBeTruthy();
    expect(getByRole(root, 'button', 'Start daemon')).toBeTruthy();
    expect(queryAllByRole(root, 'button', 'Open in Antigravity')).toHaveLength(0);

    // The daemon action reads only the daemon again, not the account.
    expect(serviceRequest.mock.calls.filter(([request]) => request.path.startsWith('/account'))).toHaveLength(1);

    getByRole(root, 'tab', 'Maintenance').click();

    await flush();

    expect(root.textContent).not.toContain('Remote Control');

    dispose();
  });

  it('updates missing titles in actions and open confirmations without translating a literal backup name', async () => {
    const onLocale = vi.fn<NonNullable<PanelHost['onLocale']>>();

    const serviceRequest = makeService({
      '/account': () => ok(accountBody(true)),
      '/conversations': () => ok(conversationsBody('')),
      '/conversations/backups': () => ok({
        count: 1,
        items: [{ id: BACKUP_ID, modified: '2026-11-02', size: '3.0 MB', title: 'maintenance.untitled' }],
        totalSize: '3.0 MB',
      }),
    });

    const { dispose, root } = mount({ ...makeHost(serviceRequest), onLocale });

    await flush();

    getByRole(root, 'tab', 'Maintenance').click();

    await flush();

    getByRole(root, 'button', 'Delete (untitled)').click();

    await flush();

    onLocale.mock.calls[0]?.[0]('es');

    await flush();

    expect(getByRole(root, 'alert').textContent).toContain('Eliminar "(sin título)" (29.7 MB)?');
    expect(getByRole(root, 'button', 'Compactar (sin título)')).toBeTruthy();
    expect(getByRole(root, 'button', 'Restaurar maintenance.untitled')).toBeTruthy();

    dispose();
  });

  it('ignores an older conversations answer that arrives after a newer sort', async () => {
    const bySize = deferred<GuestRequestResult>();

    const serviceRequest = makeService({
      '/conversations': (request) => (request.path.includes('sort=size') ? bySize.promise : ok(conversationsBody('Oldest Thread'))),
    });

    const { dispose, root } = mount(makeHost(serviceRequest));

    await flush();

    getByRole(root, 'tab', 'Maintenance').click();

    await flush();

    await chooseOption(root, 'Sort conversations', 'Oldest first');
    expect(root.textContent).toContain('Oldest Thread');

    bySize.resolve(ok(conversationsBody('Largest Thread')));

    await flush();

    expect(root.textContent).toContain('Oldest Thread');
    expect(root.textContent).not.toContain('Largest Thread');

    dispose();
  });

  it('keeps the refresh spinner until the last read in flight ends', async () => {
    const account = deferred<GuestRequestResult>();
    const diagnostics = deferred<GuestRequestResult>();

    const serviceRequest = makeService({
      '/account': () => account.promise,
      '/diagnostics': () => diagnostics.promise,
    });

    const { dispose, root } = mount(makeHost(serviceRequest));

    await flush();

    getByRole(root, 'tab', 'Diagnostics').click();

    await flush();

    expect(getByRole(root, 'button', 'Refresh').getAttribute('aria-busy')).toBe('true');

    diagnostics.resolve(refused('Diagnostics down'));

    await flush();

    expect(root.textContent).toContain('Diagnostics down');
    expect(getByRole(root, 'button', 'Refresh').getAttribute('aria-busy')).toBe('true');

    account.resolve(ok(accountBody(true)));

    await flush();

    expect(getByRole(root, 'button', 'Refresh').hasAttribute('aria-busy')).toBe(false);

    dispose();
  });

  it('runs Maintenance, Tools, and Diagnostics actions with item names and inline confirmations', async () => {
    const notify = vi.fn<NonNullable<PanelHost['notify']>>().mockResolvedValue({ delivered: true });

    const serviceRequest = makeService({
      '/account': () => ok(accountBody(true)),
      '/conversations': () => ok(conversationsBody('Large Thread')),
    });

    const { dispose, root } = mount({ ...makeHost(serviceRequest), notify });

    await flush();

    getByRole(root, 'tab', 'Maintenance').click();

    await flush();

    getByRole(root, 'button', 'Compact Large Thread').click();

    await flush();

    expect(notify).toHaveBeenCalledExactlyOnceWith({ title: 'Antigravity: Maintenance completed' });

    expect(serviceRequest).toHaveBeenCalledWith({
      body: JSON.stringify({ ids: [CONVERSATION_ID] }),
      method: 'POST',
      path: '/conversations/compact',
      query: DEFERRED,
    });

    getByRole(root, 'button', 'Delete Large Thread').click();

    await flush();

    // The question sits in the conversation's own row.
    const question = getByRole(root, 'alert');

    expect(question.textContent).toContain('Delete "Large Thread" (29.7 MB)?');
    expect(getByRole(root, 'button', 'Delete Large Thread').closest('.item-row')?.contains(question)).toBe(true);
    getByRole(question, 'button', 'Delete').click();

    await flush();

    expect(serviceRequest).toHaveBeenCalledWith({
      body: JSON.stringify({ ids: [CONVERSATION_ID] }),
      method: 'POST',
      path: '/conversations/clean',
      query: DEFERRED,
    });

    expect(getByRole(root, 'status', 'Done: Action completed.')).toBeTruthy();
    expect(queryAllByRole(root, 'button', 'Start daemon')).toHaveLength(0);

    await chooseOption(root, 'Sort conversations', 'Oldest first');

    expect(serviceRequest).toHaveBeenCalledWith({ method: 'GET', path: '/conversations?sort=age&limit=0', query: DEFERRED });

    getByRole(root, 'tab', 'Tools').click();

    await flush();

    getByRole(root, 'button', 'Plugins').click();
    getByRole(root, 'button', 'Available Models').click();

    await flush();

    expect(root.textContent).toContain('Gemini 4 Neon');
    expect(getByRole(root, 'switch', 'fs').getAttribute('aria-checked')).toBe('true');

    getByRole(root, 'button', 'MCP Servers').click();

    await flush();

    expect(queryAllByRole(root, 'button', 'Add server')).toHaveLength(0);
    getByRole(root, 'button', 'MCP Servers').click();

    await flush();

    getByRole(root, 'button', 'Add server').click();

    await flush();

    await typeInto(getByLabelText(root, 'Server name'), 'github');
    await typeInto(getByLabelText(root, 'Command'), 'npx');
    await typeInto(getByLabelText(root, 'Arguments (optional)'), ' -y  server-github ');

    getByRole(root, 'button', 'Save server').click();

    await flush();

    expect(serviceRequest).toHaveBeenCalledWith({
      body: '{"args":["-y","server-github"],"name":"github","target":"npx","type":"stdio"}',
      method: 'POST',
      path: '/mcp/add',
      query: DEFERRED,
    });

    expect(queryAllByRole(root, 'textbox', 'Server name')).toHaveLength(0);

    getByRole(root, 'button', 'Remove fs').click();

    await flush();

    getByRole(getByRole(root, 'alert'), 'button', 'Remove').click();

    await flush();

    await typeInto(getByLabelText(root, 'Plugin to install'), 'new-plugin');
    getByRole(root, 'button', 'Install').click();

    await flush();

    expect(getByLabelText(root, 'Plugin to install').value).toBe('');
    getByRole(root, 'button', 'Import from Claude').click();

    await flush();

    getByRole(root, 'button', 'Import from Gemini').click();

    await flush();

    getByRole(root, 'button', 'Uninstall demo').click();

    await flush();

    getByRole(getByRole(root, 'alert'), 'button', 'Uninstall').click();

    await flush();

    await typeInto(getByLabelText(root, 'Filter models', 'searchbox'), 'claude');

    await flush();

    expect(root.textContent).toContain('Claude Opus');
    expect(root.textContent).not.toContain('Gemini 4 Neon');

    getByRole(root, 'tab', 'Diagnostics').click();

    await flush();

    expect(root.textContent).toContain('1.5.29');
    expect(root.textContent).toContain('Duplicate OpenCode plugin detected');
    expect(root.textContent).toContain('Improved speed');

    getByRole(root, 'button', 'Update agy').click();

    await flush();

    expect(serviceRequest).not.toHaveBeenCalledWith(expect.objectContaining({ path: '/update' }));
    expect(root.textContent).toContain('Run agy update?');
    getByRole(root, 'button', 'Update').click();

    await flush();

    expect(serviceRequest).toHaveBeenCalledWith({ body: '{}', method: 'POST', path: '/update', query: DEFERRED });
    expect(getByRole(root, 'status', 'Done: Action completed.')).toBeTruthy();

    getByRole(root, 'tab', 'Account').click();

    await flush();

    expect(root.textContent).toContain('dev@example.com');

    dispose();
  });

  it('loads the pre-compact backups with the Maintenance tab and reads them again after a restore', async () => {
    const remaining = { id: '6ec0bd7f-11c0-43da-975e-2a8ad9ebae0b', modified: '2026-10-28', size: '2.0 MB', title: 'Billing' };

    let backups: unknown = {
      count: 2,
      items: [{ id: BACKUP_ID, modified: '2026-11-02', size: '3.0 MB', title: 'Refactor auth' }, remaining],
      totalSize: '5.0 MB',
    };

    const serviceRequest = makeService({
      '/account': () => ok(accountBody(true)),
      '/conversations': () => ok(conversationsBody('Large Thread')),
      '/conversations/backups': () => ok(backups),
      '/conversations/compact/undo': () => {
        backups = { count: 1, items: [remaining], totalSize: '2.0 MB' };

        return ok({ message: 'Restored 1 conversation.', ok: true });
      },
    });

    const { dispose, root } = mount(makeHost(serviceRequest));

    await flush();

    getByRole(root, 'tab', 'Maintenance').click();

    await flush();

    expect(serviceRequest).toHaveBeenCalledWith({ method: 'GET', path: '/conversations/backups', query: DEFERRED });
    expect(root.textContent).toContain('2 backups · 5.0 MB');

    getByRole(root, 'button', 'Restore Refactor auth').click();

    await flush();

    await flush();

    expect(serviceRequest).toHaveBeenCalledWith({
      body: JSON.stringify({ ids: [BACKUP_ID] }),
      method: 'POST',
      path: '/conversations/compact/undo',
      query: DEFERRED,
    });

    expect(serviceRequest).toHaveBeenCalledWith({ method: 'GET', path: '/conversations/backups?fresh=1', query: DEFERRED });

    expect(serviceRequest).toHaveBeenCalledWith({
      method: 'GET',
      path: '/conversations?sort=size&limit=0&fresh=1',
      query: DEFERRED,
    });

    expect(getByRole(root, 'status', 'Done: Restored 1 conversation.')).toBeTruthy();
    expect(root.textContent).toContain('1 backup · 2.0 MB');
    expect(queryAllByRole(root, 'button', 'Restore Refactor auth')).toHaveLength(0);
    expect(getByRole(root, 'button', 'Restore Billing')).toBeTruthy();

    dispose();
  });

  it('shows each failed resource in its own banner while the others load', async () => {
    const serviceRequest = makeService({
      '/account': () => refused('Service down'),
      '/models': () => refused('Models down'),
      '/plugins': () => refused('Plugins down'),
    });

    const { dispose, root } = mount(makeHost(serviceRequest));

    await flush();

    expect(root.textContent).toContain('Service unavailable');
    expect(root.textContent).toContain('Service down');

    getByRole(root, 'tab', 'Tools').click();

    await flush();

    getByRole(root, 'button', 'Plugins').click();
    getByRole(root, 'button', 'Available Models').click();

    await flush();

    expect(root.textContent).toContain('Plugins unavailable');
    expect(root.textContent).toContain('Plugins down');
    expect(root.textContent).toContain('Models down');
    expect(getByRole(root, 'switch', 'fs')).toBeTruthy();
    expect(root.querySelectorAll('.skeleton')).toHaveLength(0);

    dispose();

    const missing = mount(
      makeHost(
        makeService({
          '/account': () =>
            ok({
              auth: { signedIn: false, summary: 'agy missing' },
              binaryPath: null,
              credits: null,
              installed: false,
              login: null,
              usage: { error: 'agy not installed', installed: false, ok: false },
            }),
        }),
      ),
    );

    await flush();

    expect(missing.root.textContent).toContain('agy CLI not found');

    missing.dispose();
  });

  it('resumes following a sign-in started before a tab switch', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const start = deferred<GuestRequestResult>();
    let login: unknown = null;

    const serviceRequest = makeService({
      '/account': () => ok(accountBody(false, login)),
      '/login/start': () => {
        login = { state: 'starting' };

        return start.promise;
      },
    });

    const { dispose, root } = mount(makeHost(serviceRequest));

    await vi.advanceTimersByTimeAsync(10);
    getByRole(root, 'button', 'Sign in with Google').click();

    await vi.advanceTimersByTimeAsync(10);
    getByRole(root, 'tab', 'Diagnostics').click();

    await vi.advanceTimersByTimeAsync(10);

    // `agy` answers while the Account tab is gone.
    start.resolve(ok({ state: 'starting' }));
    await vi.advanceTimersByTimeAsync(10);

    getByRole(root, 'tab', 'Account').click();
    await vi.advanceTimersByTimeAsync(10);
    expect(getByRole(root, 'status', 'Waiting for agy to print the sign-in URL…')).toBeTruthy();

    login = { state: 'awaiting-code', url: 'https://accounts.google.com/auth' };
    await vi.advanceTimersByTimeAsync(2000);

    expect(serviceRequest).toHaveBeenLastCalledWith({ method: 'GET', path: '/account?fresh=1', query: DEFERRED });
    expect(getByLabelText(root, 'Authorization code')).toBeTruthy();

    dispose();
  });

  it('notifies confirmed failures without copying CLI output or treating lost responses as failures', async () => {
    const notify = vi.fn<NonNullable<PanelHost['notify']>>().mockResolvedValue({ delivered: true });

    let isLost = true;

    const serviceRequest = makeService({
      '/account': () => ok(accountBody(true)),
      '/conversations': () => ok(conversationsBody('Private thread')),
      '/conversations/compact': () => isLost ? refused('Service down') : ok({ message: 'Private details', ok: false }),
      '/update': () => ok({ message: 'Private path', ok: false }),
    });

    const { dispose, root } = mount({ ...makeHost(serviceRequest), notify });

    await flush();

    getByRole(root, 'tab', 'Maintenance').click();

    await flush();

    getByRole(root, 'button', 'Compact Private thread').click();

    await flush();

    expect(notify).not.toHaveBeenCalled();

    isLost = false;
    getByRole(root, 'button', 'Compact Private thread').click();

    await flush();

    getByRole(root, 'tab', 'Diagnostics').click();

    await flush();

    getByRole(root, 'button', 'Update agy').click();

    await flush();

    getByRole(root, 'button', 'Update').click();

    await flush();

    expect(notify.mock.calls).toEqual([
      [{ title: 'Antigravity: Maintenance failed' }],
      [{ title: 'Antigravity: Update failed' }],
    ]);

    dispose();
  });

  it('drops a late update result after the panel closes', async () => {
    const update = deferred<GuestRequestResult>();
    const notify = vi.fn<NonNullable<PanelHost['notify']>>();
    const serviceRequest = makeService({ '/update': () => update.promise });

    const { dispose, root } = mount({ ...makeHost(serviceRequest), notify });

    await flush();

    getByRole(root, 'tab', 'Diagnostics').click();

    await flush();

    getByRole(root, 'button', 'Update agy').click();

    await flush();

    getByRole(root, 'button', 'Update').click();

    await flush();

    expect(serviceRequest).toHaveBeenCalledWith(expect.objectContaining({ path: '/update' }));

    dispose();

    update.resolve(ok({ message: 'updated', ok: true }));

    await flush();

    expect(notify).not.toHaveBeenCalled();
  });

  it('keeps an action busy while its job is pending, then shows its result', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const jobId = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

    const serviceRequest = makeService({
      '/account': () => ok(accountBody(true)),
      '/jobs': () => ok({ message: 'agy updated.', ok: true }),
      '/update': () => ({ body: JSON.stringify({ jobId, pending: true }), status: 202 }),
    });

    const { dispose, root } = mount(makeHost(serviceRequest));

    await vi.advanceTimersByTimeAsync(10);
    getByRole(root, 'tab', 'Diagnostics').click();

    await vi.advanceTimersByTimeAsync(10);
    getByRole(root, 'button', 'Update agy').click();

    await vi.advanceTimersByTimeAsync(10);
    getByRole(root, 'button', 'Update').click();

    await vi.advanceTimersByTimeAsync(10);
    expect(getByRole(root, 'button', 'Updating agy…').hasAttribute('disabled')).toBe(true);

    await vi.advanceTimersByTimeAsync(2000);

    expect(serviceRequest).toHaveBeenCalledWith({ method: 'GET', path: `/jobs?id=${jobId}`, query: DEFERRED });
    expect(getByRole(root, 'status', 'Done: agy updated.')).toBeTruthy();

    dispose();
  });

  it('shows the Service message when an action is refused as busy', async () => {
    const serviceRequest = makeService({
      '/account': () => ok(accountBody(true)),
      '/mcp/remove': () => ({
        body: JSON.stringify({ error: 'BUSY', message: 'Another action on fs is running.' }),
        status: 409,
      }),
    });

    const { dispose, root } = mount(makeHost(serviceRequest));

    await flush();

    getByRole(root, 'tab', 'Tools').click();

    await flush();

    getByRole(root, 'button', 'Remove fs').click();

    await flush();

    getByRole(getByRole(root, 'alert'), 'button', 'Remove').click();

    await flush();

    expect(getByRole(root, 'alert', 'Error: Another action on fs is running.')).toBeTruthy();

    dispose();
  });

  it('drops answers that arrive after the Panel is gone', async () => {
    const account = deferred<GuestRequestResult>();
    const { dispose, root } = mount(makeHost(makeService({ '/account': () => account.promise })));

    await flush();

    dispose();

    account.resolve(ok(accountBody(true)));

    await flush();

    expect(root.textContent).toBe('');
  });
});
