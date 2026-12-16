import type { Message } from '../../openchamber/i18n/i18n.types.ts';
import type { Readable } from 'node:stream';

/**
 * An `agy` executable found on disk.
 */
export type AgyBinary = {
  /**
   * The path, size and modification time together: it changes when the file is replaced, as an `agy` update does.
   */
  readonly identity: string;
  /**
   * The absolute path that is run.
   */
  readonly path: string;
};

/**
 * How one print-mode run of `agy` ended.
 */
export type AgyRun = AgyRunExited | AgyRunFailed | AgyRunTimedOut;

/**
 * A run whose process ended on its own.
 */
export type AgyRunExited = {
  /**
   * The exit code, or `null` when a signal ended the process.
   */
  readonly code: null | number;
  /**
   * The discriminant.
   */
  readonly kind: 'exited';
  /**
   * Everything the process wrote on stderr, cut at `OUTPUT_MAX` characters.
   */
  readonly stderr: string;
  /**
   * Everything the process wrote on stdout, cut at `OUTPUT_MAX` characters.
   */
  readonly stdout: string;
};

/**
 * A run killed at its time limit.
 */
export type AgyRunTimedOut = {
  /**
   * The discriminant.
   */
  readonly kind: 'timeout';
};

/**
 * A run whose process could not start, such as an `ENOENT` for a binary removed meanwhile.
 */
export type AgyRunFailed = {
  /**
   * The discriminant.
   */
  readonly kind: 'failed';
  /**
   * Node's error message.
   */
  readonly message: string;
};

/**
 * Current state of an interactive `agy login --no-browser` session.
 */
export type AgyLoginState =
  | {
    /**
     * Error detail explaining why sign-in did not complete.
     */
    readonly message: Message;
    /**
     * The discriminant.
     */
    readonly state: 'failed';
  }
  | {
    /**
     * The discriminant.
     */
    readonly state: 'awaiting-code';
    /**
     * The OAuth authorization URL printed by `agy login --no-browser`.
     */
    readonly url: string;
  }
  | {
    /**
     * The discriminant.
     */
    readonly state: 'completing';
    /**
     * The OAuth authorization URL printed by `agy login --no-browser`.
     */
    readonly url: string;
  }
  | {
    /**
     * The discriminant.
     */
    readonly state: 'starting';
  }
  | {
    /**
     * The discriminant.
     */
    readonly state: 'succeeded';
  };

/**
 * Controller for an active `agy login --no-browser` child process.
 */
export type AgyLoginHandle = {
  /**
   * Terminates the login process and releases its timer. Before the code is sent the process is killed at once and
   * the login fails as cancelled; while `agy` completes a submitted code it gets `SIGTERM` (`SIGKILL` after a short
   * grace) and the login fails as cancelled once it has exited. Calling it after the login finished does nothing.
   *
   * @example
   * ```ts
   * handle.cancel();
   * ```
   */
  readonly cancel: () => void;
  /**
   * Settles with the final state (`succeeded` or `failed`) once the login process has finished, timed out or been
   * cancelled. It never rejects.
   */
  readonly done: Promise<AgyLoginState>;
  /**
   * Reads the current login session state.
   *
   * @example
   * ```ts
   * const current = handle.status();
   * ```
   *
   * @returns The current state snapshot.
   */
  readonly status: () => AgyLoginState;
  /**
   * Sends the authorization code to `agy`'s stdin without logging or storing it, and waits for completion. The code
   * is held only until the process ends, to scrub it from a failure message (`[code]`). Called in any state but
   * `awaiting-code`, it sends nothing and resolves to the current state.
   *
   * @param code The authorization code pasted by the user.
   *
   * @example
   * ```ts
   * const result = await handle.submitCode('4/0AQ...');
   * ```
   *
   * @returns The final login state.
   */
  readonly submitCode: (code: string) => Promise<AgyLoginState>;
  /**
   * Resolves once `agy` prints the sign-in URL or terminates early.
   *
   * @example
   * ```ts
   * const initial = await handle.waitForUrl();
   * ```
   *
   * @returns The state once ready for code entry or failed.
   */
  readonly waitForUrl: () => Promise<AgyLoginState>;
};

/**
 * A child's stdout or stderr. Node creates them as `net.Socket`s, whose `unref` lets the Service's event loop end while a
 * daemon the child started still holds the pipe; a plain `Readable` has none.
 */
export type ChildPipe = Readable & {
  /**
   * Stops the pipe from keeping the event loop alive.
   *
   * @example
   * ```ts
   * child.stdout.unref?.();
   * ```
   */
  readonly unref?: () => void;
};
