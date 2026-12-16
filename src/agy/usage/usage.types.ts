import type { Message } from '../../openchamber/i18n/i18n.types.ts';
import type { AgyBinary, AgyRun } from '../cli/cli.types.ts';

/**
 * A Quota window as `/usage` reports it.
 */
export type UsageBucket = {
  /**
   * The bucket's id: `gemini-5h`, `gemini-weekly`, `3p-5h`, …
   */
  readonly id: string;
  /**
   * The share of the window left, from 0 to 1. Omitted when `agy` cannot determine it.
   */
  readonly remaining_fraction?: number | undefined;
  /**
   * When the window resets, as an ISO 8601 time. A window not used yet resets at `1970-01-01T00:00:00Z`, or has no
   * `reset_time` at all (the Claude and GPT group on agy 1.5.27).
   */
  readonly reset_time?: string | undefined;
  /**
   * The window's length: `5h` or `weekly`.
   */
  readonly window: string;
};

/**
 * A Model group as `/usage` reports it: models that share their Quota windows.
 */
export type UsageGroup = {
  /**
   * The group's Quota windows.
   */
  readonly buckets: readonly UsageBucket[];
  /**
   * The group's name: `Gemini Models`, `Claude and GPT models`.
   */
  readonly name: string;
};

/**
 * What one usage read found out.
 */
export type UsageReading = UsageReadingFailed | UsageReadingOk;

/**
 * A usage read that got `/usage`'s answer.
 */
export type UsageReadingOk = {
  /**
   * Every Model group `/usage` listed.
   */
  readonly groups: readonly UsageGroup[];
  /**
   * The discriminant.
   */
  readonly ok: true;
};

/**
 * A usage read that got no answer.
 */
export type UsageReadingFailed = {
  /**
   * Why there is no answer, written for the user.
   */
  readonly error: Message;
  /**
   * Whether an `agy` was found at all: `false` means it is not installed where the Service looks.
   */
  readonly installed: boolean;
  /**
   * The discriminant.
   */
  readonly ok: false;
};

/**
 * What a usage reader needs from the outside.
 */
export type UsageReaderOptions = {
  /**
   * Finds `agy`.
   *
   * @example
   * ```ts
   * const locate = () => findAgy(process.env);
   * ```
   *
   * @returns The executable, or `null` when it is not installed where the Service looks.
   */
  readonly locate: () => Promise<AgyBinary | null>;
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
   * The Probe that decides which slash commands this `agy` build may be asked, shared with whoever else runs a slash
   * command (the `/credits` read). A reader makes its own over `run` when omitted.
   */
  readonly probe?: HelpProbe;
  /**
   * Runs one slash command on `agy` in print mode: `/help` and `/usage`. It must not reject.
   */
  readonly run: PrintRunner;
  /**
   * Runs a native subcommand: `--help` once per build and, when it lists `usage`, `usage --json`. Without it the reader
   * uses the print path only. It must not reject.
   */
  readonly runArgs?: ArgsRunner;
};

/**
 * Runs `agy` with native subcommand arguments. It must not reject.
 *
 * @param binary The executable `locate` found.
 * @param args The arguments, such as `['usage', '--json']`.
 * @param timeoutMs The run's time limit, in milliseconds.
 *
 * @example
 * ```ts
 * const runArgs: ArgsRunner = (binary, args, timeoutMs) => runAgyArgs(binary, args, timeoutMs, process.env);
 * ```
 *
 * @returns How the run ended.
 */
export type ArgsRunner = (binary: AgyBinary, args: readonly string[], timeoutMs: number) => Promise<AgyRun>;

/**
 * Runs one slash command on `agy` in print mode. It must not reject.
 *
 * @param binary The executable `locate` found.
 * @param slash The slash command, such as `/help` or `/usage`.
 * @param timeoutMs The run's time limit, in milliseconds.
 *
 * @example
 * ```ts
 * const run: PrintRunner = (binary, slash, timeoutMs) => runAgy(binary, slash, timeoutMs, process.env);
 * ```
 *
 * @returns How the run ended.
 */
export type PrintRunner = (binary: AgyBinary, slash: string, timeoutMs: number) => Promise<AgyRun>;

/**
 * The `/help` Probe: runs `/help` once per `agy` build (its identity) and remembers which slash commands the build may
 * be asked. Every slash command the Service runs goes through it, so `/help` runs once per build for all of them.
 */
