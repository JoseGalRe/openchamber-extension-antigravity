import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { t } from 'openchamber/i18n/i18n.ts';

import {
  agyEnvironment,
  findAgy,
  findCompleteUrls,
  findUserRuntimeDir,
  firstNonEmptyLine,
  printArgs,
  runAgy,
  runAgyArgs,
  startAgyLogin,
} from './cli.ts';

const FAKE_AGY = fileURLToPath(import.meta.resolve('#root/tests/fixtures/fake-agy.ts'));

const folders: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { force: true, recursive: true })));
});

/**
 * An executable `agy` in `<folder>/<directory>` that runs the fake.
 *
 * @param folder Temporary root directory.
 * @param directory Subdirectory inside the root for the binary.
 *
 * @returns The full path to the installed fake executable.
 */
async function installAgy(folder: string, directory: string): Promise<string> {
  const bin = join(folder, directory);
  const path = join(bin, 'agy');

  await mkdir(bin, { recursive: true });
  await writeFile(path, `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGY}" "$@"\n`);
  await chmod(path, 0o755);

  return path;
}

async function scratch(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'antigravity-cli-'));

  folders.push(folder);

  return folder;
}

describe.skipIf(process.platform === 'win32')('findAgy', () => {
  it('finds agy on PATH first, then in ~/.local/bin', async () => {
    const folder = await scratch();
    const onPath = await installAgy(folder, 'bin');
    const local = await installAgy(folder, 'home/.local/bin');

    await expect(findAgy({ HOME: join(folder, 'home'), PATH: `/nowhere:${join(folder, 'bin')}` })).resolves.toMatchObject({
      path: onPath,
    });

    await expect(findAgy({ HOME: join(folder, 'home'), PATH: '/nowhere' })).resolves.toMatchObject({ path: local });
  });

  it('resolves a relative PATH entry before agy changes working directory', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const directory = relative(process.cwd(), join(folder, 'bin'));

    await expect(findAgy({ PATH: directory })).resolves.toMatchObject({ path });
  });

  it('finds nothing where there is no executable agy', async () => {
    const folder = await scratch();

    await writeFile(join(folder, 'agy'), '');

    await expect(findAgy({ PATH: folder })).resolves.toBeNull();
    await expect(findAgy({})).resolves.toBeNull();

    // A folder named agy is executable but not a file.
    const dirBin = join(folder, 'dir');

    await mkdir(join(dirBin, 'agy'), { recursive: true });
    await expect(findAgy({ PATH: dirBin })).resolves.toBeNull();

    // On win32, findAgy looks for agy.exe.
    const winBin = join(folder, 'win');
    const exe = join(winBin, 'agy.exe');

    await mkdir(winBin, { recursive: true });
    await writeFile(exe, '');
    await chmod(exe, 0o755);
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');

    await expect(findAgy({ PATH: winBin })).resolves.toMatchObject({ path: exe });
  });
});

