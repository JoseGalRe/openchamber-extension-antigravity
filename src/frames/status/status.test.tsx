import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import spanish from 'openchamber/i18n/locales/es.json' with { type: 'json' };

import { formatResetTime } from '../client/client.ts';
import { deferred, flush, getByRole, mountView, queryAllByRole } from '../testing/testing.ts';

import { StatusSection } from './status.tsx';

import type { StatusHost } from './status.types.ts';
import type { GuestRequestResult } from '@openchamber/sdk';

function ok(body: unknown): GuestRequestResult {
  return { body: JSON.stringify(body), status: 200 };
}

function account(fiveHourLeft: null | number = 0.6): GuestRequestResult {
  return ok({
    auth: { account: 'dev@example.com', method: 'Google OAuth', signedIn: true, summary: 'Signed in' },
    binaryPath: '/bin/agy',
    credits: null,
    installed: true,
    login: null,
    usage: {
      groups: [
        {
          buckets: [
            {
              id: 'gemini-5h',
              remaining_fraction: fiveHourLeft ?? undefined,
              reset_time: '2026-12-11T20:00:05Z',
              window: '5h',
            },
            { id: 'gemini-weekly', remaining_fraction: 0.9, window: 'weekly' },
          ],
          name: 'Gemini Models',
        },
      ],
      ok: true,
    },
  });
}

function makeHost(serviceRequest: StatusHost['serviceRequest']): StatusHost {
  return {
    openSurface: vi.fn<StatusHost['openSurface']>(() => Promise.resolve()),
    serviceRequest,
    setHeight: vi.fn<StatusHost['setHeight']>(() => Promise.resolve()),
  };
}

function setHidden(isHidden: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, value: isHidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(document, 'hidden');
  document.body.replaceChildren();
});

