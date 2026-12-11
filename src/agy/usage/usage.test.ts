import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vite-plus/test';

import { findAgy, runAgy } from '../cli/cli.ts';

import { createUsageReader, READING_TTL_MS, RUN_TIMEOUT_MS } from './usage.ts';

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

  const read = createUsageReader({ locate: () => Promise.resolve(BINARY), now: () => clock.now, run });

  return { asked, clock, read };
}

describe('createUsageReader', () => {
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
    expect(first).toEqual({ error: 'agy could not start: EACCES', installed: true, ok: false });

    clock.now += READING_TTL_MS - 1;

    await expect(read()).resolves.toBe(first);

    clock.now += 1;

    await expect(read()).resolves.toMatchObject({ ok: true });
    expect(asked).toEqual(['/help', '/help', '/usage']);
  });

  it('never runs /usage on an agy whose /help does not list it', async () => {
    const { asked, clock, read } = scripted({ '/help': [answered('help', { commands: [{ name: 'help' }] })] });

    await expect(read()).resolves.toMatchObject({ error: expect.stringMatching(/no \/usage command/), ok: false });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ error: expect.stringMatching(/no \/usage command/), ok: false });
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

    await expect(read()).resolves.toEqual({ error: 'agy failed on /usage: not signed in', installed: true, ok: false });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ error: 'agy failed on /usage: {"other":1}' });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ error: 'agy failed on /usage: not-json' });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ error: 'agy failed on /usage: exit code 2' });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ error: 'agy failed on /usage: auth expired' });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ error: 'agy did not answer /usage in time.' });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ error: 'agy failed on /usage: Segmentation fault' });

    clock.now += READING_TTL_MS;

    await expect(read()).resolves.toMatchObject({ ok: true });
    expect(asked).toEqual(['/help', '/usage', '/usage', '/usage', '/usage', '/usage', '/usage', '/usage', '/usage']);
  });

  it('says when agy is missing, or answers in a shape it does not know', async () => {
    const missing = createUsageReader({
      locate: () => Promise.resolve(null),
      run: () => Promise.reject(new Error('not run')),
    });

    await expect(missing()).resolves.toMatchObject({
      error: expect.stringMatching(/not installed/),
      installed: false,
      ok: false,
    });

    for (const usage of [answered('usage', { groups: 1 }), { code: 0, kind: 'exited', stderr: '', stdout: '[1]' } as const]) {
      const { read } = scripted({ '/help': [HELP], '/usage': [usage] });

      await expect(read()).resolves.toMatchObject({ error: expect.stringMatching(/shape/), ok: false });
    }
  });

  it.skipIf(process.platform === 'win32')('reads through an agy process', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'antigravity-usage-'));
    const bin = join(folder, 'bin');

    await mkdir(bin);
    await writeFile(join(bin, 'agy'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE_AGY}" "$@"\n`);
    await chmod(join(bin, 'agy'), 0o755);

    const env = { PATH: bin };

    const read = createUsageReader({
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
