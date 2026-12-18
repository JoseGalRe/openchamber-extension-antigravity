import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { t } from '../../openchamber/i18n/i18n.ts';
import { findAgy, runAgy, runAgyArgs, startAgyLogin } from '../cli/cli.ts';
import { createHelpProbe, createUsageReader } from '../usage/usage.ts';

import {
  createAgyClient,
  parseChangelogOutput,
  parseConversationsOutput,
  parseConversationsPreview,
  parseLoginStatus,
  parseMcpListOutput,
  parseModelsOutput,
  parsePluginsJson,
  parseRemoteControlStatus,
  parseVersionOutput,
} from './commands.ts';

import type { AgyBinary, AgyLoginHandle, AgyLoginState, AgyRun } from '../cli/cli.types.ts';
import type { UsageReading, UsageReadingOk } from '../usage/usage.types.ts';
import type { AgyClientOptions, GlobalPluginCheck } from './commands.types.ts';

const FAKE_AGY = fileURLToPath(new URL('../../../tests/fixtures/fake-agy.ts', import.meta.url));

const BINARY: AgyBinary = { identity: '/usr/local/bin/agy:100:1', path: '/usr/local/bin/agy' };

const SIGN_IN_URL = 'https://accounts.google.com/auth';

const OK_USAGE: UsageReadingOk = {
  groups: [
    {
      buckets: [{ id: 'gemini-5h', remaining_fraction: 0.9, reset_time: '2026-12-11T20:00:00Z', window: '5h' }],
      name: 'Gemini Models',
    },
  ],
  ok: true,
};

const folders: string[] = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { force: true, recursive: true })));
});

function exited(stdout: string, code = 0): AgyRun {
  return { code, kind: 'exited', stderr: '', stdout };
}

function helpAnswer(commands: readonly string[]): AgyRun {
  return exited(
    JSON.stringify({ command: { data: { commands: commands.map((name) => ({ name })) }, name: 'help' }, status: 'SUCCESS' }),
  );
}

function creditsAnswer(data: unknown, name = 'credits'): AgyRun {
  return exited(JSON.stringify({ command: { data, name }, status: 'SUCCESS' }));
}

function makeClient(overrides: Partial<AgyClientOptions> = {}) {
  const runArgs = vi.fn<AgyClientOptions['runArgs']>(() => Promise.resolve(exited('')));
  const runPrint = vi.fn<AgyClientOptions['runPrint']>(() => Promise.resolve(exited('')));
  const startLogin = vi.fn<AgyClientOptions['startLogin']>();

  const client = createAgyClient({
    bundledPluginVersion: '0.13.1',
    checkGlobalPlugin: () => Promise.resolve({ hasDuplicate: false, location: null }),
    extensionVersion: '0.9.0',
    locate: () => Promise.resolve(BINARY),
    probe: createHelpProbe(runPrint),
    runArgs,
    runPrint,
    startLogin,
    usage: { get: () => Promise.resolve(OK_USAGE), invalidate: vi.fn<() => void>() },
    ...overrides,
  });

  return { client, runArgs, runPrint, startLogin };
}

/**
 * A login handle the test drives: `finish` ends it as `agy` would.
 *
 * @param initial What `waitForUrl` resolves to; omitted, it never resolves.
 *
 * @returns The handle, its `cancel` spy, and `finish`.
 */
function fakeLogin(initial?: AgyLoginState) {
  const done = Promise.withResolvers<AgyLoginState>();
  const cancel = vi.fn<() => void>();

  let current: AgyLoginState = initial ?? { state: 'starting' };

  function finish(state: AgyLoginState): void {
    current = state;
    done.resolve(state);
  }

  const handle: AgyLoginHandle = {
    cancel,
    done: done.promise,
    status: () => current,
    submitCode: (code) => {
      finish(code === 'ok' ? { state: 'succeeded' } : { message: 'Sign-in failed: [code]', state: 'failed' });

      return done.promise;
    },
    waitForUrl: () => (initial ? Promise.resolve(initial) : new Promise<AgyLoginState>(() => {})),
  };

  return { cancel, finish, handle };
}

/**
 * Lets every pending promise reaction run.
 *
 * @returns Resolves on the next turn of the event loop.
 */
