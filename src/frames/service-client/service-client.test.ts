import { HostRequestError } from '@openchamber/sdk';
import { afterEach, assert, describe, expect, it, vi } from 'vite-plus/test';

import { messageText, translate } from '../../openchamber/i18n/i18n.ts';
import spanish from '../../openchamber/i18n/locales/es.json' with { type: 'json' };

import {
  createAntigravityApi,
  formatQuotaMeters,
  formatResetTime,
  formatResetTitle,
  httpsUrlOf,
  isHttpsUrl,
} from './service-client.ts';

import type { FrameServiceHost, ServiceFailure, ServiceResult } from './service-client.types.ts';

function expectServiceFailure(result: ServiceResult<unknown>, failure: ServiceFailure): void {
  assert(!result.ok);
  expect(result.failure).toBe(failure);
  expect(messageText(result.message, translate.bind(null, 'es'))).toBe(spanish.service[failure]);
}

function okResponse(body: unknown) {
  return { body: JSON.stringify(body), status: 200 };
}

const REMOTE_CONTROL = {
  active: true,
  instanceName: 'agamotto-deep-aurora',
  instanceUrl: 'https://antigravity.google.com',
  logHint: 'journalctl --user -u antigravity-cli-daemon.service',
  rawStatus: 'active',
};

describe('formatResetTime and formatQuotaMeters', () => {
  it('formats reset timestamps and unused windows', () => {
    expect(formatResetTime()).toBe('Not started');
    expect(formatResetTime('1970-01-01T00:00:00Z')).toBe('Not started');
    expect(formatResetTime('2026-12-11T20:00:00Z')).toMatch(/^Resets /);
  });

  it('gives the exact reset date and time, with year and seconds, for the tooltip', () => {
    expect(formatResetTitle()).toBeNull();
    expect(formatResetTitle('1970-01-01T00:00:00Z')).toBeNull();
    expect(formatResetTitle('2026-12-11T20:00:05Z')).toMatch(/^Resets .*2026.*:05/);
  });

  it('orders Gemini windows first and maps tones by usage percentage', () => {
    expect(formatQuotaMeters({ error: 'nope', installed: true, ok: false })).toEqual([]);

    const meters = formatQuotaMeters({
      groups: [
        {
          buckets: [
            { id: '3p-5h', remaining_fraction: 0.05, window: '5h' },
            { id: '3p-1d', remaining_fraction: 0.5, window: '1d' },
          ],
          name: 'Claude and GPT',
        },
        {
          buckets: [
            { id: 'gemini-5h', remaining_fraction: 0.8, reset_time: '2026-12-11T20:00:00Z', window: '5h' },
            { id: 'gemini-weekly', remaining_fraction: 0.25, window: 'weekly' },
          ],
          name: 'Gemini Models',
        },
      ],
      ok: true,
    });

    expect(meters).toEqual([
      {
        label: 'Gemini (5h)',
        resetLabel: expect.stringMatching(/^Resets /),
        resetTitle: expect.stringMatching(/^Resets .*2026/),
        tone: 'primary',
        usedPercent: 20,
      },
      { label: 'Gemini (weekly)', resetLabel: 'Not started', resetTitle: null, tone: 'warning', usedPercent: 75 },
      { label: 'Others (5h)', resetLabel: 'Not started', resetTitle: null, tone: 'error', usedPercent: 95 },
    ]);
  });

  it('names a second non-Gemini group with the same window after the group, as the Usage card does', () => {
    const meters = formatQuotaMeters({
      groups: [
        {
          buckets: [
            { id: '3p-5h', remaining_fraction: 1, window: '5h' },
            { id: '3p-weekly', remaining_fraction: 1, window: 'weekly' },
          ],
          name: 'Claude and GPT',
        },
        { buckets: [{ id: 'x-5h', remaining_fraction: 0.5, window: '5h' }], name: 'Experimental' },
      ],
      ok: true,
    });

    expect(meters).toEqual([
      expect.objectContaining({ label: 'Others (5h)' }),
      expect.objectContaining({ label: 'Others (weekly)' }),
      expect.objectContaining({ label: 'Experimental (5h)' }),
    ]);
  });
});

describe('isHttpsUrl', () => {
  it('accepts only parseable https URLs', () => {
    expect(isHttpsUrl('https://antigravity.google/g1-upgrade')).toBe(true);
    expect(isHttpsUrl('https://accounts.google.com@other.example/')).toBe(false);
    expect(isHttpsUrl('https://:password@other.example/')).toBe(false);
    expect(isHttpsUrl('https://example.com/\npath')).toBe(false);
    expect(isHttpsUrl('https://example.com/\u{202E}path')).toBe(false);
    expect(isHttpsUrl('ftp://antigravity.google/')).toBe(false);
    expect(isHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpsUrl('not a url')).toBe(false);
  });

  it('keeps only an https URL, for a link the frame offers to open', () => {
    expect(httpsUrlOf('https://antigravity.google.com')).toBe('https://antigravity.google.com');

    expect(httpsUrlOf('ftp://antigravity.google/')).toBeUndefined();
    expect(httpsUrlOf(undefined)).toBeUndefined();
  });
});