describe.skipIf(process.platform === 'win32')('runAgy', () => {
  it('runs one slash command in print mode and collects its JSON', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const log = join(folder, 'args.log');

    const run = await runAgy({ identity: path, path }, '/usage', 8000, { FAKE_AGY_LOG: log });

    expect(run).toMatchObject({ code: 0, kind: 'exited', stderr: '' });
    expect(run.kind === 'exited' && JSON.parse(run.stdout)).toMatchObject({ command: { name: 'usage' } });

    await expect(readFile(log, 'utf8')).resolves.toBe(`${printArgs('/usage', 7).join(' ')}\n`);
  });

  it('kills a run past its time limit', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const started = Date.now();

    await expect(runAgy({ identity: path, path }, '/usage', 500, { FAKE_AGY: 'slow' })).resolves.toEqual({ kind: 'timeout' });
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('reports a binary that cannot start', async () => {
    await expect(runAgy({ identity: 'x', path: '/nowhere/agy' }, '/usage', 1000, {})).resolves.toMatchObject({
      kind: 'failed',
      message: expect.stringMatching(/ENOENT/),
    });
  });

  it('collects stderr and caps stdout and stderr past OUTPUT_MAX', async () => {
    const folder = await scratch();
    const noisy = join(folder, 'noisy-agy');

    await writeFile(
      noisy,
      `#!/bin/sh\nexec "${process.execPath}" -e "process.stdout.write('a'.repeat(1100000)); process.stdout.write('b'); process.stderr.write('c'.repeat(1100000)); process.stderr.write('d');"\n`,
    );

    await chmod(noisy, 0o755);

    const run = await runAgy({ identity: noisy, path: noisy }, '/usage', 5000, {});

    if (run.kind !== 'exited') {
      throw new Error(`Expected exited run, got ${run.kind}`);
    }

    expect(run.stdout.length).toBeGreaterThanOrEqual(1024 * 1024);
    expect(run.stdout.endsWith('b')).toBe(false);
    expect(run.stderr.length).toBeGreaterThanOrEqual(1024 * 1024);
    expect(run.stderr.endsWith('d')).toBe(false);
  });
});

/**
 * Whether a process is still running.
 *
 * @param pid The process id.
 *
 * @returns `true` while it runs.
 */
function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
}

/**
 * The pid a fake `agy` printed as `<label>:<pid>`.
 *
 * @param stdout What it printed.
 * @param label The label before the pid.
 *
 * @returns The pid.
 */
function printedPid(stdout: string, label: string): number {
  const line = stdout.split('\n').find((candidate) => candidate.startsWith(`${label}:`)) ?? '';
  const pid = Number(line.slice(label.length + 1));

  expect(pid).toBeGreaterThan(0);

  return pid;
}

describe.skipIf(process.platform === 'win32')('runAgyArgs process lifetime', () => {
  it('settles soon after exit while a daemon it started holds stdout, and leaves the daemon alive', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const started = Date.now();
    const run = await runAgyArgs({ identity: path, path }, ['daemon'], 10_000, {});

    expect(Date.now() - started).toBeLessThan(5000);
    expect(run).toMatchObject({ code: 0, kind: 'exited' });

    if (run.kind !== 'exited') {
      throw new Error(`Expected exited run, got ${run.kind}`);
    }

    const pid = printedPid(run.stdout, 'daemon-pid');

    // The daemon writes every 100 ms into the pipe it inherited: a closed pipe would have killed it by now.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(isRunning(pid)).toBe(true);

    process.kill(pid, 'SIGKILL');
  });

  it('sends SIGTERM at the time limit, then SIGKILL to a process that ignores it', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const log = join(folder, 'args.log');

    await expect(runAgyArgs({ identity: path, path }, ['stubborn'], 2000, { FAKE_AGY_LOG: log })).resolves.toEqual({
      kind: 'timeout',
    });

    const pid = printedPid(await readFile(log, 'utf8'), 'pid');

    expect(isRunning(pid)).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 3000));

    expect(isRunning(pid)).toBe(false);
  });
});

