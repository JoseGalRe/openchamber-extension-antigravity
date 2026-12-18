import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vite-plus/test';

import { t } from '../../openchamber/i18n/i18n.ts';
import { findAgy, runAgy, runAgyArgs } from '../cli/cli.ts';

import {
  createHelpProbe,
  createUsageReader,
  NATIVE_HELP_TIMEOUT_MS,
  parseSubcommands,
  READING_TTL_MS,
  RUN_TIMEOUT_MS,
  shareNativeHelp,
} from './usage.ts';

import type { AgyBinary, AgyRun } from '../cli/cli.types.ts';

const FAKE_AGY = fileURLToPath(new URL('../../../tests/fixtures/fake-agy.ts', import.meta.url));

const BINARY: AgyBinary = {
  identity: '/fake/agy:1:1',
  path: '/fake/agy',
};

const GROUPS = [
  {
    buckets: [
      {
        id: 'gemini-5h',
        remaining_fraction: 0.5,
        reset_time: '2026-11-25T20:26:43Z',
        window: '5h',
      },
    ],
    name: 'Gemini Models',
  },
];

function answered(name: string, data: unknown): AgyRun {
  return { code: 0, kind: 'exited', stderr: '', stdout: JSON.stringify({ command: { data, name }, status: 'SUCCESS' }) };
}

const HELP = answered('help', { commands: [{ name: 'help' }, { name: 'usage' }] });
const USAGE = answered('usage', { groups: GROUPS });

const TURN: AgyRun = {
  code: 0,
  kind: 'exited',
  stderr: '',
  stdout: JSON.stringify({ response: 'Hello', status: 'SUCCESS' }),
};

/**
 * A reader over scripted runs, with the slash commands it ran in `asked` and a clock the test moves.
 *
 * @param answers Map of slash commands to scripted run results.
 *
 * @returns The scripted reader, recorded commands, and controllable clock.
 */
function scripted(answers: Record<string, AgyRun[]>) {
  const asked: string[] = [];
  const clock = { now: 0 };

  function run(_binary: AgyBinary, slash: string, timeoutMs: number): Promise<AgyRun> {
    expect(timeoutMs).toBe(RUN_TIMEOUT_MS);
    asked.push(slash);

    const next = answers[slash]?.shift();

    return next ? Promise.resolve(next) : Promise.reject(new Error(`unexpected ${slash}`));
  }

  const { get: read } = createUsageReader({ locate: () => Promise.resolve(BINARY), now: () => clock.now, run });

  return { asked, clock, read };
}

