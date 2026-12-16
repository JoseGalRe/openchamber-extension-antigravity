import { describe, expect, it } from 'vite-plus/test';

import { t } from '../i18n/i18n.ts';

import { ACTION_REPLY_WAIT_MS, createJobs } from './jobs.ts';

import type { CommandActionResult } from '../../agy/commands/commands.types.ts';
import type { JobsRunResult } from './jobs.types.ts';

const DONE: CommandActionResult = { message: 'done', ok: true };

/**
 * What a careless action may reject with: a string, not an `Error`.
 */
const RAW_REASON: unknown = 'raw-failure';

/**
 * An action the test finishes by hand.
 *
 * @returns The action, how often it ran, and `finish`, which resolves it.
 */
function manual() {
  const { promise, resolve } = Promise.withResolvers<CommandActionResult>();

  let calls = 0;

  function action(..._args: readonly unknown[]): Promise<CommandActionResult> {
    calls += 1;

    return promise;
  }

  return { action, calls: () => calls, finish: resolve };
}

/**
 * An action that installs a plugin at once.
 *
 * @param target The plugin.
 *
 * @returns Its result.
 */
function install(target: string): Promise<CommandActionResult> {
  return Promise.resolve({ message: `Installed ${target}`, ok: true });
}

/**
 * Lets every pending promise reaction run.
 *
 * @returns Resolves on the next turn of the event loop.
 */
function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * The job id of a pending reply.
 *
 * @param result What `jobs.run` answered.
 *
 * @returns The id.
 */
function jobIdOf(result: JobsRunResult): string {
  if (result.kind !== 'reply' || !('pending' in result.reply)) {
    throw new Error(`Expected a pending job, got ${JSON.stringify(result)}`);
  }

  return result.reply.jobId;
}

describe('createJobs', () => {
  it('answers the result of an action that finishes within the reply wait', async () => {
    const jobs = createJobs();

    expect(ACTION_REPLY_WAIT_MS).toBe(12_000);

    await expect(jobs.run('plugin:demo', install, 'demo')).resolves.toEqual({
      kind: 'reply',
      reply: { message: 'Installed demo', ok: true },
    });
  });

  it('answers a pending job, the same job for the same request, and its result once done', async () => {
    const jobs = createJobs({ replyWaitMs: 20 });
    const slow = manual();
    const options = { keepRecent: 3, olderThan: '30d' };

    const first = await jobs.run('conversations', slow.action, options, null, [1, 2]);
    const jobId = jobIdOf(first);

    // Equal arguments in another key order are the same request.
    const reordered = Object.fromEntries([
      ['olderThan', '30d'],
      ['keepRecent', 3],
    ]);

    await expect(jobs.run('conversations', slow.action, reordered, null, [1, 2])).resolves.toEqual(first);

    expect(slow.calls()).toBe(1);
    expect(jobs.get(jobId)).toEqual({ jobId, pending: true });

    slow.finish(DONE);
    await flush();

    expect(jobs.get(jobId)).toEqual(DONE);
    expect(jobs.get('unknown')).toBeNull();

    // A finished resource starts a new job.
    await jobs.run('conversations', slow.action, options, null, [1, 2]);
    expect(slow.calls()).toBe(2);
  });

  it('refuses another action, or the same action with other arguments, on a busy resource', async () => {
    const jobs = createJobs({ replyWaitMs: 1 });
    const installing = manual();
    const uninstalling = manual();

    jobIdOf(await jobs.run('plugin:demo', installing.action, 'demo'));

    const busy = {
      kind: 'busy',
      message: t('service.busy', { resource: 'plugin:demo' }),
      status: 409,
    };

    await expect(jobs.run('plugin:demo', uninstalling.action, 'demo')).resolves.toEqual(busy);
    await expect(jobs.run('plugin:demo', installing.action, 'demo@2')).resolves.toEqual(busy);
    expect(uninstalling.calls()).toBe(0);

    // Another resource is not busy.
    jobIdOf(await jobs.run('plugin:other', uninstalling.action, 'other'));
  });

  it('refuses a new job while 16 run, and keeps running jobs out of finished eviction', async () => {
    const clock = { now: 0 };
    const jobs = createJobs({ now: () => clock.now, replyWaitMs: 1 });
    const slow = manual();
    const ids: string[] = [];

    for (let index = 0; index < 16; index += 1) {
      ids.push(jobIdOf(await jobs.run(`plugin:${index}`, slow.action, index)));
    }

    await expect(jobs.run('plugin:16', slow.action, 16)).resolves.toEqual({
      kind: 'busy',
      message: t('service.too-many'),
      status: 429,
    });

    // Sixteen finish; one more runs and finishes: seventeen finished, so the oldest goes.
    slow.finish(DONE);
    await flush();
    await jobs.run('plugin:16', install, '16');

    expect(jobs.get(ids[0] ?? '')).toBeNull();
    expect(jobs.get(ids[1] ?? '')).toEqual(DONE);

    clock.now += 10 * 60_000;

    expect(jobs.get(ids[1] ?? '')).toBeNull();
  });

  it('finishes a rejected action as a failed result', async () => {
    const jobs = createJobs();

    await expect(jobs.run('a', () => Promise.reject(new Error('boom')))).resolves.toEqual({
      kind: 'reply',
      reply: { message: 'boom', ok: false },
    });

    await expect(jobs.run('b', () => Promise.reject(RAW_REASON))).resolves.toEqual({
      kind: 'reply',
      reply: { message: 'raw-failure', ok: false },
    });
  });
});