describe('findUserRuntimeDir and agyEnvironment', () => {
  it('finds the user runtime folder on Linux when the user owns it', async () => {
    const root = await scratch();
    const uid = process.getuid?.() ?? 0;

    await expect(findUserRuntimeDir('linux', uid, root)).resolves.toBeNull();

    await mkdir(join(root, String(uid)));
    await mkdir(join(root, String(uid + 1)));
    await writeFile(join(root, String(uid + 2)), '');

    await expect(findUserRuntimeDir('linux', uid, root)).resolves.toBe(join(root, String(uid)));

    // Another user's folder, or a file, is not the user's runtime folder.
    await expect(findUserRuntimeDir('linux', uid + 1, root)).resolves.toBeNull();
    await expect(findUserRuntimeDir('linux', uid + 2, root)).resolves.toBeNull();
    await expect(findUserRuntimeDir('darwin', uid, root)).resolves.toBeNull();
    await expect(findUserRuntimeDir('linux', undefined, root)).resolves.toBeNull();
  });

  it('never hands agy OpenChamber’s service variables', () => {
    const env = {
      OPENCHAMBER_SERVICE_DATA_DIR: '/guest-data/antigravity',
      OPENCHAMBER_SERVICE_PORT: '4100',
      OPENCHAMBER_SERVICE_TOKEN: 'secret',
      PATH: '/usr/bin',
    };

    expect(agyEnvironment(env, null)).toEqual({ PATH: '/usr/bin' });
  });

  it('adds only XDG_RUNTIME_DIR, and only when the environment has none', () => {
    const env = { HOME: '/home/me', PATH: '/usr/bin' };

    expect(agyEnvironment(env, '/run/user/1000')).toEqual({ ...env, XDG_RUNTIME_DIR: '/run/user/1000' });
    expect(agyEnvironment(env, null)).toEqual(env);

    expect(agyEnvironment({ ...env, XDG_RUNTIME_DIR: '/tmp/run' }, '/run/user/1000')).toEqual({
      ...env,
      XDG_RUNTIME_DIR: '/tmp/run',
    });

    expect(agyEnvironment(env, null)).not.toBe(env);
  });
});

describe('findCompleteUrls and firstNonEmptyLine', () => {
  it('finds only complete URLs, without sentence punctuation or escape sequences', () => {
    expect(findCompleteUrls('Open https://accounts.google.com/o/oauth2')).toEqual([]);

    expect(findCompleteUrls('Open https://accounts.google.com/o/oauth2/auth?x=1.\n')).toEqual([
      'https://accounts.google.com/o/oauth2/auth?x=1',
    ]);

    expect(findCompleteUrls('See (https://example.com/a), "https://example.com/b" <https://example.com/c>\n')).toEqual([
      'https://example.com/a',
      'https://example.com/b',
      'https://example.com/c',
    ]);

    expect(findCompleteUrls('\u{1B}]8;;https://example.com/d\u{1B}\\link')).toEqual(['https://example.com/d']);
    expect(findCompleteUrls('https://). ')).toEqual([]);

    // Once the output is idle, a URL that ends it is whole.
    expect(findCompleteUrls('Open https://accounts.google.com/o/oauth2/auth?x=1.', true)).toEqual([
      'https://accounts.google.com/o/oauth2/auth?x=1',
    ]);
  });

  it('returns the first line that says something', () => {
    expect(firstNonEmptyLine('\n  \r\n  first  \nsecond')).toBe('first');
    expect(firstNonEmptyLine('  \n')).toBe('');
  });
});

describe('printArgs', () => {
  it('asks for JSON with agy’s own time limit', () => {
    expect(printArgs('/usage', 7)).toEqual(['--print', '/usage', '--output-format', 'json', '--print-timeout', '7s']);
  });
});

describe('agy working directory', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each(['service data', 'temporary'])('runs commands and login in the %s folder', async (source) => {
    const folder = await scratch();
    const dataDir = source === 'service data' ? folder : undefined;
    const expected = await realpath(dataDir ?? tmpdir());
    const probe = join(folder, 'cwd.mts');
    const log = join(folder, 'cwd.log');

    // Preload the probe before Node interprets agy's arguments, including login --no-browser.
    await writeFile(probe, String.raw`
      import { appendFileSync } from 'node:fs';

      appendFileSync(process.env.LOG, process.cwd() + '\n');
      process.exit(0);
    `);

    vi.stubEnv('OPENCHAMBER_SERVICE_DATA_DIR', dataDir);
    vi.resetModules();

    const cli = await import('./cli.ts');

    const binary = { identity: 'node', path: process.execPath };

    const env = { LOG: log, NODE_OPTIONS: `--import=${pathToFileURL(probe).href}` };

    await cli.runAgyArgs(binary, ['usage', '--json'], 5000, env);
    await cli.startAgyLogin(binary, env, 5000).done;

    await expect(readFile(log, 'utf8')).resolves.toBe(`${expected}\n${expected}\n`);
  });
});