describe('StatusSection', () => {
  it('updates the frame title, accessible actions and quota labels when the language changes', async () => {
    const onLocale = vi.fn<NonNullable<StatusHost['onLocale']>>();
    const host = { ...makeHost(() => Promise.resolve(account())), onLocale };
    const view = mountView(() => <StatusSection host={host} />);

    await flush();

    expect(document.title).toBe('Antigravity Status');

    onLocale.mock.calls[0]?.[0]('es');

    await flush();

    expect(document.title).toBe(spanish.status.title);
    expect(getByRole(view.root, 'button', spanish.common.refresh)).toBeTruthy();
    expect(getByRole(view.root, 'progressbar', `Gemini (${spanish.quota.weekly})`)).toBeTruthy();

    view.dispose();
  });

  it('labels missing quota without drawing a bar or warning for it', async () => {
    const host = makeHost(() => Promise.resolve(account(null)));
    const view = mountView(() => <StatusSection host={host} />);

    await flush();

    expect(view.root.textContent).toContain('Unavailable');
    expect(view.root.textContent).not.toContain('Low quota');
    expect(queryAllByRole(view.root, 'progressbar')).toHaveLength(1);

    view.dispose();
  });

  it('asks the host for its content height whenever it changes, and stops when unmounted', async () => {
    const observers: { readonly callback: () => void; readonly disconnect: () => void }[] = [];

    let disconnects = 0;

    // happy-dom's ResizeObserver never fires: this one fires when the test says the body changed size.
    function FakeResizeObserver(callback: () => void): object {
      const observer = { callback, disconnect: () => (disconnects += 1), observe: () => undefined };

      observers.push(observer);

      return observer;
    }

    vi.stubGlobal('ResizeObserver', FakeResizeObserver);

    let height = 118.2;

    vi.spyOn(document.body, 'getBoundingClientRect').mockImplementation(() => DOMRect.fromRect({ height }));

    const host = makeHost(() => Promise.resolve(account()));

    vi.mocked(host.setHeight).mockRejectedValueOnce(new Error('refused'));

    const view = mountView(() => <StatusSection host={host} />);

    await flush();

    const [observer] = observers;

    observer?.callback();
    observer?.callback();
    height = 152;
    observer?.callback();

    await flush();

    expect(host.setHeight).toHaveBeenCalledTimes(2);
    expect(host.setHeight).toHaveBeenNthCalledWith(1, 119);
    expect(host.setHeight).toHaveBeenNthCalledWith(2, 152);

    view.dispose();

    expect(disconnects).toBe(1);
  });

  it('shows account status and primary meters, and opens the Panel', async () => {
    const serviceRequest = vi.fn<StatusHost['serviceRequest']>(() => Promise.resolve(account()));
    const host = makeHost(serviceRequest);
    const view = mountView(() => <StatusSection host={host} />);

    await flush();

    expect(view.root.textContent).toContain('Connected');
    expect(view.root.textContent).toContain('Gemini (5h)');
    expect(getByRole(view.root, 'progressbar', 'Gemini (5h)').getAttribute('aria-valuenow')).toBe('40');

    expect(getByRole(view.root, 'progressbar', 'Gemini (5h)').closest('[title]')?.getAttribute('title'))
      .toMatch(/^Resets .*2026.*:05/);

    expect(getByRole(view.root, 'progressbar', 'Gemini (weekly)').closest('[title]')?.getAttribute('title'))
      .toBe('Not started');

    getByRole(view.root, 'button', 'Open Antigravity panel').click();
    expect(host.openSurface).toHaveBeenCalledWith('plugin:antigravity');

    expect(view.root.textContent).not.toContain('dev@example.com');

    vi.mocked(host.openSurface).mockRejectedValueOnce(new Error('no surface'));
    getByRole(view.root, 'button', 'Open Antigravity panel').click();

    await flush();

    expect(getByRole(view.root, 'alert', 'Error: OpenChamber could not open the Antigravity panel.')).toBeTruthy();

    getByRole(view.root, 'button', 'Refresh').click();

    await flush();

    expect(serviceRequest).toHaveBeenLastCalledWith({
      method: 'GET',
      path: '/account?fresh=1',
      query: { messages: 'deferred' },
    });

    view.dispose();
  });

  it('names every primary window at 90% or more in a low-quota line', async () => {
    const reset = '2026-12-11T19:03:00Z';

    function lowAccount(fiveHourLeft: number, weeklyLeft: number): GuestRequestResult {
      return ok({
        auth: { account: 'dev@example.com', method: 'Google OAuth', signedIn: true, summary: 'Signed in' },
        binaryPath: '/bin/agy',
        credits: null,
        installed: true,
        login: null,
        usage: {
          groups: [
            {
              buckets: [
                { id: 'gemini-5h', remaining_fraction: fiveHourLeft, reset_time: reset, window: '5h' },
                { id: 'gemini-weekly', remaining_fraction: weeklyLeft, reset_time: reset, window: 'weekly' },
              ],
              name: 'Gemini Models',
            },
          ],
          ok: true,
        },
      });
    }

    const serviceRequest = vi
      .fn<StatusHost['serviceRequest']>()
      .mockResolvedValueOnce(lowAccount(0.06, 0.5))
      .mockResolvedValueOnce(lowAccount(0.06, 0.08))
      .mockResolvedValueOnce(lowAccount(0.5, 0.5));

    const view = mountView(() => <StatusSection host={makeHost(serviceRequest)} />);
    const resets = formatResetTime(reset);

    await flush();

    const single = `Low quota: Gemini (5h) 94% used · ${resets}`;

    expect(getByRole(view.root, 'status', single).getAttribute('title')).toBe(single);

    getByRole(view.root, 'button', 'Refresh').click();

    await flush();

    const both = `Low quota: Gemini (5h) 94% used · ${resets}; Gemini (weekly) 92% used · ${resets}`;

    expect(getByRole(view.root, 'status', both).getAttribute('title')).toBe(both);

    getByRole(view.root, 'button', 'Refresh').click();

    await flush();

    expect(queryAllByRole(view.root, 'status')).toHaveLength(0);

    view.dispose();
  });

  it('shows signed-out, missing CLI, and service error states', async () => {
    const serviceRequest = vi
      .fn<StatusHost['serviceRequest']>()
      .mockResolvedValueOnce({ body: JSON.stringify({ message: 'Offline' }), status: 500 })
      .mockResolvedValueOnce(
        ok({
          auth: { signedIn: false, summary: '' },
          binaryPath: null,
          credits: null,
          installed: false,
          login: null,
          usage: { error: 'Not installed', installed: false, ok: false },
        }),
      )
      .mockResolvedValueOnce(
        ok({
          auth: { signedIn: false, summary: 'Not signed in.' },
          binaryPath: '/bin/agy',
          credits: null,
          installed: true,
          login: null,
          usage: { error: 'Not signed in', installed: true, ok: false },
        }),
      )
      .mockResolvedValueOnce(
        ok({
          auth: { signedIn: true, summary: 'Signed in' },
          binaryPath: '/bin/agy',
          credits: null,
          installed: true,
          login: null,
          usage: { groups: [], ok: true },
        }),
      );

    const view = mountView(() => <StatusSection host={makeHost(serviceRequest)} />);

    await flush();

    expect(getByRole(view.root, 'alert', 'Error: Offline')).toBeTruthy();

    getByRole(view.root, 'button', 'Refresh').click();

    await flush();

    expect(view.root.textContent).toContain('CLI missing');
    expect(view.root.textContent).toContain('Not signed in.');

    getByRole(view.root, 'button', 'Refresh').click();

    await flush();

    expect(view.root.textContent).toContain('Signed out');

    getByRole(view.root, 'button', 'Refresh').click();

    await flush();

    expect(view.root.textContent).toContain('No quota windows reported.');

    view.dispose();
  });

  it('ignores an older answer that arrives after a newer one, and spins until the last ends', async () => {
    const slow = deferred<GuestRequestResult>();

    const serviceRequest = vi
      .fn<StatusHost['serviceRequest']>()
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(account(0.6));

    const view = mountView(() => <StatusSection host={makeHost(serviceRequest)} />);

    await flush();

    expect(getByRole(view.root, 'button', 'Refresh').getAttribute('aria-busy')).toBe('true');

    // The spinner disables Refresh, so the second read comes from showing the frame again.
    setHidden(false);

    await flush();

    expect(getByRole(view.root, 'progressbar', 'Gemini (5h)').getAttribute('aria-valuenow')).toBe('40');
    expect(getByRole(view.root, 'button', 'Refresh').getAttribute('aria-busy')).toBe('true');

    slow.resolve(account(0.9));

    await flush();

    expect(getByRole(view.root, 'progressbar', 'Gemini (5h)').getAttribute('aria-valuenow')).toBe('40');
    expect(getByRole(view.root, 'button', 'Refresh').hasAttribute('aria-busy')).toBe(false);

    view.dispose();
  });

  it('reads the account every minute while visible, pauses while hidden, and stops when unmounted', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });

    const serviceRequest = vi.fn<StatusHost['serviceRequest']>(() => Promise.resolve(account()));
    const view = mountView(() => <StatusSection host={makeHost(serviceRequest)} />);

    await flush();

    expect(serviceRequest).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(serviceRequest).toHaveBeenCalledTimes(2);

    setHidden(true);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(serviceRequest).toHaveBeenCalledTimes(2);

    setHidden(false);

    await flush();

    expect(serviceRequest).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(serviceRequest).toHaveBeenCalledTimes(4);

    view.dispose();

    await vi.advanceTimersByTimeAsync(180_000);
    setHidden(false);
    expect(serviceRequest).toHaveBeenCalledTimes(4);
  });

  it('waits to poll until a frame hidden at mount is shown, and drops answers after unmount', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });

    const pending = deferred<GuestRequestResult>();
    const serviceRequest = vi.fn<StatusHost['serviceRequest']>(() => pending.promise);
    const view = mountView(() => <StatusSection host={makeHost(serviceRequest)} />);

    await flush();

    await vi.advanceTimersByTimeAsync(120_000);
    expect(serviceRequest).toHaveBeenCalledTimes(1);

    view.dispose();

    pending.resolve(account());

    await flush();

    expect(view.root.textContent).toBe('');
  });
});