describe('createAntigravityApi', () => {
  it('maps every HostRequestError code, HTTP refusal, and malformed JSON', async () => {
    const serviceRequest = vi.fn<FrameServiceHost['serviceRequest']>();
    const api = createAntigravityApi({ serviceRequest });

    const errorCases: Array<[unknown, ServiceFailure]> = [
      [new HostRequestError('DISABLED', 'off'), 'paused'],
      [new HostRequestError('NO_SERVICE', 'no'), 'needs-approval'],
      [new HostRequestError('NOT_GRANTED', 'no'), 'needs-approval'],
      [new HostRequestError('SERVICE_FAILED', 'boom'), 'service-failed'],
      [new HostRequestError('HOST_TIMEOUT', 'slow'), 'unreachable'],
      [new Error('network'), 'unreachable'],
    ];

    for (const [error, failure] of errorCases) {
      serviceRequest.mockRejectedValueOnce(error);
      expectServiceFailure(await api.getAccount(), failure);
    }

    serviceRequest.mockResolvedValueOnce({ body: JSON.stringify({ message: 'Bad code' }), status: 400 });
    await expect(api.submitLoginCode('x')).resolves.toEqual({ failure: 'refused', message: 'Bad code', ok: false });

    serviceRequest.mockResolvedValueOnce({ body: 'not-json', status: 500 });

    expectServiceFailure(await api.logout(), 'refused');

    serviceRequest.mockResolvedValueOnce({ body: '{}', status: 200 });

    expectServiceFailure(await api.getAccount(), 'bad-answer');

    serviceRequest.mockResolvedValueOnce({ body: 'not-json', status: 200 });
    await expect(api.listModels()).resolves.toMatchObject({ failure: 'bad-answer', ok: false });
  });

  it('calls every endpoint and parses successful answers', async () => {
    const serviceRequest = vi.fn<FrameServiceHost['serviceRequest']>();
    const api = createAntigravityApi({ serviceRequest });

    const action = okResponse({ message: 'done', ok: true });

    serviceRequest
      .mockResolvedValueOnce(
        okResponse({
          auth: { signedIn: true, summary: 'Signed in' },
          binaryPath: '/bin/agy',
          credits: { remainingCredits: 5 },
          installed: true,
          login: null,
          usage: { groups: [], ok: true },
        }),
      )
      .mockResolvedValueOnce(okResponse({ state: 'awaiting-code', url: 'https://a.b' }))
      .mockResolvedValueOnce(okResponse({ state: 'succeeded' }))
      .mockResolvedValueOnce(okResponse({ ok: true }))
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(okResponse({ items: [], totalCount: 0, totalSize: '0 B' }))
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(okResponse(REMOTE_CONTROL))
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(okResponse({ items: [{ id: 'g', name: 'Gemini' }] }))
      .mockResolvedValueOnce(okResponse({ items: [{ detail: 'stdio', enabled: true, name: 'fs' }] }))
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(okResponse({ items: [{ enabled: true, name: 'demo' }] }))
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(
        okResponse({
          agyVersion: '1.5.29',
          binaryPath: '/bin/agy',
          bundledPluginVersion: '0.13.1',
          changelogNotes: [],
          extensionVersion: '0.9.0',
          globalPlugin: { hasDuplicate: false, location: null },
          installed: true,
        }),
      )
      .mockResolvedValueOnce(action);

    await expect(api.getAccount()).resolves.toMatchObject({ ok: true });
    await expect(api.startLogin()).resolves.toMatchObject({ ok: true });
    await expect(api.submitLoginCode('code')).resolves.toMatchObject({ ok: true });
    await expect(api.cancelLogin()).resolves.toMatchObject({ ok: true });
    await expect(api.logout()).resolves.toMatchObject({ ok: true });
    await expect(api.listConversations('size', 20)).resolves.toMatchObject({ ok: true });
    await expect(api.compactConversations({})).resolves.toMatchObject({ ok: true });
    await expect(api.cleanConversations({ olderThan: '30d' })).resolves.toMatchObject({ ok: true });
    await expect(api.getRemoteControl()).resolves.toEqual({ ok: true, value: REMOTE_CONTROL });
    await expect(api.setRemoteControl({ action: 'start', session: true })).resolves.toMatchObject({ ok: true });
    await expect(api.listModels()).resolves.toEqual({ ok: true, value: [{ id: 'g', name: 'Gemini' }] });
    await expect(api.listMcpServers()).resolves.toEqual({ ok: true, value: [{ detail: 'stdio', enabled: true, name: 'fs' }] });
    await expect(api.toggleMcpServer('fs', false)).resolves.toMatchObject({ ok: true });
    await expect(api.addMcpServer({ name: 'fs', target: 'npx', type: 'stdio' })).resolves.toMatchObject({ ok: true });
    await expect(api.removeMcpServer('fs')).resolves.toMatchObject({ ok: true });
    await expect(api.listPlugins()).resolves.toEqual({ ok: true, value: [{ enabled: true, name: 'demo' }] });
    await expect(api.togglePlugin('demo', false)).resolves.toMatchObject({ ok: true });
    await expect(api.installPlugin('demo')).resolves.toMatchObject({ ok: true });
    await expect(api.uninstallPlugin('demo')).resolves.toMatchObject({ ok: true });
    await expect(api.importPlugins('claude')).resolves.toMatchObject({ ok: true });
    await expect(api.getDiagnostics()).resolves.toMatchObject({ ok: true });
    await expect(api.runUpdate()).resolves.toMatchObject({ ok: true });

    serviceRequest.mockResolvedValueOnce(okResponse({ message: 'Missing manifest', ok: false }));

    await expect(api.validatePlugin('/work/plugin')).resolves.toEqual({
      ok: true,
      value: { message: 'Missing manifest', ok: false },
    });

    expect(serviceRequest).toHaveBeenLastCalledWith({
      body: JSON.stringify({ target: '/work/plugin' }),
      method: 'POST',
      path: '/plugins/validate',
      query: { messages: 'deferred' },
    });
  });
});