describe.skipIf(process.platform === 'win32')('runAgyArgs and startAgyLogin', () => {
  it('runs arbitrary subcommand arguments via runAgyArgs', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const log = join(folder, 'args.log');

    await runAgyArgs({ identity: path, path }, ['--print', '/help'], 5000, { FAKE_AGY_LOG: log });

    await expect(readFile(log, 'utf8')).resolves.toBe('--print /help\n');
  });

  it('captures the sign-in URL and completes login on a valid code', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const handle = startAgyLogin({ identity: path, path }, {}, 5000);

    const awaiting = await handle.waitForUrl();

    expect(awaiting).toEqual({
      state: 'awaiting-code',
      url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=fake',
    });

    expect(handle.status()).toEqual(awaiting);

    const finished = await handle.submitCode('valid-code');

    expect(finished).toEqual({ state: 'succeeded' });

    // Submitting again after completion returns the terminal state.
    await expect(handle.submitCode('ignored')).resolves.toEqual({ state: 'succeeded' });
  });

  it('reports failed login on an invalid code, early exit, spawn error, cancel, and timeout', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');

    const badCode = startAgyLogin({ identity: path, path }, {}, 5000);

    await badCode.waitForUrl();

    const failed = await badCode.submitCode('  4/wrong code  ');

    // agy echoed the code, as typed and URL-encoded: the message keeps the rest and scrubs both.
    expect(failed).toEqual({
      message: t('account.sign-in.failed-detail', { detail: 'Invalid authorization code: [code] ([code], [code])' }),
      state: 'failed',
    });

    await expect(badCode.done).resolves.toBe(failed);

    const earlyFail = startAgyLogin({ identity: path, path }, { FAKE_AGY: 'login-fail' }, 5000);

    await expect(earlyFail.waitForUrl()).resolves.toMatchObject({
      message: t('account.sign-in.failed-detail', { detail: 'OAuth service unavailable' }),
      state: 'failed',
    });

    const missing = startAgyLogin({ identity: 'x', path: '/nowhere/agy' }, {}, 5000);

    await expect(missing.waitForUrl()).resolves.toMatchObject({
      message: { translationKey: 'cli.start-failed', values: { detail: expect.stringMatching(/ENOENT/) } },
      state: 'failed',
    });

    const cancelled = startAgyLogin({ identity: path, path }, { FAKE_AGY: 'login-slow' }, 5000);

    cancelled.cancel();
    await expect(cancelled.waitForUrl()).resolves.toEqual({ message: t('account.sign-in.cancelled'), state: 'failed' });

    const timedOut = startAgyLogin({ identity: path, path }, { FAKE_AGY: 'login-slow' }, 150);

    await expect(timedOut.waitForUrl()).resolves.toEqual({
      message: t('account.sign-in.timed-out'),
      state: 'failed',
    });
  });

  it('falls back to exit code when login fails without output and caps noisy output', async () => {
    const folder = await scratch();
    const silent = join(folder, 'silent-fail');

    await writeFile(silent, `#!/bin/sh\nexec "${process.execPath}" -e "process.exitCode = 2;"\n`);
    await chmod(silent, 0o755);

    const handle = startAgyLogin({ identity: silent, path: silent }, {}, 5000);

    await expect(handle.waitForUrl()).resolves.toEqual({
      message: t('account.sign-in.failed-exit', { code: '2' }),
      state: 'failed',
    });

    const noisy = join(folder, 'noisy-login');

    await writeFile(
      noisy,
      `#!/bin/sh\nexec "${process.execPath}" -e "process.stdout.write('x'.repeat(1100000)); process.stdout.write('more'); process.stderr.write('y'.repeat(1100000)); process.stderr.write('more'); process.exitCode = 1;"\n`,
    );

    await chmod(noisy, 0o755);

    const noisyHandle = startAgyLogin({ identity: noisy, path: noisy }, {}, 5000);

    await expect(noisyHandle.waitForUrl()).resolves.toMatchObject({ state: 'failed' });
  });
});