function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe('parsers', () => {
  it('parses login status output', () => {
    expect(parseLoginStatus('Signed in as dev@example.com (Google OAuth).\n', '', 0)).toEqual({
      account: 'dev@example.com',
      method: 'Google OAuth',
      signedIn: true,
      summary: 'Signed in as dev@example.com (Google OAuth).',
    });

    expect(parseLoginStatus('Signed in as dev@example.com\n', '', 0)).toEqual({
      account: 'dev@example.com',
      signedIn: true,
      summary: 'Signed in as dev@example.com',
    });

    expect(parseLoginStatus('Signed in as .', '', 0)).toEqual({
      signedIn: true,
      summary: 'Signed in as .',
    });

    expect(parseLoginStatus('Authenticated\n', '', 0)).toEqual({
      signedIn: true,
      summary: 'Authenticated',
    });

    expect(parseLoginStatus('', '', 0)).toEqual({
      signedIn: true,
      summary: '',
    });

    expect(parseLoginStatus('', 'Not authenticated\n', 1)).toEqual({
      signedIn: false,
      summary: 'Not authenticated',
    });

    expect(parseLoginStatus('', '', 1)).toEqual({
      signedIn: false,
      summary: '',
    });
  });

  it('parses models output as agy 1.5.29 prints it', () => {
    expect(parseModelsOutput('Fetching available models...\ngemini-4-neon-high\tGemini 4 Neon (High)\n')).toEqual([
      { id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' },
    ]);
  });

  it('parses models output', () => {
    const output = [
      'Fetching available models...',
      '',
      'gemini-4-neon-high\tGemini 4 Neon (High)',
      'claude-opus-5-5-medium\tClaude Opus 5.5 (Medium)',
      '\tmissing-id',
      'missing-name\t',
      'bad-line-without-tab',
    ].join('\n');

    expect(parseModelsOutput(output)).toEqual([
      { id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' },
      { id: 'claude-opus-5-5-medium', name: 'Claude Opus 5.5 (Medium)' },
    ]);
  });

  it('parses conversations output', () => {
    const output = [
      'Saved conversations: 0',
      'Saved conversations: 134 (total 127.2 MB)',
      '',
      'ID                                    SIZE     MODIFIED          STATUS  TITLE',
      'c19a9bfb-e005-4dbb-9908-c6fd17df0fef  29.7 MB  2026-12-08 16:57  idle    Review Code',
      '8008b385-db2e-48cf-820a-d753c32e7f7f  11.1 MB  2026-12-07 18:03  active  ',
    ].join('\n');

    expect(parseConversationsOutput(output)).toEqual({
      items: [
        {
          id: 'c19a9bfb-e005-4dbb-9908-c6fd17df0fef',
          modified: '2026-12-08 16:57',
          size: '29.7 MB',
          status: 'idle',
          title: 'Review Code',
        },
        {
          id: '8008b385-db2e-48cf-820a-d753c32e7f7f',
          modified: '2026-12-07 18:03',
          size: '11.1 MB',
          status: 'active',
          title: '',
        },
      ],
      totalCount: 134,
      totalSize: '127.2 MB',
    });
  });

  it('parses the dry runs of clean and compact as agy 1.5.29 prints them', () => {
    const clean = [
      'Matched 43 conversation(s) to delete (20.0 MB on disk):',
      '  ID                                    SIZE      MODIFIED    ROLE  TITLE',
      '  4c160691-1f17-4c7f-874b-e54cae25880f  2.5 MB    2026-11-25  main  Google Translate App Troubleshooting',
      '  3e97158f-e4fd-4c52-af83-e4eb1080e165  384.0 KB  2026-11-24  main  (untitled)',
      '',
      'Dry run only; no changes made.',
    ].join('\n');

    expect(parseConversationsPreview(clean)).toEqual({
      count: 43,
      items: [
        {
          id: '4c160691-1f17-4c7f-874b-e54cae25880f',
          modified: '2026-11-25',
          size: '2.5 MB',
          title: 'Google Translate App Troubleshooting',
        },
        { id: '3e97158f-e4fd-4c52-af83-e4eb1080e165', modified: '2026-11-24', size: '384.0 KB', title: '(untitled)' },
      ],
      totalSize: '20.0 MB',
    });

    const compact = [
      'Matched 3 conversation(s) to compact (52.7 MB on disk):',
      '  ID                                    SIZE     MODIFIED    TITLE',
      '  c19a9bfb-e005-4dbb-9908-c6fd17df0fef  29.7 MB  2026-12-08  Review Code For GitHub',
      'Originals are kept as backups in /home/someone/.gemini/antigravity-cli/conversations_precompact until you delete them.',
    ].join('\n');

    expect(parseConversationsPreview(compact)).toEqual({
      count: 3,
      items: [
        {
          id: 'c19a9bfb-e005-4dbb-9908-c6fd17df0fef',
          modified: '2026-12-08',
          size: '29.7 MB',
          title: 'Review Code For GitHub',
        },
      ],
      totalSize: '52.7 MB',
    });

    for (const none of ['No conversations matched.\n', 'No pre-compact backups found.\n', '']) {
      expect(parseConversationsPreview(none)).toEqual({ count: 0, items: [], totalSize: '0 B' });
    }
  });

  it('parses a preview it was not shown conservatively: rows without a header or a total', () => {
    const headerless = [
      'c19a9bfb-e005-4dbb-9908-c6fd17df0fef  29.7 MB  2026-12-08  Review  Code',
      'db54e69c-0942-43fa-9977-b774cec29ad1  12.0 MB  2026-12-11',
      'not-a-uuid  1 MB  2026-12-11  Skipped',
    ].join('\n');

    expect(parseConversationsPreview(headerless)).toEqual({
      count: 2,
      items: [
        { id: 'c19a9bfb-e005-4dbb-9908-c6fd17df0fef', modified: '2026-12-08', size: '29.7 MB', title: 'Review Code' },
        { id: 'db54e69c-0942-43fa-9977-b774cec29ad1', modified: '2026-12-11', size: '12.0 MB', title: '' },
      ],
      totalSize: '',
    });

    // Headers without a TITLE, SIZE or MODIFIED column, and a Matched line without a size.
    const id = 'c19a9bfb-e005-4dbb-9908-c6fd17df0fef';
    const odd = ['Matched 1 conversation(s) to delete:', 'ID  MODIFIED', `${id}  2026-12-08`].join('\n');

    expect(parseConversationsPreview(odd)).toEqual({
      count: 1,
      items: [{ id, modified: '2026-12-08', size: '', title: '' }],
      totalSize: '',
    });

    expect(parseConversationsPreview(`ID  SIZE\n${id}  1 MB\n`)).toEqual({
      count: 1,
      items: [{ id, modified: '', size: '1 MB', title: '' }],
      totalSize: '',
    });

    expect(parseConversationsPreview('Matched 0 conversation(s) to delete:\n')).toEqual({
      count: 0,
      items: [],
      totalSize: '0 B',
    });
  });

  it('parses remote-control status output', () => {
    expect(parseRemoteControlStatus('Daemon status: active\nSigned in as: remote@example.com\n')).toMatchObject({
      account: 'remote@example.com',
      active: true,
    });

    const inactive = [
      'Daemon status: inactive',
      'Check logs with: journalctl --user -u antigravity-cli-daemon.service -n 50',
      'Instance name: not assigned yet',
    ].join('\n');

    expect(parseRemoteControlStatus(inactive)).toEqual({
      active: false,
      instanceName: '',
      logHint: 'journalctl --user -u antigravity-cli-daemon.service -n 50',
      rawStatus: 'inactive',
    });

    expect(parseRemoteControlStatus('Daemon status: active\nInstance name: antigravity-desk\n')).toMatchObject({
      instanceName: 'antigravity-desk',
    });

    // agy 1.5.29 once the daemon has a name: stdout, then the log hint on stderr.
    const named = [
      'Daemon status: inactive',
      'Instance name: agamotto-deep-aurora (find it at https://antigravity.google.com)',
      'Check logs with: journalctl --user -u antigravity-cli-daemon.service -n 50',
    ].join('\n');

    expect(parseRemoteControlStatus(named)).toEqual({
      active: false,
      instanceName: 'agamotto-deep-aurora',
      instanceUrl: 'https://antigravity.google.com',
      logHint: 'journalctl --user -u antigravity-cli-daemon.service -n 50',
      rawStatus: 'inactive',
    });

    // Only an https page is kept; the name stays either way.
    for (const url of ['ftp://antigravity.google.com', 'javascript:alert(1)', 'https://']) {
      const status = parseRemoteControlStatus(`Instance name: desk (find it at ${url})\n`);

      expect(status.instanceName).toBe('desk');
      expect(status).not.toHaveProperty('instanceUrl');
    }

    const unnamed = 'Daemon status: inactive\nInstance name: not assigned yet; the daemon generates one on its first start.';

    expect(parseRemoteControlStatus(unnamed)).toEqual({
      active: false,
      instanceName: '',
      logHint: '',
      rawStatus: 'inactive',
    });

    // Without a user bus (no XDG_RUNTIME_DIR), agy 1.5.29 prints the error as the status.
    const noBus = 'Daemon status: Failed to connect to user scope bus via local transport: $XDG_RUNTIME_DIR not defined\n';

    expect(parseRemoteControlStatus(noBus)).toEqual({
      active: false,
      instanceName: '',
      logHint: '',
      rawStatus: noBus.slice('Daemon status: '.length).trim(),
    });

    expect(parseRemoteControlStatus('')).toMatchObject({ active: false, rawStatus: 'unknown' });

    expect(parseRemoteControlStatus('Daemon status: active\n')).toMatchObject({ active: true, rawStatus: 'active' });
    expect(parseRemoteControlStatus('Daemon status: running\n')).toMatchObject({ active: true, rawStatus: 'running' });
  });

  it('parses MCP list output conservatively', () => {
    expect(parseMcpListOutput('No MCP servers configured.\n')).toEqual([]);

    const output = [
      'NAME    TYPE    STATUS    TARGET',
      'fs      stdio   enabled   npx -y server-fs',
      'api     http    disabled  https://example.com/mcp',
      'old\thttp\t(disabled)\thttps://example.com/old',
      'proxy   http    https://example.com/disabled',
      'Configured servers:',
      ' '.repeat(3),
    ].join('\n');

    expect(parseMcpListOutput(output)).toEqual([
      { detail: 'stdio · enabled · npx -y server-fs', enabled: true, name: 'fs' },
      { detail: 'http · disabled · https://example.com/mcp', enabled: false, name: 'api' },
      { detail: 'http · (disabled) · https://example.com/old', enabled: false, name: 'old' },
      { detail: 'http · https://example.com/disabled', enabled: true, name: 'proxy' },
    ]);
  });

  it('parses plugins JSON output', () => {
    expect(parsePluginsJson('[]')).toEqual([]);
    expect(parsePluginsJson('not json')).toEqual([]);
    expect(parsePluginsJson('{"bad":true}')).toEqual([]);

    expect(
      parsePluginsJson(
        JSON.stringify([
          { description: 'Desc', enabled: false, name: 'alpha', source: 'market', version: '1.0.0' },
          { name: 'beta' },
        ]),
      ),
    ).toEqual([
      { description: 'Desc', enabled: false, name: 'alpha', source: 'market', version: '1.0.0' },
      { enabled: true, name: 'beta' },
    ]);
  });

  it('parses changelog output for the latest version only', () => {
    const bullets = Array.from({ length: 12 }, (_, index) => `· Change ${index + 1}`);
    const output = ['1.5.29:', '', ...bullets, '1.5.28:', '- Older change'].join('\n');

    const parsed = parseChangelogOutput(output);

    expect(parsed.version).toBe('1.5.29');
    expect(parsed.notes).toEqual(bullets.map((bullet) => bullet.slice(2)));

    expect(parseChangelogOutput('1.5.28:\n- Only dash\n')).toEqual({ notes: ['Only dash'], version: '1.5.28' });
    expect(parseChangelogOutput('no version here')).toEqual({ notes: [], version: null });
  });

  it('parses the version agy --version prints', () => {
    expect(parseVersionOutput('1.5.29\n')).toBe('1.5.29');
    expect(parseVersionOutput('agy version 1.5.30 (abc)\n')).toBe('1.5.30');
    expect(parseVersionOutput('unknown\n')).toBeNull();
  });
});

describe('createAgyClient', () => {
  it('checks the current executable against a shared numeric release without installing it', async () => {
    const fetchRelease = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('# Changelog\n\n## 1.10.0\n'));

    vi.stubGlobal('fetch', fetchRelease);

    const { client, runArgs } = makeClient();

    runArgs.mockResolvedValueOnce(exited('1.9.2\n')).mockResolvedValueOnce(exited('1.10.0'));
    await expect(client.getUpdate()).resolves.toEqual({ available: true, installed: '1.9.2', published: '1.10.0' });
    await expect(client.getUpdate()).resolves.toMatchObject({ available: false, installed: '1.10.0' });
    expect(fetchRelease).toHaveBeenCalledTimes(1);
    expect(runArgs).toHaveBeenCalledWith(BINARY, ['--version'], 3000);

    runArgs.mockResolvedValueOnce(exited('1.6.0-dev')).mockResolvedValueOnce(exited('', 1));
    await expect(client.getUpdate()).resolves.toMatchObject({ installed: null, published: null });
    await expect(client.getUpdate()).resolves.toMatchObject({ installed: null, published: null });
  });

  it('never starts a server or a network request for a missing or unrecognized CLI', async () => {
    const missing = makeClient({ locate: () => Promise.resolve(null) });

    await expect(missing.client.getServices()).resolves.toBeNull();
    await expect(missing.client.getUpdate()).resolves.toMatchObject({ available: false, installed: null });
    await expect(missing.client.setServer('start')).resolves.toMatchObject({ ok: false });
    expect(missing.runArgs).not.toHaveBeenCalled();

    const { client, runArgs } = makeClient();

    runArgs.mockResolvedValueOnce(exited('', 1));
    await expect(client.getServices()).resolves.toBeNull();
    await expect(client.setServer('restart')).resolves.toMatchObject({ ok: false });
    expect(runArgs).toHaveBeenCalledTimes(2);
  });

  it('checks server support, limits status to public fields and waits on restart', async () => {
    const { client, runArgs } = makeClient();
    const help = exited('Available subcommands:\n  server  Shared server\n');
    const active = exited('Status: active\nServer version: 1.6.0\nActive turns: 2\nPrivate conversation title');

    runArgs.mockResolvedValueOnce(help).mockResolvedValueOnce(active);

    await expect(client.getServices()).resolves.toEqual({
      server: 'active',
      serverVersion: '1.6.0',
      turns: 2,
    });

    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['server', 'status'], 8000);

    runArgs.mockResolvedValueOnce(help).mockResolvedValueOnce(active).mockResolvedValueOnce(exited('Restarted'));
    await expect(client.setServer('restart')).resolves.toMatchObject({ ok: true });
    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['server', 'restart', '--wait'], 60_000);

    runArgs.mockResolvedValueOnce(help).mockResolvedValueOnce(exited('Status: inactive\n'));
    await expect(client.getServices()).resolves.toMatchObject({ server: 'inactive', turns: null });

    runArgs
      .mockResolvedValueOnce(help)
      .mockResolvedValueOnce(exited('Status: inactive\n'))
      .mockResolvedValueOnce(exited('Started'));

    await client.setServer('start');
    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['server', 'start'], 60_000);

    runArgs.mockResolvedValueOnce(help).mockResolvedValueOnce(exited('Unexpected'));
    await expect(client.setServer('stop')).resolves.toMatchObject({ ok: false });
    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['server', 'status'], 8000);

    runArgs.mockResolvedValueOnce(help).mockResolvedValueOnce(active);
    await expect(client.setServer('start')).resolves.toMatchObject({ ok: false });
    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['server', 'status'], 8000);

    runArgs.mockResolvedValueOnce(exited('Available subcommands:\n  usage  Show quota\n'));
    await expect(client.setServer('stop')).resolves.toMatchObject({ ok: false });
    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['--help'], 3000);
  });

  it('reads account with credits guarded by the shared /help probe and handles missing agy', async () => {
    const missing = makeClient({ locate: () => Promise.resolve(null) });

    await expect(missing.client.getAccount()).resolves.toMatchObject({
      auth: { signedIn: false },
      binaryPath: null,
      credits: null,
      installed: false,
    });

    const { client, runArgs, runPrint } = makeClient();

    runArgs.mockResolvedValueOnce(exited('Signed in as dev@example.com (Google OAuth).\n'));

    runPrint
      .mockResolvedValueOnce(helpAnswer(['credits']))
      .mockResolvedValueOnce(creditsAnswer({ remaining_credits: 42, upgrade_uri: 'https://antigravity.google/g1-upgrade' }));

    const first = await client.getAccount();

    expect(first).toMatchObject({
      auth: { account: 'dev@example.com', method: 'Google OAuth', signedIn: true },
      binaryPath: BINARY.path,
      credits: { remainingCredits: 42, upgradeUri: 'https://antigravity.google/g1-upgrade' },
      installed: true,
    });

    // The probe is cached per build: a fresh read runs /credits only; credits without upgrade_uri also work.
    runArgs.mockResolvedValueOnce(exited('Signed in as dev@example.com (Google OAuth).\n'));
    runPrint.mockResolvedValueOnce(creditsAnswer({ remaining_credits: 0 }));

    const second = await client.getAccount(true);

    expect(second.credits).toEqual({ remainingCredits: 0 });
    expect(runPrint.mock.calls.map((call) => call[1])).toEqual(['/help', '/credits', '/credits']);
  });

  it('handles /help and /credits edge cases gracefully', async () => {
    const cases: Array<{ creditsRun?: AgyRun; helpRun: AgyRun }> = [
      { helpRun: { kind: 'timeout' } },
      { helpRun: exited('not-json') },
      { helpRun: exited(JSON.stringify({ status: 'ERROR' })) },
      { helpRun: helpAnswer([]) },
      { creditsRun: exited('bad-json'), helpRun: helpAnswer(['credits']) },
      { creditsRun: { kind: 'failed', message: 'ENOENT' }, helpRun: helpAnswer(['credits']) },
      { creditsRun: creditsAnswer({ remaining_credits: 'bad' }), helpRun: helpAnswer(['credits']) },
    ];

    for (const testCase of cases) {
      const { client, runArgs, runPrint } = makeClient();

      runArgs.mockResolvedValueOnce(exited('Signed in as dev@example.com\n'));
      runPrint.mockResolvedValueOnce(testCase.helpRun);

      if (testCase.creditsRun) {
        runPrint.mockResolvedValueOnce(testCase.creditsRun);
      }

      const account = await client.getAccount();

      expect(account.credits).toBeNull();
    }

    // Signed-out or timed-out login --status skips /credits.
    const { client, runArgs, runPrint } = makeClient();

    runArgs.mockResolvedValueOnce({ kind: 'timeout' });

    await expect(client.getAccount()).resolves.toMatchObject({
      auth: { error: t('cli.timeout', { action: 'login --status' }), signedIn: false, summary: '' },
      credits: null,
    });

    expect(runPrint).not.toHaveBeenCalled();
  });

  it('never asks /credits again after a timeout, and nothing again after a model turn', async () => {
    const slow = makeClient();

    slow.runArgs.mockResolvedValue(exited('Signed in as dev@example.com\n'));
    slow.runPrint.mockResolvedValueOnce(helpAnswer(['credits', 'usage'])).mockResolvedValueOnce({ kind: 'timeout' });

    await expect(slow.client.getAccount()).resolves.toMatchObject({ credits: null });
    await expect(slow.client.getAccount(true)).resolves.toMatchObject({ credits: null });
    expect(slow.runPrint.mock.calls.map((call) => call[1])).toEqual(['/help', '/credits']);

    const turned = makeClient();
    const probe = createHelpProbe(turned.runPrint);
    const client = createAgyClient({
      bundledPluginVersion: '0.13.1',
      checkGlobalPlugin: () => Promise.resolve({ hasDuplicate: false, location: null }),
      extensionVersion: '0.9.0',
      locate: () => Promise.resolve(BINARY),
      probe,
      runArgs: turned.runArgs,
      runPrint: turned.runPrint,
      startLogin: turned.startLogin,
      usage: { get: () => Promise.resolve(OK_USAGE), invalidate: vi.fn<() => void>() },
    });

    turned.runArgs.mockResolvedValue(exited('Signed in as dev@example.com\n'));
    turned.runPrint.mockResolvedValueOnce(helpAnswer(['credits', 'usage'])).mockResolvedValueOnce(creditsAnswer({}, 'other'));

    await expect(client.getAccount()).resolves.toMatchObject({ credits: null });

    await expect(probe.check(BINARY)).resolves.toMatchObject({
      error: t('quota.not-command', { label: '/credits' }),
      fit: false,
    });

    await expect(client.getAccount(true)).resolves.toMatchObject({ credits: null });
    expect(turned.runPrint).toHaveBeenCalledTimes(2);
  });

  it('manages the interactive --no-browser login lifecycle and logout', async () => {
    const missing = makeClient({ locate: () => Promise.resolve(null) });

    await expect(missing.client.startLogin()).resolves.toEqual({
      message: t('cli.not-installed'),
      state: 'failed',
    });

    await expect(missing.client.submitLoginCode('abc')).resolves.toEqual({
      message: t('account.sign-in.not-started'),
      state: 'failed',
    });

    const { client, runArgs, startLogin } = makeClient();
    const first = fakeLogin({ state: 'awaiting-code', url: SIGN_IN_URL });

    startLogin.mockReturnValueOnce(first.handle);
    runArgs.mockResolvedValue(exited('', 1));

    await expect(client.startLogin()).resolves.toEqual({ state: 'awaiting-code', url: SIGN_IN_URL });
    await expect(client.getAccount()).resolves.toMatchObject({ login: { state: 'awaiting-code' } });

    // A finished login leaves the client, but its final state stays visible to the account until the next start.
    await expect(client.submitLoginCode('ok')).resolves.toEqual({ state: 'succeeded' });
    await expect(client.getAccount()).resolves.toMatchObject({ login: { state: 'succeeded' } });
    expect(runArgs).toHaveBeenCalledTimes(2);

    await expect(client.submitLoginCode('again')).resolves.toMatchObject({ state: 'failed' });

    // Starting again cancels the login in progress; its late end changes nothing.
    const second = fakeLogin({ state: 'awaiting-code', url: SIGN_IN_URL });
    const third = fakeLogin({ state: 'awaiting-code', url: SIGN_IN_URL });

    startLogin.mockReturnValueOnce(second.handle).mockReturnValueOnce(third.handle);

    await client.startLogin();
    await client.startLogin();

    expect(second.cancel).toHaveBeenCalledTimes(1);

    second.finish({ message: 'killed', state: 'failed' });
    await flush();

    await expect(client.getAccount(true)).resolves.toMatchObject({ login: { state: 'awaiting-code' } });

    runArgs.mockResolvedValueOnce(exited('Signed out.\n'));
    await expect(client.logout()).resolves.toEqual({ message: 'Signed out.', ok: true });
    expect(third.cancel).toHaveBeenCalledTimes(1);
    await expect(client.getAccount()).resolves.toMatchObject({ login: null });
  });

  it('lets only the latest sign-in start win, and a cancel stop a start still looking for agy', async () => {
    const located: Array<(binary: AgyBinary | null) => void> = [];

    function locate(): Promise<AgyBinary | null> {
      const { promise, resolve } = Promise.withResolvers<AgyBinary | null>();

      located.push(resolve);

      return promise;
    }

    const { client, startLogin } = makeClient({ locate });
    const login = fakeLogin({ state: 'awaiting-code', url: SIGN_IN_URL });

    startLogin.mockReturnValue(login.handle);

    const older = client.startLogin();
    const newer = client.startLogin();

    for (const resolve of located.splice(0)) {
      resolve(BINARY);
    }

    await expect(older).resolves.toEqual({ message: t('account.sign-in.superseded'), state: 'failed' });
    await expect(newer).resolves.toEqual({ state: 'awaiting-code', url: SIGN_IN_URL });
    expect(startLogin).toHaveBeenCalledTimes(1);

    const cancelled = client.startLogin();

    client.cancelLogin();
    located.shift()?.(BINARY);

    await expect(cancelled).resolves.toMatchObject({ state: 'failed' });
    expect(startLogin).toHaveBeenCalledTimes(1);
  });

  it('answers starting when agy prints no sign-in URL within 12 seconds, and keeps the login', async () => {
    vi.useFakeTimers();

    const { client, runArgs, startLogin } = makeClient();
    const slow = fakeLogin();

    startLogin.mockReturnValueOnce(slow.handle);
    runArgs.mockResolvedValue(exited('', 1));

    const started = client.startLogin();

    await vi.advanceTimersByTimeAsync(12_000);
    await expect(started).resolves.toEqual({ state: 'starting' });
    expect(slow.cancel).not.toHaveBeenCalled();

    await expect(client.getAccount()).resolves.toMatchObject({ login: { state: 'starting' } });
  });

  it('runs maintenance commands (conversations and remote-control)', async () => {
    const missing = makeClient({ locate: () => Promise.resolve(null) });

    await expect(missing.client.listConversations('size', 20)).resolves.toEqual({ items: [], totalCount: 0, totalSize: '0 B' });
    await expect(missing.client.getRemoteControl()).resolves.toMatchObject({ active: false, rawStatus: 'unavailable' });
    await expect(missing.client.compactConversations({})).resolves.toMatchObject({ ok: false });

    const { client, runArgs } = makeClient();

    runArgs.mockResolvedValueOnce(exited('Saved conversations: 1 (total 2.0 MB)\n'));
    await expect(client.listConversations('age', 10)).resolves.toEqual({ items: [], totalCount: 1, totalSize: '2.0 MB' });

    runArgs.mockResolvedValueOnce(exited('', 1));
    await expect(client.listConversations('size', 5)).resolves.toEqual({ items: [], totalCount: 0, totalSize: '0 B' });

    runArgs.mockResolvedValueOnce(exited('Compacted 2 conversations\n'));

    await expect(client.compactConversations({ ids: ['id-1'] })).resolves.toEqual({
      message: 'Compacted 2 conversations',
      ok: true,
    });

    runArgs.mockResolvedValueOnce(exited('Would remove 1\n'));

    await expect(
      client.cleanConversations({ dryRun: true, ids: ['id-1'], keepRecent: 5, minSize: '10MB', olderThan: '30d' }),
    ).resolves.toEqual({ message: 'Would remove 1', ok: true });

    expect(runArgs).toHaveBeenLastCalledWith(
      BINARY,
      [
        'conversations',
        'clean',
        '--yes',
        '--dry-run',
        '--older-than',
        '30d',
        '--min-size',
        '10MB',
        '--keep-recent',
        '5',
        'id-1',
      ],
      60_000,
    );

    runArgs.mockResolvedValueOnce(exited(''));

    await expect(client.cleanConversations({ keepRecent: 3 })).resolves.toEqual({
      message: t('cli.completed', { action: 'conversations clean' }),
      ok: true,
    });

    // agy 1.5.29 prints this error with exit code 0.
    runArgs.mockResolvedValueOnce(exited('Error: specify at least one filter (--older-than, --keep-recent, --min-size, …)\n'));

    await expect(client.cleanConversations({})).resolves.toMatchObject({
      message: expect.stringMatching(/^Error: specify/),
      ok: false,
    });

    runArgs.mockResolvedValueOnce(exited('Daemon status: active\n'));
    await expect(client.getRemoteControl()).resolves.toMatchObject({ active: true });

    // A failed fresh read keeps what was read last.
    runArgs.mockResolvedValueOnce({ kind: 'failed', message: 'ENOENT' });
    await expect(client.getRemoteControl(true)).resolves.toMatchObject({ active: true });

    runArgs.mockResolvedValueOnce({ kind: 'failed', message: 'EACCES' });

    await expect(client.setRemoteControl({ action: 'start' })).resolves.toEqual({
      message: t('cli.start-failed', { detail: 'EACCES' }),
      ok: false,
    });

    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['remote-control', 'start'], 12_000);

    runArgs.mockResolvedValueOnce({ kind: 'timeout' });
    await expect(client.getRemoteControl()).resolves.toMatchObject({ active: false, rawStatus: 'unavailable' });

    runArgs.mockResolvedValueOnce(exited('', 2));

    await expect(client.setRemoteControl({ action: 'stop' })).resolves.toEqual({
      message: t('cli.failed', { action: 'remote-control stop', code: '2' }),
      ok: false,
    });

    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['remote-control', 'stop'], 12_000);

    await client.setRemoteControl({ action: 'start', name: 'My machine', session: true });
    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['remote-control', 'start', '--session', '--name', 'My machine'], 12_000);
  });

  it('keeps strict plugin findings even when the CLI exits with a failure', async () => {
    const { client, runArgs } = makeClient();
    const target = '/work/my plugin.zip';

    const note = { file: 'plugin.json', message: 'no logo', severity: 'note' };

    const warning = { file: 'plugin.json', message: 'no version', severity: 'warning' };

    runArgs.mockResolvedValueOnce(exited(JSON.stringify({ findings: [note] })));

    await expect(client.validatePlugin(target)).resolves.toEqual({
      message: t('tools.plugins.validation-passed', { details: '\nnote: plugin.json — no logo' }),
      ok: true,
    });

    expect(runArgs).toHaveBeenCalledExactlyOnceWith(BINARY, ['plugin', 'validate', target, '--strict', '--json'], 12_000);

    runArgs.mockResolvedValueOnce(exited(JSON.stringify({ findings: [warning, note] }), 1));

    await expect(client.validatePlugin(target)).resolves.toEqual({
      message: t('tools.plugins.validation-failed', {
        details: '\nwarning: plugin.json — no version\nnote: plugin.json — no logo',
      }),
      ok: false,
    });

    runArgs.mockResolvedValueOnce(exited(JSON.stringify({ findings: [warning] })));
    await expect(client.validatePlugin(target)).resolves.toMatchObject({ ok: false });
  });

  it('fails closed when plugin validation cannot produce a report', async () => {
    const missing = makeClient({ locate: () => Promise.resolve(null) });
    const { client, runArgs } = makeClient();
    const target = '/work/plugin';

    await expect(missing.client.validatePlugin(target)).resolves.toMatchObject({ ok: false });

    runArgs.mockResolvedValueOnce({ kind: 'timeout' });

    await expect(client.validatePlugin(target)).resolves.toEqual({
      message: t('cli.timeout', { action: 'plugin validate' }),
      ok: false,
    });

    runArgs.mockResolvedValueOnce(exited('{}'));
    await expect(client.validatePlugin(target)).resolves.toMatchObject({ ok: false });

    runArgs.mockResolvedValueOnce(exited('not a report'));
    await expect(client.validatePlugin(target)).resolves.toEqual({ message: t('tools.plugins.no-report'), ok: false });

    runArgs.mockResolvedValueOnce({ code: 1, kind: 'exited', stderr: 'Unknown command\nUsage', stdout: '' });
    await expect(client.validatePlugin(target)).resolves.toEqual({ message: 'Unknown command', ok: false });
  });

  it('previews clean and compact, and answers why when agy gives no preview', async () => {
    const missing = makeClient({ locate: () => Promise.resolve(null) });

    await expect(missing.client.previewCleanConversations({ olderThan: '14d' })).resolves.toEqual({
      message: t('cli.not-installed'),
      ok: false,
    });

    await expect(missing.client.listCompactBackups()).resolves.toMatchObject({ ok: false });

    const { client, runArgs } = makeClient();
    const row = 'c19a9bfb-e005-4dbb-9908-c6fd17df0fef  29.7 MB  2026-12-08  Revisar';

    runArgs.mockResolvedValueOnce(exited(`Matched 1 conversation(s) to delete (29.7 MB on disk):\n${row}\n`));

    const cleanOptions = { ids: ['id-1'], keepRecent: 2, minSize: '1MB', olderThan: '14d' };

    await expect(client.previewCleanConversations(cleanOptions)).resolves.toEqual({
      ok: true,
      preview: {
        count: 1,
        items: [{ id: 'c19a9bfb-e005-4dbb-9908-c6fd17df0fef', modified: '2026-12-08', size: '29.7 MB', title: 'Revisar' }],
        totalSize: '29.7 MB',
      },
    });

    expect(runArgs).toHaveBeenLastCalledWith(
      BINARY,
      [
        'conversations',
        'clean',
        '--dry-run',
        '--yes',
        '--older-than',
        '14d',
        '--min-size',
        '1MB',
        '--keep-recent',
        '2',
        'id-1',
      ],
      12_000,
    );

    runArgs.mockResolvedValueOnce(exited('No conversations matched.\n'));

    await expect(client.previewCompactConversations({})).resolves.toEqual({
      ok: true,
      preview: { count: 0, items: [], totalSize: '0 B' },
    });

    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['conversations', 'compact', '--dry-run', '--yes'], 12_000);

    runArgs.mockResolvedValueOnce(exited('No conversations matched.\n'));
    await client.previewCompactConversations({ ids: ['id-2'] });
    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['conversations', 'compact', '--dry-run', '--yes', 'id-2'], 12_000);

    // agy 1.5.29 prints some errors with exit code 0; a timeout or a failed exit gives no preview either.
    runArgs
      .mockResolvedValueOnce(exited('Error: specify at least one filter\n'))
      .mockResolvedValueOnce({ kind: 'timeout' })
      .mockResolvedValueOnce(exited('', 3));

    await expect(client.previewCleanConversations({ olderThan: '1d' })).resolves.toEqual({
      message: 'Error: specify at least one filter',
      ok: false,
    });

    await expect(client.previewCompactConversations({})).resolves.toEqual({
      message: t('cli.timeout', { action: 'conversations compact --dry-run' }),
      ok: false,
    });

    await expect(client.previewCleanConversations({ olderThan: '1d' })).resolves.toEqual({
      message: t('cli.failed', { action: 'conversations clean --dry-run', code: '3' }),
      ok: false,
    });
  });

  it('lists the pre-compact backups from a cache that every conversations action empties', async () => {
    const { client, runArgs } = makeClient();
    const row = 'c19a9bfb-e005-4dbb-9908-c6fd17df0fef  29.7 MB  2026-12-08  A';
    const backups = `Matched 1 conversation(s) (29.7 MB on disk):\n${row}\n`;

    function listCalls(): unknown[] {
      return runArgs.mock.calls.filter((call) => call[1].includes('--delete-backups') && call[1].includes('--dry-run'));
    }

    runArgs.mockResolvedValue(exited(backups));

    await expect(client.listCompactBackups()).resolves.toMatchObject({ ok: true, preview: { count: 1, totalSize: '29.7 MB' } });
    await client.listCompactBackups();
    expect(listCalls()).toHaveLength(1);

    expect(runArgs).toHaveBeenLastCalledWith(
      BINARY,
      ['conversations', 'compact', '--delete-backups', '--dry-run', '--yes'],
      12_000,
    );

    runArgs.mockResolvedValueOnce(exited('Restored 1 conversation(s).\n'));

    await expect(client.undoCompactConversations(['id-1'])).resolves.toEqual({
      message: 'Restored 1 conversation(s).',
      ok: true,
    });

    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['conversations', 'compact', '--undo', '--yes', 'id-1'], 60_000);

    await client.listCompactBackups();
    expect(listCalls()).toHaveLength(2);

    runArgs.mockResolvedValueOnce(exited('Deleted 1 pre-compact backup(s).\n'));
    await expect(client.deleteCompactBackups({ ids: ['id-1'] })).resolves.toMatchObject({ ok: true });
    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['conversations', 'compact', '--delete-backups', '--yes', 'id-1'], 60_000);

    runArgs.mockResolvedValueOnce(exited('No pre-compact backups found.\n'));
    await client.deleteCompactBackups({});
    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['conversations', 'compact', '--delete-backups', '--yes'], 60_000);

    for (const act of [() => client.compactConversations({}), () => client.cleanConversations({ olderThan: '1d' })]) {
      const before = listCalls().length;

      await act();
      await client.listCompactBackups();
      expect(listCalls()).toHaveLength(before + 1);
    }

    // A failed fresh read answers the cached backups; with nothing cached, why it failed.
    runArgs.mockResolvedValueOnce({ kind: 'failed', message: 'ENOENT' });
    await expect(client.listCompactBackups(true)).resolves.toMatchObject({ ok: true });

    const fresh = makeClient();

    fresh.runArgs.mockResolvedValueOnce({ kind: 'failed', message: 'ENOENT' });

    await expect(fresh.client.listCompactBackups()).resolves.toEqual({
      message: t('cli.start-failed', { detail: 'ENOENT' }),
      ok: false,
    });
  });

  it('runs tools commands (models, mcp, plugins)', async () => {
    const missing = makeClient({ locate: () => Promise.resolve(null) });

    await expect(missing.client.listModels()).resolves.toEqual([]);
    await expect(missing.client.listMcpServers()).resolves.toEqual([]);
    await expect(missing.client.listPlugins()).resolves.toEqual([]);

    const { client, runArgs } = makeClient();

    runArgs.mockResolvedValueOnce(exited('gemini-4\tGemini 4\n'));
    await expect(client.listModels()).resolves.toEqual([{ id: 'gemini-4', name: 'Gemini 4' }]);

    // A failed read is not cached as an empty list: the last list stays.
    runArgs.mockResolvedValueOnce(exited('', 1));
    await expect(client.listModels(true)).resolves.toEqual([{ id: 'gemini-4', name: 'Gemini 4' }]);

    runArgs.mockResolvedValueOnce(exited('', 1));
    await expect(client.listMcpServers()).resolves.toEqual([]);

    runArgs.mockResolvedValueOnce(exited('fs  stdio  enabled\n'));
    await expect(client.listMcpServers()).resolves.toEqual([{ detail: 'stdio · enabled', enabled: true, name: 'fs' }]);

    runArgs.mockResolvedValueOnce(exited('Enabled fs\n'));
    await expect(client.toggleMcpServer('fs', true)).resolves.toEqual({ message: 'Enabled fs', ok: true });

    runArgs.mockResolvedValueOnce(exited('Disabled fs\n'));
    await expect(client.toggleMcpServer('fs', false)).resolves.toEqual({ message: 'Disabled fs', ok: true });

    runArgs.mockResolvedValueOnce(exited('Added fs\n'));

    await expect(client.addMcpServer({ args: ['-y', 'pkg'], name: 'fs', target: 'npx', type: 'stdio' })).resolves.toEqual({
      message: 'Added fs',
      ok: true,
    });

    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['mcp', 'add', '--type', 'stdio', 'fs', '--', 'npx', '-y', 'pkg'], 12_000);

    runArgs.mockResolvedValueOnce(exited('Added api\n'));

    await expect(client.addMcpServer({ name: 'api', target: 'https://example.com', type: 'http' })).resolves.toEqual({
      message: 'Added api',
      ok: true,
    });

    expect(runArgs).toHaveBeenLastCalledWith(
      BINARY,
      ['mcp', 'add', '--type', 'http', 'api', '--', 'https://example.com'],
      12_000,
    );

    runArgs.mockResolvedValueOnce(exited('Removed fs\n'));
    await expect(client.removeMcpServer('fs')).resolves.toEqual({ message: 'Removed fs', ok: true });

    runArgs.mockResolvedValueOnce(exited(JSON.stringify([{ name: 'demo' }])));
    await expect(client.listPlugins()).resolves.toEqual([{ enabled: true, name: 'demo' }]);

    runArgs.mockResolvedValueOnce(exited('Enabled demo\n'));
    await expect(client.togglePlugin('demo', true)).resolves.toEqual({ message: 'Enabled demo', ok: true });

    runArgs.mockResolvedValueOnce(exited('Disabled demo\n'));
    await expect(client.togglePlugin('demo', false)).resolves.toEqual({ message: 'Disabled demo', ok: true });

    runArgs.mockResolvedValueOnce(exited('Installed demo\n'));
    await expect(client.installPlugin('demo')).resolves.toEqual({ message: 'Installed demo', ok: true });

    runArgs.mockResolvedValueOnce(exited('Uninstalled demo\n'));
    await expect(client.uninstallPlugin('demo')).resolves.toEqual({ message: 'Uninstalled demo', ok: true });

    runArgs.mockResolvedValueOnce(exited('Imported from claude\n'));
    await expect(client.importPlugins('claude')).resolves.toEqual({ message: 'Imported from claude', ok: true });
  });

  it('runs diagnostics and update commands', async () => {
    const missing = makeClient({ locate: () => Promise.resolve(null) });

    await expect(missing.client.getDiagnostics()).resolves.toEqual({
      agyVersion: null,
      binaryPath: null,
      bundledPluginVersion: '0.13.1',
      changelogNotes: [],
      extensionVersion: '0.9.0',
      globalPlugin: { hasDuplicate: false, location: null },
      installed: false,
    });

    const { client, runArgs } = makeClient();

    runArgs.mockResolvedValueOnce(exited('', 1)).mockResolvedValueOnce(exited('', 1));

    await expect(client.getDiagnostics()).resolves.toMatchObject({
      agyVersion: null,
      changelogNotes: [],
      installed: true,
    });

    // The version comes from --version, the notes from changelog.
    runArgs.mockResolvedValueOnce(exited('1.5.30\n')).mockResolvedValueOnce(exited('1.5.29:\n· Improved speed\n'));

    await expect(client.getDiagnostics()).resolves.toMatchObject({
      agyVersion: '1.5.30',
      binaryPath: BINARY.path,
      changelogNotes: ['Improved speed'],
      installed: true,
    });

    expect(runArgs.mock.calls.slice(-2).map((call) => call[1])).toEqual([['--version'], ['changelog']]);

    runArgs.mockResolvedValueOnce(exited('Already up to date\n'));
    await expect(client.runUpdate()).resolves.toEqual({ message: 'Already up to date', ok: true });
    expect(runArgs).toHaveBeenLastCalledWith(BINARY, ['update'], 5 * 60_000);
  });

  it('serves cached reads immediately and refreshes stale entries in the background', async () => {
    let clock = 1000;
    const { client, runArgs } = makeClient({ now: () => clock });

    runArgs
      .mockResolvedValueOnce(exited('gemini-1\tGemini 1\n'))
      .mockResolvedValueOnce(exited('', 1))
      .mockResolvedValueOnce(exited('gemini-2\tGemini 2\n'));

    // First read populates cache; second read within TTL returns cached without calling agy.
    await expect(client.listModels()).resolves.toEqual([{ id: 'gemini-1', name: 'Gemini 1' }]);
    await expect(client.listModels()).resolves.toEqual([{ id: 'gemini-1', name: 'Gemini 1' }]);
    expect(runArgs).toHaveBeenCalledTimes(1);

    // Past TTL: the stale value answers and a refresh runs in the background; a failed one keeps the stale value.
    clock += 10 * 60_000;
    await expect(client.listModels()).resolves.toEqual([{ id: 'gemini-1', name: 'Gemini 1' }]);
    await flush();
    await expect(client.listModels()).resolves.toEqual([{ id: 'gemini-1', name: 'Gemini 1' }]);
    await flush();
    await expect(client.listModels()).resolves.toEqual([{ id: 'gemini-2', name: 'Gemini 2' }]);
    expect(runArgs).toHaveBeenCalledTimes(3);

    // Conversations cache also reuses entries for the same sort+limit key.
    runArgs.mockResolvedValueOnce(exited('Saved conversations: 1 (total 1.0 MB)\n'));
    await expect(client.listConversations('size', 20)).resolves.toEqual({ items: [], totalCount: 1, totalSize: '1.0 MB' });
    await expect(client.listConversations('size', 20)).resolves.toEqual({ items: [], totalCount: 1, totalSize: '1.0 MB' });
    expect(runArgs).toHaveBeenCalledTimes(4);
  });

  it('keeps the stale value when a background refresh rejects', async () => {
    let clock = 0;
    let isBroken = false;

    function checkGlobalPlugin(): Promise<GlobalPluginCheck> {
      return isBroken ? Promise.reject(new Error('EACCES')) : Promise.resolve({ hasDuplicate: false, location: null });
    }

    const { client, runArgs } = makeClient({ checkGlobalPlugin, now: () => clock });

    runArgs.mockResolvedValueOnce(exited('1.5.29\n')).mockResolvedValueOnce(exited('1.5.29:\n· One\n'));

    await expect(client.getDiagnostics()).resolves.toMatchObject({ agyVersion: '1.5.29' });

    isBroken = true;
    clock += 10 * 60_000;

    await expect(client.getDiagnostics()).resolves.toMatchObject({ agyVersion: '1.5.29' });
    await flush();
    await expect(client.getDiagnostics()).resolves.toMatchObject({ agyVersion: '1.5.29' });
    await expect(client.getDiagnostics(true)).rejects.toThrow('EACCES');
  });

  it('does not cache a read that an action invalidated while it ran', async () => {
    const lists: Array<(run: AgyRun) => void> = [];

    function runArgs(_binary: AgyBinary, args: readonly string[]): Promise<AgyRun> {
      if (args[1] !== 'list') {
        return Promise.resolve(exited('Enabled fs\n'));
      }

      const { promise, resolve } = Promise.withResolvers<AgyRun>();

      lists.push(resolve);

      return promise;
    }

    const { client } = makeClient({ runArgs });
    const before = client.listMcpServers();

    await flush();
    await client.toggleMcpServer('fs', true);

    const after = client.listMcpServers();

    await flush();
    expect(lists).toHaveLength(2);

    lists[0]?.(exited('fs  stdio  disabled\n'));
    await expect(before).resolves.toEqual([{ detail: 'stdio · disabled', enabled: false, name: 'fs' }]);

    lists[1]?.(exited('fs  stdio  enabled\n'));
    await expect(after).resolves.toEqual([{ detail: 'stdio · enabled', enabled: true, name: 'fs' }]);
    await expect(client.listMcpServers()).resolves.toEqual([{ detail: 'stdio · enabled', enabled: true, name: 'fs' }]);
    expect(lists).toHaveLength(2);
  });

  it('does not cache a missing agy, so installing it shows on the next read', async () => {
    let binary: AgyBinary | null = null;
    const { client, runArgs } = makeClient({ locate: () => Promise.resolve(binary) });

    await expect(client.listModels()).resolves.toEqual([]);
    await expect(client.getAccount()).resolves.toMatchObject({ installed: false });
    await expect(client.getRemoteControl()).resolves.toMatchObject({ rawStatus: 'unavailable' });
    await expect(client.getDiagnostics()).resolves.toMatchObject({ installed: false });
    expect(runArgs).not.toHaveBeenCalled();

    binary = BINARY;

    runArgs.mockImplementation((_binary, args) =>
      Promise.resolve(args[0] === 'models' ? exited('gemini-4\tGemini 4\n') : exited('Signed in as dev@example.com\n')));

    await expect(client.listModels()).resolves.toEqual([{ id: 'gemini-4', name: 'Gemini 4' }]);
    await expect(client.getAccount()).resolves.toMatchObject({ installed: true });
    await expect(client.getRemoteControl()).resolves.toMatchObject({ rawStatus: 'unknown' });
    await expect(client.getDiagnostics()).resolves.toMatchObject({ installed: true });
  });

  it('answers completing when agy takes more than 12 seconds with the code, and keeps the login', async () => {
    vi.useFakeTimers();

    const { client, startLogin } = makeClient();
    const done = Promise.withResolvers<AgyLoginState>();
    const slow = fakeLogin({ state: 'awaiting-code', url: SIGN_IN_URL });

    const handle: AgyLoginHandle = {
      ...slow.handle,
      done: done.promise,
      status: () => ({ state: 'completing', url: SIGN_IN_URL }),
      submitCode: () => done.promise,
    };

    startLogin.mockReturnValueOnce(handle);

    await client.startLogin();

    const submitted = client.submitLoginCode('slow-code');

    await vi.advanceTimersByTimeAsync(12_000);
    await expect(submitted).resolves.toEqual({ state: 'completing', url: SIGN_IN_URL });
  });

  it('refreshes the shared quota and daemon on sign-in and sign-out within their cache lifetimes', async () => {
    let isSignedIn = false;

    const usage = createUsageReader({
      locate: () => Promise.resolve(BINARY),
      run: () => Promise.reject(new Error('unexpected print command')),
      runArgs: (_binary, args) => {
        if (args[0] === '--help') {
          return Promise.resolve(exited('Available subcommands:\n  usage  Show quota\n'));
        }

        return Promise.resolve(isSignedIn ? creditsAnswer({ groups: OK_USAGE.groups }, 'usage') : exited('Signed out', 1));
      },
    });

    const { client, runArgs, startLogin } = makeClient({ usage });
    const login = fakeLogin({ state: 'awaiting-code', url: SIGN_IN_URL });

    startLogin.mockReturnValueOnce(login.handle);

    runArgs.mockImplementation((_binary, args) => {
      if (args[0] === 'remote-control') {
        return Promise.resolve(exited(`Daemon status: ${isSignedIn ? 'active' : 'inactive'}`));
      }

      return Promise.resolve(exited(isSignedIn ? 'Signed in as dev@example.com' : 'Signed out.'));
    });

    await expect(usage.get()).resolves.toMatchObject({ ok: false });
    await expect(client.getRemoteControl()).resolves.toMatchObject({ active: false });

    await client.startLogin();

    isSignedIn = true;

    login.finish({ state: 'succeeded' });
    await flush();
    await expect(client.getAccount()).resolves.toMatchObject({ usage: OK_USAGE });
    await expect(client.getRemoteControl()).resolves.toMatchObject({ active: true });

    isSignedIn = false;

    await client.logout();
    await expect(usage.get()).resolves.toMatchObject({ ok: false });
    await expect(client.getRemoteControl()).resolves.toMatchObject({ active: false });
  });

  it('forgets the account and models when a login ends, even a cancelled one', async () => {
    const { client, runArgs, startLogin } = makeClient();
    const login = fakeLogin({ state: 'awaiting-code', url: SIGN_IN_URL });

    startLogin.mockReturnValueOnce(login.handle);
    runArgs.mockResolvedValue(exited('Signed in as dev@example.com\n'));

    await client.startLogin();
    await client.getAccount();
    expect(runArgs).toHaveBeenCalledTimes(1);

    client.cancelLogin();
    login.finish({ message: 'Sign-in cancelled.', state: 'failed' });
    await flush();

    await client.getAccount();
    expect(runArgs).toHaveBeenCalledTimes(2);
  });

  it('forgets an account read that ran while logout ran', async () => {
    const loggedOut = Promise.withResolvers<AgyRun>();
    const statusReads: string[] = [];

    function runArgs(_binary: AgyBinary, args: readonly string[]): Promise<AgyRun> {
      if (args[0] === 'logout') {
        return loggedOut.promise;
      }

      statusReads.push(args.join(' '));

      return Promise.resolve(exited('Signed in as dev@example.com\n'));
    }

    const { client } = makeClient({ runArgs });
    const logout = client.logout();

    // A read during logout still sees the user signed in and caches it.
    await expect(client.getAccount()).resolves.toMatchObject({ auth: { signedIn: true } });
    await client.getAccount();
    expect(statusReads).toHaveLength(1);

    loggedOut.resolve(exited('Signed out.\n'));
    await expect(logout).resolves.toEqual({ message: 'Signed out.', ok: true });

    await client.getAccount();
    expect(statusReads).toHaveLength(2);
  });

  it('answers a late account read itself, not an older cached one', async () => {
    vi.useFakeTimers();

    let isUsageSlow = false;

    function readUsage(): Promise<UsageReading> {
      return isUsageSlow ? new Promise<UsageReading>(() => {}) : Promise.resolve(OK_USAGE);
    }

    const { client, runArgs } = makeClient({ usage: { get: readUsage, invalidate: vi.fn<() => void>() } });

    runArgs.mockResolvedValueOnce(exited('Signed in as old@example.com\n'));
    await expect(client.getAccount()).resolves.toMatchObject({ auth: { account: 'old@example.com' }, usage: { ok: true } });

    isUsageSlow = true;
    runArgs.mockResolvedValueOnce(exited('Signed in as new@example.com\n'));

    const late = client.getAccount(true);

    await vi.advanceTimersByTimeAsync(15_000);

    await expect(late).resolves.toMatchObject({
      auth: { account: 'new@example.com' },
      usage: { error: t('quota.timeout', { label: '/usage' }) },
    });

    // The partial read was not cached: the older complete one still answers a cached read.
    await expect(client.getAccount()).resolves.toMatchObject({ auth: { account: 'old@example.com' } });
  });

  it('bounds the account read to 15 seconds and does not cache what it left out', async () => {
    vi.useFakeTimers();

    let isUsageSlow = true;
    let isCreditsSlow = false;

    function readUsage(): Promise<UsageReading> {
      return isUsageSlow ? new Promise<UsageReading>(() => {}) : Promise.resolve(OK_USAGE);
    }

    const { client, runArgs, runPrint } = makeClient({ usage: { get: readUsage, invalidate: vi.fn<() => void>() } });

    runArgs.mockResolvedValue(exited('Signed in as dev@example.com\n'));

    runPrint.mockImplementation((_binary, slash) => {
      if (slash === '/help') {
        return Promise.resolve(helpAnswer(['credits']));
      }

      return isCreditsSlow ? new Promise<AgyRun>(() => {}) : Promise.resolve(creditsAnswer({ remaining_credits: 7 }));
    });

    const slowUsage = client.getAccount();

    await vi.advanceTimersByTimeAsync(15_000);

    await expect(slowUsage).resolves.toMatchObject({
      auth: { signedIn: true },
      credits: null,
      usage: { error: t('quota.timeout', { label: '/usage' }), ok: false },
    });

    isUsageSlow = false;
    isCreditsSlow = true;

    // Nothing was cached: the next read runs again, and now /credits is the late one.
    const slowCredits = client.getAccount();

    await vi.advanceTimersByTimeAsync(15_000);
    await expect(slowCredits).resolves.toMatchObject({ credits: null, usage: { ok: true } });
    expect(runArgs).toHaveBeenCalledTimes(2);
  });

  it('keeps at most eight conversation lists cached', async () => {
    const { client, runArgs } = makeClient();

    runArgs.mockResolvedValue(exited('Saved conversations: 1 (total 1.0 MB)\n'));

    for (let limit = 1; limit <= 9; limit += 1) {
      await client.listConversations('size', limit);
    }

    expect(runArgs).toHaveBeenCalledTimes(9);

    await client.listConversations('size', 9);
    expect(runArgs).toHaveBeenCalledTimes(9);

    await client.listConversations('size', 1);
    expect(runArgs).toHaveBeenCalledTimes(10);
  });
});