export type HelpProbe = {
  /**
   * What the Probe decided about `binary`'s build. The first call per build runs `/help`; calls that arrive while it
   * runs share it, and a decision is kept for as long as the Service runs, except after a failure that says nothing
   * about the build (such as a process that could not start), which the next call tries again.
   *
   * @param binary The executable to probe.
   *
   * @example
   * ```ts
   * const probed = await probe.check(binary);
   * const mayAskCredits = probed.fit && probed.commands.includes('credits');
   * ```
   *
   * @returns The decision. It rejects only when the runner rejects.
   */
  readonly check: (binary: AgyBinary) => Promise<Probe>;
  /**
   * Stops asking `binary`'s build one command, as when it timed out: `/help` listed it, but it does not answer. Does
   * nothing for a build the Probe has not decided fit; calling it twice is safe.
   *
   * @param binary The executable whose build drops the command.
   * @param name The command's name without its slash, such as `credits`.
   *
   * @example
   * ```ts
   * probe.dropCommand(binary, 'credits');
   * ```
   */
  readonly dropCommand: (binary: AgyBinary, name: string) => void;
  /**
   * Never asks `binary`'s build anything again while the Service runs, as when it answered a listed command as a model
   * turn. Later `check` calls answer `{ fit: false, error }`.
   *
   * @param binary The executable whose build is unfit.
   * @param error Why, written for the user.
   *
   * @example
   * ```ts
   * probe.markUnfit(binary, answer.error);
   * ```
   */
  readonly markUnfit: (binary: AgyBinary, error: Message) => void;
};

/**
 * The account and the Usage card share one reading, but only within a sign-in session.
 */
export type UsageReader = {
  /**
   * Shares an in-flight read and keeps its result for `READING_TTL_MS`.
   *
   * @param isFresh Skip an already completed reading for a manual refresh.
   *
   * @example
   * ```ts
   * const reading = await usage.get();
   * ```
   *
   * @returns The reading, including failures.
   */
  readonly get: (isFresh?: boolean) => Promise<UsageReading>;
  /**
   * Forgets the last reading and detaches any pending read, keeping the CLI build checks.
   *
   * @example
   * ```ts
   * usage.invalidate();
   * ```
   *
   * @returns Nothing.
   */
  readonly invalidate: () => void;
};

/**
 * What the Probe decided about one `agy` build.
 */
export type Probe = ProbeFit | ProbeUnfit;

/**
 * An `agy` build that answered `/help` as the `help` command.
 */
export type ProbeFit = {
  /**
   * The names, without their slash, of the commands `/help` listed that the build may still be asked. Empty when the
   * list was in a shape this extension does not know.
   */
  readonly commands: readonly string[];
  /**
   * The discriminant.
   */
  readonly fit: true;
};

/**
 * An `agy` build not asked any slash command: never again when the Probe keeps it, or until the next check after a
 * failure that says nothing about the build.
 */
export type ProbeUnfit = {
  /**
   * Why, written for the user.
   */
  readonly error: Message;
  /**
   * The discriminant.
   */
  readonly fit: false;
};

/**
 * One slash command's result, kept only when `agy` ran it as that command.
 */
export type CommandResult = CommandAnswered | CommandFailed;

/**
 * A slash command `agy` ran as that command.
 */
export type CommandAnswered = {
  /**
   * The command's `command.data`, not checked yet.
   */
  readonly data: unknown;
  /**
   * The discriminant.
   */
  readonly ok: true;
};

/**
 * A slash command that gave no result.
 */
export type CommandFailed = {
  /**
   * What went wrong. Each caller decides what it says about the build.
   */
  readonly cause: CommandFailureCause;
  /**
   * Why, written for the user.
   */
  readonly error: Message;
  /**
   * The discriminant.
   */
  readonly ok: false;
};

/**
 * Why a slash command gave no result: `start`, the process could not start; `timeout`, it did not answer in time;
 * `output`, it printed something that is not the JSON this extension knows; `status`, it answered with a status other
 * than `SUCCESS`; `turn`, it answered as a model turn or as another command, not as the command asked.
 */
export type CommandFailureCause = 'output' | 'start' | 'status' | 'timeout' | 'turn';

/**
 * The last reading and when it was taken.
 */
export type CachedReading = {
  /**
   * When the read finished, in milliseconds since the epoch.
   */
  readonly at: number;
  /**
   * What it found out.
   */
  readonly reading: UsageReading;
};

/**
 * One entry of `/help`'s `commands` list.
 */
export type HelpCommand = {
  /**
   * The command's name, without its slash, such as `usage`.
   */
  readonly name: string;
};

/**
 * What the native `agy --help` check found for one build.
 */
export type NativeUsageCheck = NativeUsageAnswered | NativeUsageUnanswered;

/**
 * A `--help` that answered, now or on an earlier read of the same build.
 */
export type NativeUsageAnswered = {
  /**
   * The discriminant.
   */
  readonly answered: true;
  /**
   * Whether the read takes `usage --json`: `--help` listed `usage` and `usage --json` has not answered as a model turn.
   */
  readonly isListed: boolean;
};

/**
 * A `--help` that timed out or could not start: the read ends here.
 */
export type NativeUsageUnanswered = {
  /**
   * The discriminant.
   */
  readonly answered: false;
  /**
   * Why, written for the user.
   */
  readonly error: Message;
};