describe('conversation previews and backups', () => {
  const PREVIEW = {
    count: 2,
    items: [
      { id: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', modified: '2026-11-02', size: '12.0 MB', title: 'Refactor auth' },
      { id: '6ec0bd7f-11c0-43da-975e-2a8ad9ebae0b', modified: '2026-10-28', size: '8.0 MB', title: '(untitled)' },
    ],
    totalSize: '20.0 MB',
  };

  it('posts previews and backup actions to their routes and validates the listing', async () => {
    const action = okResponse({ message: 'Done.', ok: true });

    const serviceRequest = vi
      .fn<FrameServiceHost['serviceRequest']>()
      .mockResolvedValueOnce(okResponse(PREVIEW))
      .mockResolvedValueOnce(okResponse(PREVIEW))
      .mockResolvedValueOnce(okResponse({ count: 0, items: [], totalSize: '0 B' }))
      .mockResolvedValueOnce(okResponse({ count: 0, items: [], totalSize: '0 B' }))
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(action)
      .mockResolvedValueOnce(okResponse({ count: 1, items: [{ id: 'x' }], totalSize: '1 MB' }));

    const api = createAntigravityApi({ serviceRequest });
    const ids = PREVIEW.items.map((item) => item.id);

    await expect(api.previewClean({ minSize: '10MB', olderThan: '30d' })).resolves.toEqual({ ok: true, value: PREVIEW });
    await expect(api.previewCompact({})).resolves.toEqual({ ok: true, value: PREVIEW });
    await expect(api.listBackups()).resolves.toEqual({ ok: true, value: { count: 0, items: [], totalSize: '0 B' } });
    await expect(api.listBackups(true)).resolves.toMatchObject({ ok: true });
    await expect(api.undoCompact(ids.slice(0, 1))).resolves.toEqual({ ok: true, value: { message: 'Done.', ok: true } });
    await expect(api.deleteBackups()).resolves.toMatchObject({ ok: true });
    await expect(api.deleteBackups(ids)).resolves.toMatchObject({ ok: true });
    await expect(api.compactConversations({ ids })).resolves.toMatchObject({ ok: true });
    await expect(api.previewCompact({ ids })).resolves.toMatchObject({ failure: 'bad-answer', ok: false });

    const requests = [
      {
        body: JSON.stringify({ minSize: '10MB', olderThan: '30d' }),
        method: 'POST',
        path: '/conversations/clean/preview',
      },
      { body: '{}', method: 'POST', path: '/conversations/compact/preview' },
      { method: 'GET', path: '/conversations/backups' },
      { method: 'GET', path: '/conversations/backups?fresh=1' },
      { body: JSON.stringify({ ids: ids.slice(0, 1) }), method: 'POST', path: '/conversations/compact/undo' },
      { body: '{}', method: 'POST', path: '/conversations/compact/delete-backups' },
      { body: JSON.stringify({ ids }), method: 'POST', path: '/conversations/compact/delete-backups' },
      { body: JSON.stringify({ ids }), method: 'POST', path: '/conversations/compact' },
      { body: JSON.stringify({ ids }), method: 'POST', path: '/conversations/compact/preview' },
    ];

    expect(serviceRequest.mock.calls.map(([request]) => request)).toEqual(
      requests.map((request) => ({ ...request, query: { messages: 'deferred' } })),
    );
  });

  it('shows the message of a preview agy failed', async () => {
    const serviceRequest = vi.fn<FrameServiceHost['serviceRequest']>().mockResolvedValueOnce({
      body: JSON.stringify({ error: 'AGY_FAILED', message: 'agy conversations clean exited with code 1.' }),
      status: 502,
    });

    const api = createAntigravityApi({ serviceRequest });

    await expect(api.previewClean({ keepRecent: 5 })).resolves.toEqual({
      failure: 'refused',
      message: 'agy conversations clean exited with code 1.',
      ok: false,
    });
  });
});

describe('pending action jobs', () => {
  const JOB_ID = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';
  const pending = { body: JSON.stringify({ jobId: JOB_ID, pending: true }), status: 202 };

  afterEach(() => {
    vi.useRealTimers();
  });

  it('follows a pending job every 2 seconds until it finishes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const serviceRequest = vi
      .fn<FrameServiceHost['serviceRequest']>()
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(okResponse({ jobId: JOB_ID, pending: true }))
      .mockResolvedValueOnce(okResponse({ message: 'agy updated.', ok: true }));

    const api = createAntigravityApi({ serviceRequest });
    const update = api.runUpdate();

    await vi.advanceTimersByTimeAsync(1999);
    expect(serviceRequest).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);

    expect(serviceRequest).toHaveBeenLastCalledWith({
      method: 'GET',
      path: `/jobs?id=${JOB_ID}`,
      query: { messages: 'deferred' },
    });

    await vi.advanceTimersByTimeAsync(2000);
    await expect(update).resolves.toEqual({ ok: true, value: { message: 'agy updated.', ok: true } });
    expect(serviceRequest).toHaveBeenCalledTimes(3);
  });

  it('reports an unknown job, and a job still running after about 6.5 minutes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const serviceRequest = vi
      .fn<FrameServiceHost['serviceRequest']>()
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce({ body: JSON.stringify({ code: 'NOT_FOUND', message: 'No such job.' }), status: 404 });

    const api = createAntigravityApi({ serviceRequest });
    const lost = api.logout();

    await vi.advanceTimersByTimeAsync(2000);

    expectServiceFailure(await lost, 'job-lost');

    serviceRequest.mockResolvedValue(pending);

    const slow = api.removeMcpServer('fs');

    await vi.advanceTimersByTimeAsync(2000 * 195);

    expectServiceFailure(await slow, 'still-running');

    expect(serviceRequest).toHaveBeenCalledTimes(2 + 1 + 195);
  });

  it('shows the Service message when an action is refused as busy', async () => {
    const serviceRequest = vi
      .fn<FrameServiceHost['serviceRequest']>()
      .mockResolvedValueOnce({
        body: JSON.stringify({ error: 'BUSY', message: 'Another action on fs is running.' }),
        status: 409,
      })
      .mockResolvedValueOnce({
        body: JSON.stringify({ error: 'BUSY', message: 'Too many actions are running.' }),
        status: 429,
      })
      .mockResolvedValueOnce({ body: JSON.stringify({ code: 'NOT_FOUND', message: 'Unknown route.' }), status: 404 });

    const api = createAntigravityApi({ serviceRequest });

    await expect(api.removeMcpServer('fs')).resolves.toEqual({
      failure: 'refused',
      message: 'Another action on fs is running.',
      ok: false,
    });

    await expect(api.runUpdate()).resolves.toEqual({ failure: 'refused', message: 'Too many actions are running.', ok: false });

    // A 404 outside `/jobs` keeps the Service's message.
    await expect(api.logout()).resolves.toEqual({ failure: 'refused', message: 'Unknown route.', ok: false });
  });

  it('stops following jobs once disposed', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const serviceRequest = vi.fn<FrameServiceHost['serviceRequest']>(() => Promise.resolve(pending));
    const api = createAntigravityApi({ serviceRequest });
    const running = api.compactConversations({});

    await vi.advanceTimersByTimeAsync(10);
    api.dispose();
    expectServiceFailure(await running, 'cancelled');

    await expect(api.installPlugin('demo')).resolves.toMatchObject({ failure: 'cancelled', ok: false });
    await vi.advanceTimersByTimeAsync(10_000);

    expect(serviceRequest).toHaveBeenCalledTimes(2);
  });
});