/**
 * An `agy` in a temporary folder that runs the fake.
 *
 * @returns The folder's `bin` and the fake's argument log.
 */
async function installFakeAgy(): Promise<{ bin: string; log: string }> {
  const folder = await mkdtemp(join(tmpdir(), 'antigravity-commands-'));
  const bin = join(folder, 'bin');

  folders.push(folder);
  await mkdir(bin);
  await writeFile(join(bin, 'agy'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGY}" "$@"\n`);
  await chmod(join(bin, 'agy'), 0o755);

  return { bin, log: join(folder, 'args.log') };
}

describe.skipIf(process.platform === 'win32')('createAgyClient through an agy process', () => {
  it('reads and acts with the real runners against the fake agy', async () => {
    const { bin, log } = await installFakeAgy();
    const env = { FAKE_AGY_LOG: log, PATH: bin, XDG_RUNTIME_DIR: bin };

    function locate(): Promise<AgyBinary | null> {
      return findAgy(env);
    }

    function runPrint(binary: AgyBinary, slash: string, timeoutMs: number): Promise<AgyRun> {
      return runAgy(binary, slash, timeoutMs, env);
    }

    function runArgs(binary: AgyBinary, args: readonly string[], timeoutMs: number): Promise<AgyRun> {
      return runAgyArgs(binary, args, timeoutMs, env);
    }

    function startLogin(binary: AgyBinary): AgyLoginHandle {
      return startAgyLogin(binary, env, 10_000);
    }

    const probe = createHelpProbe(runPrint);

    const client = createAgyClient({
      bundledPluginVersion: '0.13.1',
      checkGlobalPlugin: () => Promise.resolve({ hasDuplicate: false, location: null }),
      extensionVersion: '0.9.0',
      locate,
      probe,
      runArgs,
      runPrint,
      startLogin,
      usage: createUsageReader({ locate, probe, run: runPrint, runArgs }),
    });

    await expect(client.getAccount()).resolves.toMatchObject({
      auth: { account: 'someone@example.com', method: 'Google OAuth', signedIn: true },
      credits: { remainingCredits: 0, upgradeUri: 'https://antigravity.google/g1-upgrade' },
      login: null,
      usage: { ok: true },
    });

    await expect(client.listModels()).resolves.toEqual([
      { id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' },
      { id: 'gemini-3-8-flash', name: 'Gemini 3.8 Flash' },
    ]);

    await expect(client.listConversations('size', 2)).resolves.toMatchObject({
      items: [{ id: 'c19a9bfb-e005-4dbb-9908-c6fd17df0fef', size: '29.7 MB' }, { title: 'Ideas Para Panel De Admin' }],
      totalCount: 134,
      totalSize: '136.3 MB',
    });

    await expect(client.getDiagnostics()).resolves.toMatchObject({
      agyVersion: '1.5.29',
      changelogNotes: ['Faster startup', 'Fixed a crash'],
    });

    await expect(client.getRemoteControl()).resolves.toEqual({
      active: false,
      instanceName: '',
      logHint: 'journalctl --user -u antigravity-cli-daemon.service -n 50',
      rawStatus: 'inactive',
    });

    await expect(client.listMcpServers()).resolves.toEqual([]);
    await expect(client.listPlugins()).resolves.toEqual([]);
    await expect(client.cleanConversations({})).resolves.toMatchObject({ ok: false });

    await expect(client.previewCleanConversations({ olderThan: '14d' })).resolves.toMatchObject({
      ok: true,
      preview: {
        count: 43,
        items: [{ title: 'Google Translate App Troubleshooting' }, { title: '(untitled)' }],
        totalSize: '20.0 MB',
      },
    });

    await expect(client.previewCompactConversations({})).resolves.toMatchObject({
      ok: true,
      preview: { count: 3, items: [{ size: '29.7 MB' }], totalSize: '52.7 MB' },
    });

    await expect(client.listCompactBackups()).resolves.toEqual({
      ok: true,
      preview: { count: 0, items: [], totalSize: '0 B' },
    });

    await expect(client.undoCompactConversations([])).resolves.toEqual({
      message: 'Error: --undo needs the IDs of the conversations to restore',
      ok: false,
    });

    const added = await client.addMcpServer({ args: ['-y', 'pkg'], name: 'fs', target: 'npx', type: 'stdio' });

    expect(added).toMatchObject({ ok: true });

    await expect(client.startLogin()).resolves.toMatchObject({ state: 'awaiting-code' });
    await expect(client.submitLoginCode('valid-code')).resolves.toEqual({ state: 'succeeded' });
    await expect(client.getAccount()).resolves.toMatchObject({ login: { state: 'succeeded' } });

    const logged = await readFile(log, 'utf8');
    const lines = logged.trim().split('\n');

    expect(lines.filter((line) => line.startsWith('--print /help'))).toHaveLength(1);
    expect(lines).toContain('--help');
    expect(lines).toContain('usage --json');
    expect(lines.filter((line) => line.startsWith('--print /usage'))).toHaveLength(0);
    expect(lines).toContain('mcp add --type stdio fs -- npx -y pkg');
    expect(lines).toContain('login --no-browser');
  });

  it('lists and deletes the pre-compact backups in the assumed format (FAKE_AGY=backups)', async () => {
    const { bin, log } = await installFakeAgy();
    const env = { FAKE_AGY: 'backups', FAKE_AGY_LOG: log, PATH: bin };
    const { client } = makeClient({
      locate: () => findAgy(env),
      runArgs: (binary, args, timeoutMs) => runAgyArgs(binary, args, timeoutMs, env),
    });

    await expect(client.listCompactBackups()).resolves.toMatchObject({
      ok: true,
      preview: { count: 2, items: [{ size: '29.7 MB' }, { title: 'Ideas Para Panel De Admin' }], totalSize: '41.7 MB' },
    });

    await expect(client.deleteCompactBackups({})).resolves.toEqual({ message: 'Deleted 2 pre-compact backup(s).', ok: true });

    const restored = await client.undoCompactConversations(['c19a9bfb-e005-4dbb-9908-c6fd17df0fef']);

    expect(restored).toMatchObject({ ok: true });

    const logged = await readFile(log, 'utf8');
    const lines = logged.trim().split('\n');

    expect(lines).toEqual([
      'conversations compact --delete-backups --dry-run --yes',
      'conversations compact --delete-backups --yes',
      'conversations compact --undo --yes c19a9bfb-e005-4dbb-9908-c6fd17df0fef',
    ]);
  });
});
