import type { ActionReply, CommandActionResult } from '../../agy/commands/commands.types.ts';
import type { LocalizedText } from '../i18n/i18n.types.ts';

/**
 * What a job store needs from the outside; every field has a default.
 */
export type JobsOptions = {
  /**
   * The clock, in milliseconds since the epoch. `Date.now` when omitted.
   *
   * @example
   * ```ts
   * const now = () => clock.now;
   * ```
   *
   * @returns The current time.
   */
  readonly now?: () => number;
  /**
   * How long `run` waits for an action before it answers a pending job, in milliseconds. `ACTION_REPLY_WAIT_MS`
   * (12 seconds) when omitted.
   */
  readonly replyWaitMs?: number;
};

/**
 * The actions the Panel starts, kept as jobs so a reply never waits past OpenChamber's 20-second proxy limit.
 */
export type Jobs = {
  /**
   * Answers the job with `id`.
   *
   * @param id The job's id, from a `PendingAction`.
   *
   * @example
   * ```ts
   * const reply = jobs.get(url.searchParams.get('id') ?? '');
   * ```
   *
   * @returns `PendingAction` while it runs, its result once finished (kept ten minutes), or `null` for an unknown or
   * evicted id.
   */
  readonly get: (id: string) => ActionReply | null;
  /**
   * Starts `action(...args)` as a job under `key` and waits up to the reply wait for its result. While a job runs
   * under `key`, the same action with equal arguments waits on that job instead, and anything else is refused
   * (`busy`, `409`); with 16 jobs running, a new one is refused (`busy`, `429`). A rejected action finishes as a failed
   * result.
   *
   * @param key The resource the action works on, one action at a time: `plugin:<name>`, `mcp:<name>`,
   * `conversations`, `remote-control`, `update`, `logout`, `plugins/import`.
   * @param action The action, such as `client.installPlugin`.
   * @param args Its arguments.
   *
   * @example
   * ```ts
   * const result = await jobs.run(`plugin:${target}`, client.installPlugin, target);
   * ```
   *
   * @returns The reply (the result, or `{ jobId, pending: true }`), or why the job was refused. It never rejects.
   */
  readonly run: <A extends readonly unknown[]>(
    key: string,
    action: (...args: A) => Promise<CommandActionResult>,
    ...args: A
  ) => Promise<JobsRunResult>;
};

/**
 * What `Jobs.run` answers.
 */
export type JobsRunResult = JobsRunBusy | JobsRunReply;

/**
 * A job that ran or runs: its reply.
 */
export type JobsRunReply = {
  /**
   * The discriminant.
   */
  readonly kind: 'reply';
  /**
   * The result when the action finished within the reply wait, else `{ jobId, pending: true }`.
   */
  readonly reply: ActionReply;
};

/**
 * A job refused because agy is busy.
 */
export type JobsRunBusy = {
  /**
   * The discriminant.
   */
  readonly kind: 'busy';
  /**
   * Why, written for the user; the Service answers it as `{ error: 'BUSY', message }`.
   */
  readonly message: LocalizedText;
  /**
   * `409` when another action runs on the same resource, `429` when 16 jobs run.
   */
  readonly status: 409 | 429;
};

/**
 * One job.
 */
export type Job = {
  /**
   * The action it runs (a function), kept only to compare by reference with a later request's.
   */
  readonly action: unknown;
  /**
   * Its arguments as JSON with sorted keys, compared with a later request's.
   */
  readonly argsJson: string;
  /**
   * Resolves with the result when the action finishes; never rejects.
   */
  readonly done: Promise<CommandActionResult>;
  /**
   * When it finished, in milliseconds since the epoch, or `null` while it runs.
   */
  finishedAt: null | number;
  /**
   * The job's id, a random UUID.
   */
  readonly id: string;
  /**
   * The key it runs under.
   */
  readonly key: string;
  /**
   * Its result, or `null` while it runs.
   */
  result: CommandActionResult | null;
};