describe('createUsageReader', () => {
  it('bypasses the cached reading for a manual refresh but shares its in-flight work', async () => {
    const { asked, read } = scripted({ '/help': [HELP], '/usage': [USAGE, answered('usage', { groups: [] })] });

    await expect(read()).resolves.toEqual({ groups: GROUPS, ok: true });

    const refresh = read(true);

    expect(read(true)).toBe(refresh);
    await expect(refresh).resolves.toEqual({ groups: [], ok: true });
    await expect(read()).resolves.toEqual({ groups: [], ok: true });
    expect(asked).toEqual(['/help', '/usage', '/usage']);
  });

  it('preserves an unknown share and a measured zero as distinct readings', async () => {
    const groups = [{
      buckets: [
        { id: 'gemini-weekly', window: 'weekly' },
        { id: 'gemini-5h', remaining_fraction: 0, window: '5h' },
      ],
      name: 'Gemini',
    }];

    const { read } = scripted({ '/help': [HELP], '/usage': [answered('usage', { groups })] });

    await expect(read()).resolves.toEqual({ groups, ok: true });
  });

  it('runs /usage only after /help lists it, and /help once per agy build', async () => {
    const { asked, clock, read } = scripted({ '/help': [HELP], '/usage': [USAGE, USAGE] });

    await expect(read()).resolves.toEqual({ groups: GROUPS, ok: true });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toEqual({ groups: GROUPS, ok: true });
    expect(asked).toEqual(['/help', '/usage', '/usage']);
  });

  it('answers from the last reading, failed or not, for a minute, and shares a read in flight', async () => {
    const { asked, clock, read } = scripted({ '/help': [{ kind: 'failed', message: 'EACCES' }, HELP], '/usage': [USAGE] });

    const [first, second] = await Promise.all([read(), read()]);

    expect(second).toBe(first);
    expect(first).toEqual({ error: t('cli.start-failed', { detail: 'EACCES' }), installed: true, ok: false });

    clock.now += READING_TTL_MS - 1;

    await expect(read()).resolves.toBe(first);

    clock.now += 1;

    await expect(read()).resolves.toMatchObject({ ok: true });
    expect(asked).toEqual(['/help', '/help', '/usage']);
  });

  it('never runs /usage on an agy whose /help does not list it', async () => {
    const { asked, clock, read } = scripted({ '/help': [answered('help', { commands: [{ name: 'help' }] })] });

    await expect(read()).resolves.toMatchObject({ error: t('quota.no-command'), ok: false });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ error: t('quota.no-command'), ok: false });
    expect(asked).toEqual(['/help']);
  });

  it('never asks again an agy that answered a command as a model turn, or a slow or failed /help', async () => {
    const failedHelp: AgyRun = { code: 1, kind: 'exited', stderr: '', stdout: JSON.stringify({ status: 'ERROR' }) };

    for (const answers of [
      { '/help': [TURN] },
      { '/help': [HELP], '/usage': [TURN] },
      { '/help': [{ kind: 'timeout' } as const] },
      { '/help': [failedHelp] },
    ]) {
      const { asked, clock, read } = scripted(answers);

      await expect(read()).resolves.toMatchObject({ installed: true, ok: false });

      const ran = asked.length;

      clock.now += READING_TTL_MS;

      await expect(read()).resolves.toMatchObject({ ok: false });
      expect(asked).toHaveLength(ran);
    }
  });

  it('tries /usage again after a failure that says nothing about the command', async () => {
    const { asked, clock, read } = scripted({
      '/help': [HELP],
      '/usage': [
        { code: 1, kind: 'exited', stderr: 'AGY_ERROR: {"short_error":"not signed in"}\n', stdout: '' },
        { code: 1, kind: 'exited', stderr: 'AGY_ERROR: {"other":1}\n', stdout: '' },
        { code: 1, kind: 'exited', stderr: 'AGY_ERROR: not-json\n', stdout: '' },
        { code: 2, kind: 'exited', stderr: '', stdout: '' },
        { code: 0, kind: 'exited', stderr: '', stdout: JSON.stringify({ response: 'auth expired', status: 'ERROR' }) },
        { kind: 'timeout' },
        { code: 1, kind: 'exited', stderr: '', stdout: 'Segmentation fault' },
        USAGE,
      ],
    });

    await expect(read()).resolves.toEqual({
      error: t('quota.command-failed', { detail: 'not signed in', label: '/usage' }),
      installed: true,
      ok: false,
    });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({
      error: t('quota.command-failed', { detail: '{"other":1}', label: '/usage' }),
    });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ error: t('quota.command-failed', { detail: 'not-json', label: '/usage' }) });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ error: t('quota.command-exit', { code: '2', label: '/usage' }) });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({
      error: t('quota.command-failed', { detail: 'auth expired', label: '/usage' }),
    });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ error: t('quota.timeout', { label: '/usage' }) });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({
      error: t('quota.command-failed', { detail: 'Segmentation fault', label: '/usage' }),
    });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ ok: true });
    expect(asked).toEqual(['/help', '/usage', '/usage', '/usage', '/usage', '/usage', '/usage', '/usage', '/usage']);
  });

  it('says when agy is missing, or answers in a shape it does not know', async () => {
    const missing = createUsageReader({
      locate: () => Promise.resolve(null),
      run: () => Promise.reject(new Error('not run')),
    });

    await expect(missing.get()).resolves.toMatchObject({
      error: t('quota.not-installed'),
      installed: false,
      ok: false,
    });

    for (const usage of [answered('usage', { groups: 1 }), { code: 0, kind: 'exited', stderr: '', stdout: '[1]' } as const]) {
      const { read } = scripted({ '/help': [HELP], '/usage': [usage] });

      await expect(read()).resolves.toMatchObject({ error: t('quota.bad-answer', { label: '/usage' }), ok: false });
    }
  });

  it.skipIf(process.platform === 'win32')('reads through an agy process', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'antigravity-usage-'));
    const bin = join(folder, 'bin');

    await mkdir(bin);
    await writeFile(join(bin, 'agy'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGY}" "$@"\n`);
    await chmod(join(bin, 'agy'), 0o755);

    const env = { PATH: bin };

    const { get: read } = createUsageReader({
      locate: () => findAgy(env),
      run: (binary, slash, timeoutMs) => runAgy(binary, slash, timeoutMs, env),
    });

    await expect(read()).resolves.toMatchObject({
      groups: [{ name: 'Gemini Models' }, { buckets: [{ id: '3p-weekly' }, { id: '3p-5h' }], name: 'Claude and GPT models' }],
      ok: true,
    });

    await rm(folder, { force: true, recursive: true });
  });
});

