import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';

import { OPENCHAMBER_LOCALE_HEADER, QUOTA_PROVIDER_PATH } from '@openchamber/sdk';
import { guestStatusViewSchema, quotaProviderSchemasV1 } from '@openchamber/sdk/schemas';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import packageJson from '../../../package.json' with { type: 'json' };
import { t } from '../i18n/i18n.ts';
import spanish from '../i18n/locales/es.json' with { type: 'json' };
import { createJobs } from '../jobs/jobs.ts';
import { usageCard } from '../usage-card/usage-card.ts';

import { createService } from './service.ts';

import type { AgyClient, CommandActionResult, DiagnosticsSnapshot } from '../../agy/commands/commands.types.ts';
import type { Jobs } from '../jobs/jobs.types.ts';
import type { ServiceOptions } from './service.types.ts';
import type { QuotaProviderUsageData } from '@openchamber/sdk';
import type { Server } from 'node:http';

const TOKEN = 'fixture-service-token';

const USAGE_READ = JSON.stringify({
  input: {
    credentials: {},
  },
  method: 'usage.read',
  provider: 'ext-antigravity',
  requestId: 'read-1',
  v: 1,
});

const CARD: QuotaProviderUsageData = {
  configured: true,
  ok: true,
  planLabel: 'Gemini models',
  usage: {
    windows: {
      '5h': {
        resetAt: null,
        usedPercent: 3.3,
        windowSeconds: 18_000,
      },
    },
  },
};

const closers: Array<() => void> = [];

afterEach(() => {
  for (const close of closers.splice(0)) {
    close();
  }
});

function portOf(server: Server): number {
  const address = server.address();

  if (address === null || typeof address === 'string') {
    throw new Error('The server is not listening on a port');
  }

  return address.port;
}

/**
 * Starts a Service on a free port whose card comes from `readCard`, and returns how to call it.
 *
 * @param readCard Callback producing the usage card for each read.
 * @param client Optional `agy` CLI client for Panel and Work Status routes.
 * @param jobs Optional job store, for a short reply wait.
 *
 * @returns Helpers to call the service and inspect read counts.
 */