describe.skipIf(process.platform === 'win32')('startAgyLogin output and lifetime', () => {
  it('waits for a URL split across two writes instead of taking its first half', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const handle = startAgyLogin({ identity: path, path }, { FAKE_AGY: 'login-split' }, 5000);

    await expect(handle.waitForUrl()).resolves.toEqual({
      state: 'awaiting-code',
      url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=split',
    });

    await expect(handle.submitCode('valid-code')).resolves.toEqual({ state: 'succeeded' });
  });

  it('prefers Google’s sign-in URL to another URL printed first, and takes another URL when it is the only one', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const preferred = startAgyLogin({ identity: path, path }, { FAKE_AGY: 'login-other-url' }, 5000);

    await expect(preferred.waitForUrl()).resolves.toEqual({
      state: 'awaiting-code',
      url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=fake',
    });

    preferred.cancel();

    const plain = startAgyLogin({ identity: path, path }, { FAKE_AGY: 'login-plain-url' }, 5000);

    await expect(plain.waitForUrl()).resolves.toEqual({ state: 'awaiting-code', url: 'https://example.com/device' });

    plain.cancel();
    await expect(plain.done).resolves.toEqual({ message: t('account.sign-in.cancelled'), state: 'failed' });
  });

  it('takes a URL that ends the output once agy has been idle, still preferring Google’s', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const handle = startAgyLogin({ identity: path, path }, { FAKE_AGY: 'login-no-newline' }, 5000);

    await expect(handle.waitForUrl()).resolves.toEqual({
      state: 'awaiting-code',
      url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=tail',
    });

    await expect(handle.submitCode('valid-code')).resolves.toEqual({ state: 'succeeded' });
  });

  it('ends a login whose agy exited while a daemon it started holds the pipes', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const log = join(folder, 'args.log');
    const started = Date.now();
    const handle = startAgyLogin({ identity: path, path }, { FAKE_AGY: 'login-daemon', FAKE_AGY_LOG: log }, 10_000);

    await expect(handle.done).resolves.toEqual({
      message: t('account.sign-in.failed-detail', { detail: 'OAuth service unavailable' }),
      state: 'failed',
    });

    expect(Date.now() - started).toBeLessThan(5000);

    process.kill(printedPid(await readFile(log, 'utf8'), 'daemon-pid'), 'SIGKILL');
  });

  it('survives agy closing its input before the code arrives (EPIPE)', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const handle = startAgyLogin({ identity: path, path }, { FAKE_AGY: 'login-no-stdin' }, 5000);

    await handle.waitForUrl();
    await new Promise((resolve) => setTimeout(resolve, 100));

    await expect(handle.submitCode('valid-code')).resolves.toEqual({
      message: { translationKey: 'account.sign-in.input-failed', values: { detail: expect.stringMatching(/EPIPE/) } },
      state: 'failed',
    });
  });

  it('stops a login that is completing with SIGTERM and reports it cancelled once agy exits', async () => {
    const folder = await scratch();
    const path = await installAgy(folder, 'bin');
    const handle = startAgyLogin({ identity: path, path }, { FAKE_AGY: 'login-hang' }, 5000);

    await handle.waitForUrl();

    const finished = handle.submitCode('valid-code');

    expect(handle.status()).toEqual({
      state: 'completing',
      url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=fake',
    });

    handle.cancel();

    // Not finished until agy has exited.
    expect(handle.status()).toMatchObject({ state: 'completing' });
    await expect(finished).resolves.toEqual({ message: t('account.sign-in.cancelled'), state: 'failed' });

    handle.cancel();
    expect(handle.status()).toEqual({ message: t('account.sign-in.cancelled'), state: 'failed' });
  });
});