/**
 * `agy --help` output whose `Available subcommands:` block lists `names`.
 *
 * @param names The subcommands to list.
 *
 * @returns The run.
 */
function nativeHelp(names: readonly string[]): AgyRun {
  const lines = names.map((name) => `  ${name.padEnd(16)}Does ${name}`);

  return { code: 0, kind: 'exited', stderr: '', stdout: `Usage: agy\n\nAvailable subcommands:\n${lines.join('\n')}\n` };
}

/**
 * A reader over scripted print and native runs, with what it ran in `asked` (native runs as their joined arguments).
 *
 * @param answers Map of slash commands or joined native arguments to scripted run results.
 *
 * @returns The scripted reader, recorded runs, and controllable clock.
 */
function scriptedNative(answers: Record<string, AgyRun[]>) {
  const asked: string[] = [];
  const clock = { now: 0 };

  function next(key: string): Promise<AgyRun> {
    asked.push(key);

    const answer = answers[key]?.shift();

    return answer ? Promise.resolve(answer) : Promise.reject(new Error(`unexpected ${key}`));
  }

  function runArgs(_binary: AgyBinary, args: readonly string[], timeoutMs: number): Promise<AgyRun> {
    expect(timeoutMs).toBe(args[0] === '--help' ? NATIVE_HELP_TIMEOUT_MS : RUN_TIMEOUT_MS);

    return next(args.join(' '));
  }

  const { get: read } = createUsageReader({
    locate: () => Promise.resolve(BINARY),
    now: () => clock.now,
    run: (_binary, slash) => next(slash),
    runArgs,
  });

  return { asked, clock, read };
}

describe('parseSubcommands', () => {
  it('shares successful native help per executable while retrying failures and passing other commands through', async () => {
    const run = vi.fn<Parameters<typeof shareNativeHelp>[0]>()
      .mockResolvedValueOnce({ kind: 'failed', message: 'missing' })
      .mockResolvedValueOnce({ code: 1, kind: 'exited', stderr: '', stdout: '' })
      .mockResolvedValue({ code: 0, kind: 'exited', stderr: '', stdout: 'help' });
    const shared = shareNativeHelp(run);

    await shared(BINARY, ['--help'], 3000);
    await shared(BINARY, ['--help'], 3000);
    await Promise.all([shared(BINARY, ['--help'], 3000), shared(BINARY, ['--help'], 3000)]);
    await shared(BINARY, ['--help'], 3000);

    expect(run).toHaveBeenCalledTimes(3);

    await shared({ ...BINARY, identity: 'new' }, ['--help'], 3000);
    await shared(BINARY, ['--version'], 3000);

    expect(run).toHaveBeenCalledTimes(5);
  });

  it('lists the indented names of the Available subcommands block only', () => {
    const help = [
      'Usage: agy [options]',
      '  --print <prompt>  Not a subcommand',
      'Available subcommands:',
      '  acp            Run as an ACP server',
      '',
      '  usage          Show quota usage',
      '  mic-serve',
      '  --flag         Not a name',
      'Learn more: https://antigravity.google',
      '  later          Not in the block',
    ].join('\n');

    expect(parseSubcommands(help)).toEqual(['acp', 'usage', 'mic-serve']);
    expect(parseSubcommands('Usage: agy\n  usage  Show quota usage\n')).toEqual([]);
  });
});