async function start(
  readCard: ServiceOptions['readCard'] = () => Promise.resolve(CARD),
  client?: AgyClient,
  jobs?: Jobs,
) {
  let reads = 0;

  const server = createService({
    ...(client && { client }),
    ...(jobs && { jobs }),
    readCard: (locale) => {
      reads += 1;

      return readCard(locale);
    },
    token: TOKEN,
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  closers.push(() => server.close());

  const port = portOf(server);

  function call(path: string, init: RequestInit = {}, token = TOKEN): Promise<Response> {
    const headers = new Headers(init.headers);

    headers.set('Authorization', `Bearer ${token}`);

    return fetch(`http://127.0.0.1:${port}${path}`, { ...init, headers });
  }

  return { call, reads: () => reads };
}

async function readUsageCard(response: Response) {
  expect(response.status).toBe(200);

  const envelope = quotaProviderSchemasV1.envelope.parse(await response.json());

  if (!envelope.ok) {
    throw new Error(envelope.error.message);
  }

  return quotaProviderSchemasV1.data['usage.read'].parse(envelope.data);
}

/**
 * An `agy` CLI client whose every method answers at once.
 *
 * @returns The client, with `vi.fn` methods.
 */
function mockClient(): AgyClient {
  const okAction = { message: 'done', ok: true };
  const okPreview = { ok: true, preview: { count: 0, items: [], totalSize: '0 B' } } as const;

  return {
    addMcpServer: vi.fn<AgyClient['addMcpServer']>(() => Promise.resolve(okAction)),
    cancelLogin: vi.fn<AgyClient['cancelLogin']>(),
    cleanConversations: vi.fn<AgyClient['cleanConversations']>(() => Promise.resolve(okAction)),
    compactConversations: vi.fn<AgyClient['compactConversations']>(() => Promise.resolve(okAction)),
    deleteCompactBackups: vi.fn<AgyClient['deleteCompactBackups']>(() => Promise.resolve(okAction)),
    getAccount: vi.fn<AgyClient['getAccount']>(() =>
      Promise.resolve({
        auth: { signedIn: true, summary: 'Signed in' },
        binaryPath: '/bin/agy',
        credits: { remainingCredits: 10 },
        installed: true,
        login: null,
        usage: { groups: [], ok: true },
      })),
    getDiagnostics: vi.fn<AgyClient['getDiagnostics']>(() =>
      Promise.resolve({
        agyVersion: '1.5.29',
        binaryPath: '/bin/agy',
        bundledPluginVersion: '0.13.1',
        changelogNotes: [],
        extensionVersion: '0.9.0',
        globalPlugin: { hasDuplicate: false, location: null },
        installed: true,
      })),
    getRemoteControl: vi.fn<AgyClient['getRemoteControl']>(() =>
      Promise.resolve({ active: false, instanceName: '', logHint: '', rawStatus: 'inactive' })),
    getServices: vi.fn<AgyClient['getServices']>(() => Promise.resolve({
      server: 'inactive',
      serverVersion: null,
      turns: null,
    })),
    getUpdate: vi.fn<AgyClient['getUpdate']>(() => Promise.resolve({ available: false, installed: '1.6.0', published: null })),
    importPlugins: vi.fn<AgyClient['importPlugins']>(() => Promise.resolve(okAction)),
    installPlugin: vi.fn<AgyClient['installPlugin']>(() => Promise.resolve(okAction)),
    listCompactBackups: vi.fn<AgyClient['listCompactBackups']>(() => Promise.resolve(okPreview)),
    listConversations: vi.fn<AgyClient['listConversations']>(() =>
      Promise.resolve({ items: [], totalCount: 0, totalSize: '0 B' })),
    listMcpServers: vi.fn<AgyClient['listMcpServers']>(() => Promise.resolve([])),
    listModels: vi.fn<AgyClient['listModels']>(() => Promise.resolve([])),
    listPlugins: vi.fn<AgyClient['listPlugins']>(() => Promise.resolve([])),
    logout: vi.fn<AgyClient['logout']>(() => Promise.resolve(okAction)),
    previewCleanConversations: vi.fn<AgyClient['previewCleanConversations']>(() => Promise.resolve(okPreview)),
    previewCompactConversations: vi.fn<AgyClient['previewCompactConversations']>(() => Promise.resolve(okPreview)),
    removeMcpServer: vi.fn<AgyClient['removeMcpServer']>(() => Promise.resolve(okAction)),
    runUpdate: vi.fn<AgyClient['runUpdate']>(() => Promise.resolve(okAction)),
    setRemoteControl: vi.fn<AgyClient['setRemoteControl']>(() => Promise.resolve(okAction)),
    setServer: vi.fn<AgyClient['setServer']>(() => Promise.resolve(okAction)),
    startLogin: vi.fn<AgyClient['startLogin']>(() => Promise.resolve({ state: 'awaiting-code', url: 'https://a.b' })),
    submitLoginCode: vi.fn<AgyClient['submitLoginCode']>(() => Promise.resolve({ state: 'succeeded' })),
    toggleMcpServer: vi.fn<AgyClient['toggleMcpServer']>(() => Promise.resolve(okAction)),
    togglePlugin: vi.fn<AgyClient['togglePlugin']>(() => Promise.resolve(okAction)),
    undoCompactConversations: vi.fn<AgyClient['undoCompactConversations']>(() => Promise.resolve(okAction)),
    uninstallPlugin: vi.fn<AgyClient['uninstallPlugin']>(() => Promise.resolve(okAction)),
    validatePlugin: vi.fn<AgyClient['validatePlugin']>(() => Promise.resolve(okAction)),
  };
}

describe('createService', () => {
  it('answers OpenChamber’s usage read with the card', async () => {
    const { call } = await start();

    await expect(readUsageCard(await call(QUOTA_PROVIDER_PATH, { body: USAGE_READ, method: 'POST' }))).resolves.toEqual(CARD);
  });

  it('renders the same failed reading per request, including missing and malformed locale headers', async () => {
    const reading = {
      error: t('cli.start-failed', { detail: 'EACCES' }),
      installed: true,
      ok: false,
    } as const;

    const { call } = await start((locale) => Promise.resolve(usageCard(reading, locale)));

    const results = await Promise.all(['es', 'en', 'es-!', ''].map(async (locale) => {
      const headers = locale ? { [OPENCHAMBER_LOCALE_HEADER]: locale } : {};
      const response = await call(QUOTA_PROVIDER_PATH, { body: USAGE_READ, headers, method: 'POST' });

      return readUsageCard(response);
    }));

    const english = 'agy could not start: EACCES';

    expect(results.map((card) => card.error)).toEqual([
      spanish.cli['start-failed'].replace('{{detail}}', 'EACCES'),
      english,
      english,
      english,
    ]);
  });

  it('uses the request language for Work Status unless a valid frame locale overrides it', async () => {
    const { call } = await start(undefined, mockClient());

    const headers = { [OPENCHAMBER_LOCALE_HEADER]: 'es' };

    const fromHeader = await call('/status', { headers });
    const fromQuery = await call('/status?locale=en', { headers });

    expect(guestStatusViewSchema.parse(await fromHeader.json()).summary).toBe(spanish.status.connected);
    expect(guestStatusViewSchema.parse(await fromQuery.json()).summary).toBe('Connected');
  });

  it('keeps CLI fields raw for frames and fills missing text only in ordinary HTTP responses', async () => {
    const client = mockClient();

    const { call } = await start(undefined, client);

    const headers = { [OPENCHAMBER_LOCALE_HEADER]: 'es' };

    const account = await client.getAccount();
    const error = t('cli.timeout', { action: 'login --status' });

    const auth = { error, signedIn: false, summary: '' };

    vi.mocked(client.getAccount)
      .mockResolvedValueOnce({ ...account, auth: { signedIn: true, summary: '' } })
      .mockResolvedValueOnce({ ...account, auth: { signedIn: false, summary: '' } })
      .mockResolvedValue({ ...account, auth });

    const signedIn = await call('/account', { headers });
    const signedOut = await call('/account', { headers });
    const failed = await call('/account');
    const deferred = await call('/account?messages=deferred', { headers });

    await expect(signedIn.json()).resolves.toMatchObject({ auth: { summary: spanish.account['signed-in-summary'] } });
    await expect(signedOut.json()).resolves.toMatchObject({ auth: { summary: spanish.account['signed-out-summary'] } });
    await expect(failed.json()).resolves.toHaveProperty('auth', { signedIn: false, summary: 'agy login --status timed out.' });
    await expect(deferred.json()).resolves.toHaveProperty('auth', auth);

    vi.mocked(client.getRemoteControl).mockResolvedValue({ active: false, instanceName: '', logHint: '', rawStatus: 'ENOENT' });

    const remote = await call('/remote-control');
    const rawRemote = await call('/remote-control?messages=deferred');

    await expect(remote.json()).resolves.toHaveProperty('rawStatus', 'Could not read the daemon status: ENOENT');
    await expect(rawRemote.json()).resolves.toHaveProperty('rawStatus', 'ENOENT');

    vi.mocked(client.listConversations).mockResolvedValue({
      items: [{ id: '1', modified: '', size: '1 MB', status: 'idle', title: '' }],
      totalCount: 1,
      totalSize: '1 MB',
    });

    const list = await call('/conversations', { headers });
    const rawList = await call('/conversations?messages=deferred', { headers });

    await expect(list.json()).resolves.toHaveProperty('items.0.title', spanish.maintenance.untitled);
    await expect(rawList.json()).resolves.toHaveProperty('items.0.title', '');
  });

  it('returns typed feedback to frames and localized strings to other callers', async () => {
    const { call } = await start(undefined, mockClient());

    const options = {
      body: '{}',
      headers: { [OPENCHAMBER_LOCALE_HEADER]: 'es' },
      method: 'POST',
    };

    const direct = await call('/plugins/validate', options);
    const frame = await call('/plugins/validate?messages=deferred', options);

    await expect(direct.json()).resolves.toEqual({ error: 'INVALID_BODY', message: spanish.service.invalid['plugin-path'] });
    await expect(frame.json()).resolves.toEqual({ error: 'INVALID_BODY', message: t('service.invalid.plugin-path') });
  });

  it('answers a read that failed inside as a failed card', async () => {
    const { call } = await start(() => Promise.reject(new Error('stat failed')));

    await expect(readUsageCard(await call(QUOTA_PROVIDER_PATH, { body: USAGE_READ, method: 'POST' }))).resolves.toEqual({
      configured: true,
      error: 'The usage read failed: Error: stat failed',
      ok: false,
      usage: null,
    });

    const headers = { [OPENCHAMBER_LOCALE_HEADER]: 'es' };
    const response = await call(QUOTA_PROVIDER_PATH, { body: USAGE_READ, headers, method: 'POST' });

    await expect(readUsageCard(response)).resolves.toMatchObject({
      error: spanish.quota['read-failed'].replace('{{detail}}', 'Error: stat failed'),
    });
  });

  it('answers /health with its version', async () => {
    const { call } = await start();
    const response = await call('/health');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true, version: packageJson.version });
  });

  it('refuses a caller without the token, and anything but a usage read', async () => {
    const { call, reads } = await start();

    const unauthorized = await call('/health', {}, 'wrong');
    const badBody = await call(QUOTA_PROVIDER_PATH, { body: '{}', method: 'POST' });

    let tooLargeStatus: number;

    try {
      const tooLarge = await call(QUOTA_PROVIDER_PATH, { body: 'x'.repeat(70 * 1024), method: 'POST' });

      tooLargeStatus = tooLarge.status;
    } catch {
      tooLargeStatus = 400;
    }

    const notFound = await call('/elsewhere');
    const healthPost = await call('/health', { method: 'POST' });
    const quotaGet = await call(QUOTA_PROVIDER_PATH);
    const clientRoute = await call('/account');

    expect(healthPost.status).toBe(405);
    expect(healthPost.headers.get('Allow')).toBe('GET');
    expect(quotaGet.status).toBe(405);
    expect(quotaGet.headers.get('Allow')).toBe('POST');
    // Without a client, its routes do not exist.
    expect(clientRoute.status).toBe(404);

    expect(unauthorized.status).toBe(401);
    expect(badBody.status).toBe(400);
    expect(tooLargeStatus).toBe(400);
    expect(notFound.status).toBe(404);
    expect(reads()).toBe(0);
  });

  it('refuses every request with an empty token', async () => {
    const server = createService({ readCard: () => Promise.resolve(CARD), token: '' });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    closers.push(() => server.close());

    const port = portOf(server);
    const response = await fetch(`http://127.0.0.1:${port}/health`, { headers: { Authorization: 'Bearer ' } });

    expect(response.status).toBe(401);
  });

  it('answers 404 when a request arrives without a url', () => {
    const server = createService({ readCard: () => Promise.resolve(CARD), token: TOKEN });
    const request = new IncomingMessage(new Socket());

    request.headers.authorization = `Bearer ${TOKEN}`;
    request.method = 'GET';
    request.url = undefined;

    const response = new ServerResponse(request);

    server.emit('request', request, response);

    expect(response.statusCode).toBe(404);
  });

  it('answers the conversation previews and backups as 200 previews, or 502 when agy gave none', async () => {
    const client = mockClient();
    const { call } = await start(undefined, client);
    const id = 'c19a9bfb-e005-4dbb-9908-c6fd17df0fef';
    const preview = { count: 1, items: [{ id, modified: '2026-12-08', size: '29.7 MB', title: 'A' }], totalSize: '29.7 MB' };

    vi.mocked(client.previewCleanConversations).mockResolvedValueOnce({ ok: true, preview });

    // A dryRun in the body is dropped: a preview is always one.
    const clean = await call('/conversations/clean/preview', {
      body: JSON.stringify({ dryRun: false, ids: [id], olderThan: '14d' }),
      method: 'POST',
    });

    expect(clean.status).toBe(200);
    await expect(clean.json()).resolves.toEqual(preview);
    expect(client.previewCleanConversations).toHaveBeenLastCalledWith({ ids: [id], olderThan: '14d' });

    const compact = await call('/conversations/compact/preview', { body: JSON.stringify({ ids: [id] }), method: 'POST' });

    expect(compact.status).toBe(200);
    await expect(compact.json()).resolves.toEqual({ count: 0, items: [], totalSize: '0 B' });
    expect(client.previewCompactConversations).toHaveBeenLastCalledWith({ ids: [id] });

    const backups = await call('/conversations/backups?fresh=1');

    expect(backups.status).toBe(200);
    expect(client.listCompactBackups).toHaveBeenLastCalledWith(true);

    vi.mocked(client.listCompactBackups).mockResolvedValueOnce({ message: 'agy conversations compact timed out.', ok: false });

    const failed = await call('/conversations/backups');

    expect(failed.status).toBe(502);
    await expect(failed.json()).resolves.toEqual({ error: 'AGY_FAILED', message: 'agy conversations compact timed out.' });

    vi.mocked(client.previewCompactConversations).mockResolvedValueOnce({ message: 'Error: nope', ok: false });

    const failedCompact = await call('/conversations/compact/preview', { body: '{}', method: 'POST' });

    expect(failedCompact.status).toBe(502);

    for (const [path, payload] of [
      ['/conversations/clean/preview', {}],
      ['/conversations/clean/preview', { dryRun: true }],
      ['/conversations/clean/preview', { keepRecent: 0 }],
      ['/conversations/clean/preview', { ids: ['--yes'] }],
      ['/conversations/compact/preview', { ids: ['abc'] }],
      ['/conversations/compact/undo', {}],
      ['/conversations/compact/undo', { ids: [] }],
      ['/conversations/compact/undo', { ids: ['--all'] }],
      ['/conversations/compact/delete-backups', { ids: ['-x'] }],
    ] as const) {
      const response = await call(path, { body: JSON.stringify(payload), method: 'POST' });

      expect({ path, payload, status: response.status }).toEqual({ path, payload, status: 400 });
    }

    const clean400 = await call('/conversations/clean/preview', { body: '{}', method: 'POST' });

    await expect(clean400.json()).resolves.toEqual({
      error: 'INVALID_BODY',
      message: 'Choose what to clean: an age, a size, a number to keep, or conversations.',
    });

    expect(client.previewCleanConversations).toHaveBeenCalledTimes(1);
  });

  it('runs undo, backup deletion and compact as conversations jobs', async () => {
    const client = mockClient();
    const { call } = await start(undefined, client);
    const id = 'c19a9bfb-e005-4dbb-9908-c6fd17df0fef';

    const undo = await call('/conversations/compact/undo', { body: JSON.stringify({ ids: [id] }), method: 'POST' });

    expect(undo.status).toBe(200);
    await expect(undo.json()).resolves.toEqual({ message: 'done', ok: true });
    expect(client.undoCompactConversations).toHaveBeenLastCalledWith([id]);

    const deleted = await call('/conversations/compact/delete-backups', { body: '{}', method: 'POST' });

    expect(deleted.status).toBe(200);
    expect(client.deleteCompactBackups).toHaveBeenLastCalledWith({});

    await call('/conversations/compact/delete-backups', { body: JSON.stringify({ ids: [id] }), method: 'POST' });
    expect(client.deleteCompactBackups).toHaveBeenLastCalledWith({ ids: [id] });

    await call('/conversations/compact', { body: JSON.stringify({ ids: [id] }), method: 'POST' });
    expect(client.compactConversations).toHaveBeenLastCalledWith({ ids: [id] });

    // One conversations job at a time: an undo while a compact runs is refused.
    const running = Promise.withResolvers<{ message: string; ok: boolean }>();

    vi.mocked(client.compactConversations).mockReturnValueOnce(running.promise);

    const compacting = call('/conversations/compact', { body: '{}', method: 'POST' });

    await vi.waitFor(() => expect(client.compactConversations).toHaveBeenCalledTimes(2));

    const busy = await call('/conversations/compact/undo', { body: JSON.stringify({ ids: [id] }), method: 'POST' });

    expect(busy.status).toBe(409);
    await expect(busy.json()).resolves.toMatchObject({ error: 'BUSY' });

    running.resolve({ message: 'Compacted 0 conversations.', ok: true });

    const compacted = await compacting;

    await expect(compacted.json()).resolves.toEqual({ message: 'Compacted 0 conversations.', ok: true });

    const getOnPost = await call('/conversations/compact/undo');
    const postOnGet = await call('/conversations/backups', { method: 'POST' });

    expect(getOnPost.headers.get('Allow')).toBe('POST');
    expect(postOnGet.headers.get('Allow')).toBe('GET');
  });

  it('returns a native localized status, with a private summary and a refresh action', async () => {
    const client = mockClient();

    const { call } = await start(undefined, client);

    const snapshot = await client.getAccount();

    vi.mocked(client.getAccount).mockResolvedValueOnce({
      ...snapshot,
      auth: { account: 'private@example.com', signedIn: true, summary: 'Signed in' },
      usage: {
        groups: [{
          buckets: [
            { id: 'gemini-weekly', window: 'weekly' },
            { id: 'gemini-5h', remaining_fraction: 0.05, reset_time: '2026-12-25T00:00:00Z', window: '5h' },
          ],
          name: 'Gemini',
        }],
        ok: true,
      },
    });

    const response = await call('/status?locale=es');
    const view = guestStatusViewSchema.parse(await response.json());

    expect(view.summary).toContain('5h 95%');
    expect(view.rows[0]).toMatchObject({ content: { value: 95 } });

    expect(view.rows[0]).toMatchObject({
      tooltip: new Date('2026-12-25T00:00:00Z').toLocaleString('es', { dateStyle: 'full', timeStyle: 'long' }),
    });

    expect(view.rows[1]).toMatchObject({ id: 'gemini-weekly' });
    expect(view.rows[2]).toMatchObject({ id: 'account' });
    expect(view.rows[3]).toMatchObject({ id: 'server', value: spanish.services.inactive });
    expect(JSON.stringify(view)).not.toContain('private@example.com');

    const account = await call('/account');

    expect(await account.json()).toMatchObject({ machine: expect.any(String) });
    expect(view).not.toHaveProperty('machine');

    const refreshed = await call('/status', { body: '{"id":"refresh"}', method: 'POST' });

    expect(refreshed.status).toBe(200);
    expect(client.getAccount).toHaveBeenLastCalledWith(true);

    const unknown = await call('/status', { body: '{"id":"unknown"}', method: 'POST' });

    expect(unknown.status).toBe(400);
  });

  it('routes all Panel and Work Status endpoints to the agy client and validates bodies', async () => {
    const client = mockClient();

    const { call } = await start(undefined, client);

    const getPaths = [
      '/account',
      '/conversations',
      '/conversations?sort=age&limit=10',
      '/conversations?limit=bad',
      '/diagnostics',
      '/mcp',
      '/models',
      '/plugins',
      '/remote-control',
      '/services',
      '/updates',
    ];

    for (const path of getPaths) {
      const response = await call(path);

      expect(response.status).toBe(200);
    }

    const postCases: Array<[string, unknown]> = [
      ['/login/start', {}],
      ['/login/code', { code: '123' }],
      ['/login/cancel', {}],
      ['/logout', {}],
      ['/conversations/compact', {}],
      ['/conversations/compact', { ids: ['c19a9bfb-e005-4dbb-9908-c6fd17df0fef'] }],
      ['/conversations/clean', { dryRun: true }],
      ['/conversations/clean', { olderThan: '30d' }],
      ['/conversations/clean', { olderThan: '2w' }],
      ['/conversations/clean', { minSize: '50MB' }],
      ['/conversations/clean', { minSize: '1.5GB' }],
      ['/conversations/clean', { minSize: '0.5GB' }],
      ['/conversations/clean', { keepRecent: 1 }],
      ['/conversations/clean', { keepRecent: 0, olderThan: '30d' }],
      ['/conversations/clean', { dryRun: true, keepRecent: 0 }],
      ['/conversations/clean', { ids: ['db54e69c-0942-43fa-9977-b774cec29ad1'] }],
      ['/remote-control', { action: 'start' }],
      ['/remote-control', { action: 'start', name: '  Work laptop  ', session: true }],
      ['/remote-control', { action: 'stop' }],
      ['/services/server', { action: 'restart' }],
      ['/mcp/add', { name: 'fs', target: 'npx', type: 'stdio' }],
      ['/mcp/add', { args: ['-y', '@modelcontextprotocol/server-filesystem'], name: 'fs', target: 'npx', type: 'stdio' }],
      ['/mcp/toggle', { enabled: true, name: 'fs' }],
      ['/mcp/remove', { name: 'fs' }],
      ['/plugins/toggle', { enabled: false, name: 'demo' }],
      ['/plugins/install', { target: 'demo' }],
      ['/plugins/validate', { target: '/work/my plugin.zip' }],
      ['/plugins/uninstall', { name: 'demo' }],
      ['/plugins/import', { source: 'claude' }],
      ['/update', {}],
    ];

    for (const [path, payload] of postCases) {
      const response = await call(path, { body: JSON.stringify(payload), method: 'POST' });

      expect(response.status).toBe(200);
    }

    expect(client.setRemoteControl).toHaveBeenCalledWith({ action: 'start', name: 'Work laptop', session: true });
    expect(client.setServer).toHaveBeenCalledExactlyOnceWith('restart');

    vi.mocked(client.getServices).mockResolvedValueOnce(null);

    const missing = await call('/services?fresh=1');

    expect(missing.status).toBe(502);

    await expect(missing.json()).resolves.toEqual({ error: 'AGY_FAILED', message: 'Could not read CLI services.' });
    expect(client.validatePlugin).toHaveBeenCalledExactlyOnceWith('/work/my plugin.zip');

    const invalidPosts = [
      '/login/code',
      '/conversations/compact',
      '/conversations/clean',
      '/remote-control',
      '/mcp/add',
      '/mcp/toggle',
      '/mcp/remove',
      '/plugins/toggle',
      '/plugins/install',
      '/plugins/validate',
      '/plugins/uninstall',
      '/plugins/import',
    ];

    for (const path of invalidPosts) {
      const response = await call(path, { body: 'not-json', method: 'POST' });

      expect(response.status).toBe(400);
    }

    // Anything agy could read as a flag, a second line or an empty value is refused before agy runs.
    const invalidBodies: Array<[string, unknown]> = [
      ['/login/code', { code: '' }],
      ['/login/code', { code: ' '.repeat(3) }],
      ['/login/code', { code: 'abc\ndef' }],
      ['/login/code', { code: 'x'.repeat(513) }],
      ['/conversations/compact', { ids: ['--undo'] }],
      ['/conversations/compact', { ids: ['--------'] }],
      ['/conversations/compact', { ids: ['abc'] }],
      ['/conversations/clean', {}],
      ['/conversations/clean', { ids: [] }],
      ['/conversations/clean', { keepRecent: -1 }],
      ['/conversations/clean', { keepRecent: 0 }],
      ['/conversations/clean', { dryRun: false, keepRecent: 0 }],
      ['/conversations/clean', { keepRecent: 1.5 }],
      ['/conversations/clean', { olderThan: '--yes' }],
      ['/conversations/clean', { minSize: '' }],
      ['/conversations/clean', { olderThan: '0d' }],
      ['/conversations/clean', { minSize: '0' }],
      ['/conversations/clean', { minSize: '05MB' }],
      ['/conversations/clean', { minSize: '1.GB' }],
      ['/conversations/clean', { minSize: '0.0GB' }],
      ['/conversations/clean', { minSize: '00.5GB' }],
      ['/conversations/clean', { ids: ['--dry-run'] }],
      ['/mcp/add', { name: '--type', target: 'npx', type: 'stdio' }],
      ['/mcp/add', { name: 'fs', target: '-x', type: 'stdio' }],
      ['/mcp/add', { name: '  ', target: 'npx', type: 'stdio' }],
      ['/mcp/add', { args: ['ok', 'bad\u{1B}[0m'], name: 'fs', target: 'npx', type: 'stdio' }],
      ['/mcp/add', { name: 'fs\u{7F}', target: 'npx', type: 'stdio' }],
      ['/mcp/toggle', { enabled: true, name: '-fs' }],
      ['/mcp/remove', { name: '--all' }],
      ['/plugins/install', { target: '--force' }],
      ['/plugins/validate', { target: '--force' }],
      ['/plugins/validate', { target: 'https://example.com/plugin.zip' }],
      ['/plugins/validate', { target: '//example.com/share/plugin.zip' }],
      ['/plugins/validate', { target: '/work/marketplace.json' }],
      ['/plugins/validate', { target: 'relative/path' }],
      ['/remote-control', { action: 'start', name: '--help' }],
      ['/remote-control', { action: 'start', name: 'a\nb' }],
      ['/remote-control', { action: 'start', session: 'yes' }],
      ['/remote-control', { action: 'stop', name: 'host' }],
      ['/remote-control', { action: 'stop', session: true }],
      ['/services/server', { action: 'restart', force: true }],
      ['/services/server', { action: 'run' }],
      ['/plugins/uninstall', { name: '-x' }],
      ['/plugins/toggle', { enabled: true, name: 'a\tb' }],
    ];

    for (const [path, payload] of invalidBodies) {
      const response = await call(path, { body: JSON.stringify(payload), method: 'POST' });

      expect({ path, payload, status: response.status }).toEqual({ path, payload, status: 400 });
      await expect(response.json()).resolves.toMatchObject({ error: 'INVALID_BODY' });
    }

    expect(client.submitLoginCode).toHaveBeenCalledTimes(1);
    expect(client.addMcpServer).toHaveBeenCalledTimes(2);

    // Names and codes are trimmed before they reach the client.
    await call('/login/code', { body: JSON.stringify({ code: '  4/0AQ-code \n' }), method: 'POST' });
    expect(client.submitLoginCode).toHaveBeenLastCalledWith('4/0AQ-code');

    await call('/mcp/remove', { body: JSON.stringify({ name: ' fs ' }), method: 'POST' });
    expect(client.removeMcpServer).toHaveBeenLastCalledWith('fs');

    // The conversations limit is clamped to 0..500, and a bad one is 20.
    for (const [query, limit] of [['limit=0', 0], ['limit=9999', 500], ['limit=-1', 20], ['limit=bad', 20]] as const) {
      await call(`/conversations?${query}`);
      expect(client.listConversations).toHaveBeenLastCalledWith('size', limit, false);
    }

    const unknownGet = await call('/unknown');
    const unknownPost = await call('/unknown', { method: 'POST' });
    const unknownPut = await call('/account', { method: 'PUT' });
    const getOnPost = await call('/login/start');
    const putOnBoth = await call('/remote-control', { method: 'PUT' });
    const healthPost = await call('/health', { method: 'POST' });

    expect(unknownGet.status).toBe(404);
    expect(unknownPost.status).toBe(404);
    expect(unknownPut.status).toBe(405);
    expect(unknownPut.headers.get('Allow')).toBe('GET');
    expect(getOnPost.status).toBe(405);
    expect(getOnPost.headers.get('Allow')).toBe('POST');
    expect(putOnBoth.headers.get('Allow')).toBe('GET, POST');
    expect(healthPost.headers.get('Allow')).toBe('GET');

    vi.mocked(client.getAccount).mockRejectedValueOnce(new Error('boom'));

    const failedError = await call('/account');

    expect(failedError.status).toBe(500);

    vi.mocked(client.getAccount).mockRejectedValueOnce('raw-failure');

    const failedRaw = await call('/account');

    expect(failedRaw.status).toBe(500);

    // A failure after the answer started closes the connection instead of writing a second answer.
    const unserializable: DiagnosticsSnapshot = {
      get agyVersion(): string {
        throw new Error('not serializable');
      },
      binaryPath: null,
      bundledPluginVersion: '0.13.1',
      changelogNotes: [],
      extensionVersion: '0.9.0',
      globalPlugin: { hasDuplicate: false, location: null },
      installed: false,
    };

    vi.mocked(client.getDiagnostics).mockResolvedValueOnce(unserializable);

    await expect(call('/diagnostics')).rejects.toThrow('fetch failed');
  });

  it('answers a slow action as a pending job and its result on GET /jobs', async () => {
    const finished = Promise.withResolvers<CommandActionResult>();
    const update = vi.fn<AgyClient['runUpdate']>(() => finished.promise);

    const client = mockClient();

    vi.mocked(client.runUpdate).mockImplementation(update);

    const { call } = await start(undefined, client, createJobs({ replyWaitMs: 20 }));

    const first = await call('/update', { method: 'POST' });
    const pending: unknown = await first.json();

    expect(pending).toEqual({ jobId: expect.any(String), pending: true });

    if (typeof pending !== 'object' || pending === null || !('jobId' in pending) || typeof pending.jobId !== 'string') {
      throw new Error('Expected a pending job');
    }

    const { jobId } = pending;
    const again = await call('/update', { method: 'POST' });

    await expect(again.json()).resolves.toEqual(pending);
    expect(update).toHaveBeenCalledTimes(1);

    const polled = await call(`/jobs?id=${jobId}`);

    await expect(polled.json()).resolves.toEqual(pending);

    finished.resolve({ message: 'Updated to 1.5.30', ok: true });
    await new Promise((resolve) => setImmediate(resolve));

    const done = await call(`/jobs?id=${jobId}`);

    expect(done.status).toBe(200);
    await expect(done.json()).resolves.toEqual({ message: 'Updated to 1.5.30', ok: true });

    const unknown = await call('/jobs?id=nope');
    const missing = await call('/jobs');

    expect(unknown.status).toBe(404);
    expect(missing.status).toBe(404);
    await expect(unknown.json()).resolves.toEqual({ error: 'NOT_FOUND' });
  });

  it('refuses another action on a busy resource with 409 BUSY, and too many with 429 BUSY', async () => {
    const installed = Promise.withResolvers<CommandActionResult>();
    const client = mockClient();

    vi.mocked(client.installPlugin).mockImplementation(() => installed.promise);

    const { call } = await start(undefined, client, createJobs({ replyWaitMs: 20 }));

    const install = await call('/plugins/install', { body: JSON.stringify({ target: 'demo' }), method: 'POST' });

    await expect(install.json()).resolves.toMatchObject({ pending: true });

    const uninstall = await call('/plugins/uninstall', { body: JSON.stringify({ name: 'demo' }), method: 'POST' });

    expect(uninstall.status).toBe(409);

    await expect(uninstall.json()).resolves.toEqual({
      error: 'BUSY',
      message: 'agy is still running another action on plugin:demo.',
    });

    // Another plugin is free.
    const other = await call('/plugins/uninstall', { body: JSON.stringify({ name: 'other' }), method: 'POST' });

    expect(other.status).toBe(200);

    installed.resolve({ message: 'Installed demo', ok: true });

    const stuck = Promise.withResolvers<CommandActionResult>();

    const full = mockClient();

    vi.mocked(full.toggleMcpServer).mockImplementation(() => stuck.promise);

    const crowded = await start(undefined, full, createJobs({ replyWaitMs: 1 }));

    for (let index = 0; index < 16; index += 1) {
      const body = JSON.stringify({ enabled: true, name: `server-${index}` });

      await crowded.call('/mcp/toggle', { body, method: 'POST' });
    }

    const oneMore = JSON.stringify({ enabled: true, name: 'one-more' });
    const refused = await crowded.call('/mcp/toggle', { body: oneMore, method: 'POST' });

    expect(refused.status).toBe(429);
    await expect(refused.json()).resolves.toEqual({ error: 'BUSY', message: 'Too many agy actions are running.' });

    stuck.resolve({ message: 'done', ok: true });
  });
});
