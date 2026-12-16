import { randomUUID } from 'node:crypto';

import { t } from '../i18n/i18n.ts';

import type { ActionReply, CommandActionResult } from '../../agy/commands/commands.types.ts';
import type { Job, Jobs, JobsOptions, JobsRunResult } from './jobs.types.ts';

/**
 * How long an action route waits for its action before it answers a pending job. OpenChamber's proxy cuts every
 * request to a service at 20 seconds, and the frame's SDK waits 20 seconds too, so a reply must come well before.
 */
export const ACTION_REPLY_WAIT_MS = 12_000;

/**
 * How long a finished job's result stays readable.
 */
const JOB_TTL_MS = 10 * 60_000;

/**
 * At most this many finished jobs are kept; the oldest goes first. Running jobs do not count.
 */
const FINISHED_MAX = 16;

/**
 * At most this many jobs run at once; one more is refused (`429`).
 */
const RUNNING_MAX = 16;

/**
 * Puts an object's keys in order, so two equal arguments serialize the same (`stableJson`).
 *
 * @param _key The key `JSON.stringify` is at.
 * @param value Its value.
 *
 * @returns The value, with a plain object's keys sorted.
 */
function sortKeys(_key: string, value: unknown): unknown {
  const isPlainObject = value !== null && typeof value === 'object' && !Array.isArray(value);

  return isPlainObject
    ? Object.fromEntries(Object.entries(value).toSorted(([left], [right]) => left.localeCompare(right)))
    : value;
}

/**
 * An action's arguments as JSON with every object's keys in order, so equal arguments compare equal.
 *
 * @param args The arguments.
 *
 * @returns The JSON.
 */
function stableJson(args: readonly unknown[]): string {
  return JSON.stringify(args, sortKeys);
}

/**
 * What a job answers: its result once finished, else a pending job.
 *
 * @param job The job.
 *
 * @returns The reply.
 */
function reply(job: Job): ActionReply {
  return job.result ?? { jobId: job.id, pending: true };
}

/**
 * Runs an action to its result: a rejection becomes a failed result, so a job always finishes.
 *
 * @param action The action.
 * @param args Its arguments.
 *
 * @returns The result. It never rejects.
 */
async function settle<A extends readonly unknown[]>(
  action: (...args: A) => Promise<CommandActionResult>,
  args: A,
): Promise<CommandActionResult> {
  try {
    return await action(...args);
  } catch (error: unknown) {
    return { message: error instanceof Error ? error.message : String(error), ok: false };
  }
}

/**
 * Makes the job store for the action routes.
 *
 * @param options The clock and the reply wait, for tests.
 *
 * @returns The store.
 */
export function createJobs(options: JobsOptions = {}): Jobs {
  const now = options.now ?? Date.now;
  const replyWaitMs = options.replyWaitMs ?? ACTION_REPLY_WAIT_MS;
  const jobs = new Map<string, Job>();
  const running = new Map<string, Job>();

  function prune(): void {
    // Each finished job's id and when it finished, in the order the jobs started.
    const finished = new Map<string, number>();

    for (const job of jobs.values()) {
      if (job.finishedAt !== null) {
        finished.set(job.id, job.finishedAt);
      }
    }

    const excess = Math.max(0, finished.size - FINISHED_MAX);

    let index = 0;

    for (const [id, finishedAt] of finished) {
      if (index < excess || now() - finishedAt >= JOB_TTL_MS) {
        jobs.delete(id);
      }

      index += 1;
    }
  }

  function get(id: string): ActionReply | null {
    prune();

    const job = jobs.get(id);

    return job ? reply(job) : null;
  }

  function start<A extends readonly unknown[]>(
    key: string,
    action: (...args: A) => Promise<CommandActionResult>,
    args: A,
  ): Job {
    const id = randomUUID();
    const done = settle(action, args);
    const job: Job = { action, argsJson: stableJson(args), done, finishedAt: null, id, key, result: null };

    function onDone(result: CommandActionResult): void {
      job.result = result;
      job.finishedAt = now();
      running.delete(key);
      prune();
    }

    jobs.set(id, job);
    running.set(key, job);
    void done.then(onDone);

    return job;
  }

  async function wait(job: Job): Promise<JobsRunResult> {
    const { promise, resolve } = Promise.withResolvers<null>();

    const timer = setTimeout(resolve, replyWaitMs, null);

    try {
      await Promise.race([job.done, promise]);
    } finally {
      clearTimeout(timer);
    }

    // `onDone` ran first when the action finished: its reaction was registered before this one.
    return { kind: 'reply', reply: reply(job) };
  }

  function run<A extends readonly unknown[]>(
    key: string,
    action: (...args: A) => Promise<CommandActionResult>,
    ...args: A
  ): Promise<JobsRunResult> {
    const known = running.get(key);

    if (known) {
      // The same request again waits on the job it started; another one on the same resource waits its turn.
      return known.action === action && known.argsJson === stableJson(args)
        ? wait(known)
        : Promise.resolve({ kind: 'busy', message: t('service.busy', { resource: key }), status: 409 });
    }

    if (running.size >= RUNNING_MAX) {
      return Promise.resolve({ kind: 'busy', message: t('service.too-many'), status: 429 });
    }

    return wait(start(key, action, args));
  }

  return { get, run };
}