describe('createUsageReader with native usage', () => {
  it('shares the build check but never reuses a previous session’s quota or pending read', async () => {
    const help = Promise.withResolvers<AgyRun>();
    const first = Promise.withResolvers<AgyRun>();
    const second = Promise.withResolvers<AgyRun>();
    const asked: string[] = [];
    const answers = [help.promise, first.promise, second.promise, Promise.resolve(USAGE)];

    const usage = createUsageReader({
      locate: () => Promise.resolve(BINARY),
      run: () => Promise.reject(new Error('unexpected print command')),
      runArgs: (_binary, args) => {
        asked.push(args.join(' '));

        return answers.shift() ?? Promise.reject(new Error('unexpected command'));
      },
    });

    const previous = usage.get();

    usage.invalidate();

    const current = usage.get();

    help.resolve(nativeHelp(['usage']));
    first.resolve(USAGE);
    await expect(previous).resolves.toMatchObject({ ok: true });
    expect(usage.get()).toBe(current);

    second.resolve({ code: 1, kind: 'exited', stderr: 'Signed out', stdout: '' });
    await expect(current).resolves.toMatchObject({ ok: false });
    await expect(usage.get()).resolves.toMatchObject({ ok: false });

    usage.invalidate();
    await expect(usage.get()).resolves.toMatchObject({ ok: true });
    expect(asked).toEqual(['--help', 'usage --json', 'usage --json', 'usage --json']);
  });

  it('reads agy usage --json when agy --help lists usage, asking --help once per build', async () => {
    const { asked, clock, read } = scriptedNative({
      '--help': [nativeHelp(['models', 'usage'])],
      'usage --json': [USAGE, USAGE],
    });

    await expect(read()).resolves.toEqual({ groups: GROUPS, ok: true });

    clock.now += READING_TTL_MS - 1;

    await read();

    clock.now += 1;

    await expect(read()).resolves.toEqual({ groups: GROUPS, ok: true });
    expect(asked).toEqual(['--help', 'usage --json', 'usage --json']);
  });

  it('takes the /help and /usage path in the same read when --help answers without usage', async () => {
    for (const help of [
      nativeHelp(['models']),
      { code: 1, kind: 'exited', stderr: 'Available subcommands:\n  usage  Show\n', stdout: '' } as const,
    ]) {
      const { asked, clock, read } = scriptedNative({ '--help': [help], '/help': [HELP], '/usage': [USAGE, USAGE] });

      await expect(read()).resolves.toEqual({ groups: GROUPS, ok: true });

      clock.now += READING_TTL_MS;

      await read();
      expect(asked).toEqual(['--help', '/help', '/usage', '/usage']);
    }
  });

  it('ends the read when --help times out, within 3 seconds, and takes the print path on later reads', async () => {
    expect(NATIVE_HELP_TIMEOUT_MS).toBe(3000);

    const { asked, clock, read } = scriptedNative({ '--help': [{ kind: 'timeout' }], '/help': [HELP], '/usage': [USAGE] });

    await expect(read()).resolves.toEqual({ error: t('quota.timeout', { label: '--help' }), installed: true, ok: false });
    expect(asked).toEqual(['--help']);

    clock.now += READING_TTL_MS - 1;

    await read();
    expect(asked).toEqual(['--help']);

    clock.now += 1;

    await expect(read()).resolves.toEqual({ groups: GROUPS, ok: true });
    expect(asked).toEqual(['--help', '/help', '/usage']);
  });

  it('ends the read when --help cannot start, asks it again later, and reads --help from stderr too', async () => {
    const { asked, clock, read } = scriptedNative({
      '--help': [
        { kind: 'failed', message: 'EACCES' },
        { code: 0, kind: 'exited', stderr: 'Available subcommands:\n  usage  Show\n', stdout: '' },
      ],
      'usage --json': [USAGE],
    });

    await expect(read()).resolves.toEqual({ error: t('cli.start-failed', { detail: 'EACCES' }), installed: true, ok: false });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ ok: true });
    expect(asked).toEqual(['--help', '--help', 'usage --json']);
  });

  it('ends the read when usage --json answers as a model turn or another command, then uses the print path', async () => {
    for (const native of [TURN, answered('help', {})]) {
      const { asked, clock, read } = scriptedNative({
        '--help': [nativeHelp(['usage'])],
        '/help': [HELP],
        '/usage': [USAGE, USAGE],
        'usage --json': [native],
      });

      await expect(read()).resolves.toEqual({
        error: t('quota.native-turn'),
        installed: true,
        ok: false,
      });

      clock.now += READING_TTL_MS;

      await expect(read()).resolves.toEqual({ groups: GROUPS, ok: true });

      clock.now += READING_TTL_MS;

      await read();
      expect(asked).toEqual(['--help', 'usage --json', '/help', '/usage', '/usage']);
    }
  });

  it('answers a failed usage --json as a failed read and tries it again later', async () => {
    const { asked, clock, read } = scriptedNative({
      '--help': [nativeHelp(['usage'])],
      'usage --json': [
        { kind: 'timeout' },
        { code: 1, kind: 'exited', stderr: 'AGY_ERROR: {"short_error":"not signed in"}\n', stdout: '' },
        answered('usage', { groups: 1 }),
        USAGE,
      ],
    });

    await expect(read()).resolves.toEqual({ error: t('quota.timeout', { label: 'usage --json' }), installed: true, ok: false });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({
      error: t('quota.command-failed', { detail: 'not signed in', label: 'usage --json' }),
    });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({
      error: t('quota.bad-answer', { label: 'usage --json' }),
    });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ ok: true });
    expect(asked).toEqual(['--help', 'usage --json', 'usage --json', 'usage --json', 'usage --json']);
  });

  it.skipIf(process.platform === 'win32')('reads natively through an agy process, by print without it', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'antigravity-usage-'));
    const bin = join(folder, 'bin');
    const log = join(folder, 'args.log');

    await mkdir(bin);
    await writeFile(join(bin, 'agy'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGY}" "$@"\n`);
    await chmod(join(bin, 'agy'), 0o755);

    for (const mode of ['ok', 'no-native-usage']) {
      const env = { FAKE_AGY: mode, FAKE_AGY_LOG: log, PATH: bin };

      const { get: read } = createUsageReader({
        locate: () => findAgy(env),
        run: (binary, slash, timeoutMs) => runAgy(binary, slash, timeoutMs, env),
        runArgs: (binary, args, timeoutMs) => runAgyArgs(binary, args, timeoutMs, env),
      });

      await expect(read()).resolves.toMatchObject({
        groups: [{ name: 'Gemini Models' }, { name: 'Claude and GPT models' }],
        ok: true,
      });
    }

    const logged = await readFile(log, 'utf8');
    const lines = logged.trim().split('\n');

    expect(lines.map((line) => line.split(' --output-format', 1)[0])).toEqual([
      '--help',
      'usage --json',
      '--help',
      '--print /help',
      '--print /usage',
    ]);

    await rm(folder, { force: true, recursive: true });
  });
});

describe('createHelpProbe', () => {
  it('runs /help once per build for every caller, even callers that arrive while it runs', async () => {
    const asked: string[] = [];
    const answer = Promise.withResolvers<AgyRun>();

    function run(_binary: AgyBinary, slash: string): Promise<AgyRun> {
      asked.push(slash);

      return answer.promise;
    }

    const probe = createHelpProbe(run);
    const first = probe.check(BINARY);
    const second = probe.check(BINARY);

    answer.resolve(answered('help', { commands: [{ name: 'credits' }, { name: 'usage' }] }));

    await expect(first).resolves.toEqual({ commands: ['credits', 'usage'], fit: true });
    await expect(second).resolves.toEqual({ commands: ['credits', 'usage'], fit: true });
    await expect(probe.check(BINARY)).resolves.toEqual({ commands: ['credits', 'usage'], fit: true });
    expect(asked).toEqual(['/help']);
  });

  it('drops one command or marks the whole build unfit, and lists nothing from a list it does not know', async () => {
    const other: AgyBinary = { identity: '/other/agy:1:1', path: '/other/agy' };

    function run(binary: AgyBinary): Promise<AgyRun> {
      const commands = binary === other ? 'all' : [{ name: 'credits' }, { name: 'usage' }];

      return Promise.resolve(answered('help', { commands }));
    }

    const probe = createHelpProbe(run);

    // Nothing decided yet: dropping is a no-op.
    probe.dropCommand(BINARY, 'credits');
    await expect(probe.check(BINARY)).resolves.toEqual({ commands: ['credits', 'usage'], fit: true });

    probe.dropCommand(BINARY, 'credits');
    probe.dropCommand(BINARY, 'credits');
    await expect(probe.check(BINARY)).resolves.toEqual({ commands: ['usage'], fit: true });

    probe.markUnfit(BINARY, 'agy did not run /credits as a command.');
    probe.dropCommand(BINARY, 'usage');
    await expect(probe.check(BINARY)).resolves.toEqual({ error: 'agy did not run /credits as a command.', fit: false });

    await expect(probe.check(other)).resolves.toEqual({ commands: [], fit: true });
  });

  it('shares its decision with a usage reader, which stops asking a build another caller marked unfit', async () => {
    const asked: string[] = [];
    const answers: Record<string, AgyRun[]> = { '/help': [HELP], '/usage': [USAGE] };
    const clock = { now: 0 };

    function run(_binary: AgyBinary, slash: string): Promise<AgyRun> {
      asked.push(slash);

      const next = answers[slash]?.shift();

      return next ? Promise.resolve(next) : Promise.reject(new Error(`unexpected ${slash}`));
    }

    const probe = createHelpProbe(run);
    const { get: read } = createUsageReader({ locate: () => Promise.resolve(BINARY), now: () => clock.now, probe, run });

    await expect(read()).resolves.toMatchObject({ ok: true });

    probe.markUnfit(BINARY, 'agy did not run /credits as a command.');
    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toEqual({ error: 'agy did not run /credits as a command.', installed: true, ok: false });
    expect(asked).toEqual(['/help', '/usage']);
  });
});
