import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve as resolvePath } from 'node:path';

import { t } from 'openchamber/i18n/i18n.ts';

import type { AgyBinary, AgyLoginHandle, AgyLoginState, AgyRun, ChildPipe } from './cli.types.ts';
import type { ChildProcess } from 'node:child_process';
import type { Stats } from 'node:fs';

/**
 * Output past this many characters is dropped: a command's output is at most a few kilobytes.
 */
const OUTPUT_MAX = 1024 * 1024;

/**
 * Default timeout for an interactive `agy login --no-browser` session (5 minutes).
 */
const LOGIN_TIMEOUT_MS = 5 * 60_000;

/**
 * How long a process that got `SIGTERM` has to exit before it gets `SIGKILL`.
 */
const KILL_GRACE_MS = 2000;

/**
 * How long a run waits after its process exited for the pipes to close. A daemon the process started can inherit
 * them and keep them open for good.
 */
const CLOSE_GRACE_MS = 500;

/**
 * How long `agy login` must print nothing before the URLs it printed are settled: one that is not Google's sign-in page
 * is taken then (Google's is taken at once), and so is a URL that ends the output with nothing after it.
 */
const URL_IDLE_MS = 500;

/**
 * An `https://` URL, up to whitespace, a quote or an angle bracket. It is complete only when one of those follows it,
 * or once the output is idle, so a URL still arriving in the next chunk is not cut short.
 */
const URL_PATTERN = /https:\/\/[^\s"'<>]+/g;

/**
 * The prefix of the variables OpenChamber hands its Service. None enter `agy`'s environment.
 */
const SERVICE_VARIABLE_PREFIX = 'OPENCHAMBER_SERVICE_';

/**
 * A detached `agy` updater can outlive the service. On Windows its working directory would keep OpenChamber
 * from renaming the extension during an update.
 */
const AGY_CWD = process.env.OPENCHAMBER_SERVICE_DATA_DIR || tmpdir();

/**
 * Punctuation that ends a sentence around a URL rather than the URL itself.
 */
const TRAILING_PUNCTUATION = '.,;:)]}\'"';

/**
 * Where Google's sign-in page lives; preferred over any other URL `agy login` prints.
 */
const GOOGLE_SIGN_IN = 'https://accounts.google.com/';

/**
 * The state of a login cancelled by the user.
 */
const CANCELLED: AgyLoginState = {
  message: t('account.sign-in.cancelled'),
  state: 'failed',
};

/**
 * The file's stats when `path` is an executable regular file.
 *
 * @param path The path to check.
 *
 * @returns The stats, or `null` when the file is missing, not executable or not a regular file.
 */
async function executableStats(path: string): Promise<null | Stats> {
  try {
    await access(path, constants.X_OK);

    const stats = await stat(path);

    return stats.isFile() ? stats : null;
  } catch {
    return null;
  }
}

/**
 * Finds the `agy` the PATH leads to, or else the one in `~/.local/bin`, where `agy` installs itself.
 *
 * @param env The environment whose `PATH` and `HOME` are searched.
 *
 * @returns The executable, or `null` when there is none.
 */
export async function findAgy(env: NodeJS.ProcessEnv): Promise<AgyBinary | null> {
  const directories: string[] = [];

  const onPath = (env.PATH ?? '').split(delimiter);

  for (const directory of onPath) {
    if (directory.length > 0) {
      directories.push(directory);
    }
  }

  if (env.HOME) {
    directories.push(join(env.HOME, '.local', 'bin'));
  }

  for (const directory of directories) {
    const path = resolvePath(directory, process.platform === 'win32' ? 'agy.exe' : 'agy');
    const stats = await executableStats(path);

    if (stats) {
      return { identity: `${path}:${stats.size}:${stats.mtimeMs}`, path };
    }
  }

  return null;
}

/**
 * The first line of `text` that is not blank, trimmed.
 *
 * @param text Output text to inspect.
 *
 * @returns The line, or an empty string when there is none.
 */
export function firstNonEmptyLine(text: string): string {
  for (const line of text.split(/\r?\n/)) {
    if (line.trim().length > 0) {
      return line.trim();
    }
  }

  return '';
}

/**
 * `text` with every `needle` replaced, ignoring ASCII case: a URL-encoded code may come back as `%2f` or `%2F`.
 *
 * @param text The text.
 * @param needle What to replace; ASCII, as `encodeURIComponent` gives it.
 * @param replacement What to put instead.
 *
 * @returns The text with every match replaced.
 */
function replaceIgnoringCase(text: string, needle: string, replacement: string): string {
  // Lowering only ASCII keeps every index of `lower` valid in `text`.
  const lower = lowerAscii(text);
  const target = lowerAscii(needle);

  let result = '';
  let from = 0;
  let index = lower.indexOf(target);

  while (index !== -1) {
    result += `${text.slice(from, index)}${replacement}`;
    from = index + target.length;
    index = lower.indexOf(target, from);
  }

  return `${result}${text.slice(from)}`;
}

/**
 * `text` with its ASCII capitals in lower case and every other character as it is, so its length does not change.
 *
 * @param text The text.
 *
 * @returns The lowered text.
 */
function lowerAscii(text: string): string {
  let lower = '';

  for (const character of text) {
    lower += character >= 'A' && character <= 'Z' ? character.toLowerCase() : character;
  }

  return lower;
}

/**
 * The systemd user runtime folder of `uid` (`/run/user/<uid>`), where `agy remote-control` finds the user bus that
 * manages its daemon. OpenChamber hands the Service no `XDG_RUNTIME_DIR`, and without it that command cannot reach the
 * bus.
 *
 * @param platform The platform, such as `process.platform`.
 * @param uid The user's id, `process.getuid?.()`; `undefined` where there is none.
 * @param root Where runtime folders live; `/run/user` but in tests.
 *
 * @returns The folder on Linux when it is a directory the user owns, else `null`.
 */
export async function findUserRuntimeDir(
  platform: string,
  uid: number | undefined,
  root = '/run/user',
): Promise<null | string> {
  if (platform !== 'linux' || uid === undefined) {
    return null;
  }

  const path = join(root, String(uid));

  try {
    const stats = await stat(path);

    return stats.isDirectory() && stats.uid === uid ? path : null;
  } catch {
    return null;
  }
}

/**
 * The environment `agy` runs with: the Service's own without OpenChamber's `OPENCHAMBER_SERVICE_*` (its port and
 * bearer token are not `agy`'s business), plus `XDG_RUNTIME_DIR` when it has none and the user's runtime folder
 * exists. Only that variable is added: it says where the systemd user bus is, not where `agy` connects.
 *
 * @param env The Service's environment.
 * @param runtimeDir The folder `findUserRuntimeDir` found, or `null`.
 *
 * @returns A new environment; `env` is not changed.
 */
export function agyEnvironment(env: NodeJS.ProcessEnv, runtimeDir: null | string): NodeJS.ProcessEnv {
  const agyEnv: NodeJS.ProcessEnv = {};

  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith(SERVICE_VARIABLE_PREFIX)) {
      agyEnv[name] = value;
    }
  }

  if (runtimeDir && !env.XDG_RUNTIME_DIR) {
    agyEnv.XDG_RUNTIME_DIR = runtimeDir;
  }

  return agyEnv;
}

/**
 * Stops reading a child's pipe without closing it: a daemon the child started may have inherited it and would die of
 * `SIGPIPE` on its next write if it were closed. What it writes is drained and dropped, and the pipe no longer keeps the
 * Service's event loop alive.
 *
 * @param stream The child's stdout or stderr.
 */
function release(stream: ChildPipe): void {
  stream.removeAllListeners('data');
  stream.resume();
  stream.unref?.();
}

/**
 * Calls `onEnded` once a child has ended: when its pipes close, or half a second after it exits when something it
 * started still holds them. Its pipes are then released.
 *
 * @param child The child process.
 * @param streams Its stdout and stderr.
 * @param onEnded Called once with the exit code (`null` when a signal ended it).
 */
function whenEnded(child: ChildProcess, streams: readonly ChildPipe[], onEnded: (code: null | number) => void): void {
  let exitCode: null | number = null;
  let graceTimer: NodeJS.Timeout | undefined;

  function end(): void {
    clearTimeout(graceTimer);
    child.removeListener('close', onClose);

    for (const stream of streams) {
      release(stream);
    }

    onEnded(exitCode);
  }

  function onExit(code: null | number): void {
    exitCode = code;
    graceTimer = setTimeout(end, CLOSE_GRACE_MS);
  }

  function onClose(code: null | number): void {
    exitCode = code;
    end();
  }

  child.once('exit', onExit);
  child.once('close', onClose);
}

/**
 * The arguments that run one slash command in print mode, answered as JSON.
 *
 * @param slash The slash command, such as `/usage`.
 * @param timeoutSeconds `agy`'s own time limit for the run.
 *
 * @returns The arguments after the executable.
 */
export function printArgs(slash: string, timeoutSeconds: number): string[] {
  return ['--print', slash, '--output-format', 'json', '--print-timeout', `${timeoutSeconds}s`];
}

/**
 * Runs `agy` with the given arguments and collects its output. Past `timeoutMs` the process gets `SIGTERM`, and
 * `SIGKILL` two seconds later if it is still running. Once the process exits, the run waits half a second at most for
 * its pipes to close: a daemon it started may hold them open.
 *
 * @param binary The executable to run.
 * @param args Arguments passed directly to `agy`.
 * @param timeoutMs The time limit of the run, in milliseconds.
 * @param env The process's whole environment.
 *
 * @returns How the run ended. It never rejects.
 */
export function runAgyArgs(
  binary: AgyBinary,
  args: readonly string[],
  timeoutMs: number,
  env: NodeJS.ProcessEnv,
): Promise<AgyRun> {
  const { promise, resolve } = Promise.withResolvers<AgyRun>();

  let stdout = '';
  let stderr = '';
  let isSettled = false;
  let timer: NodeJS.Timeout | undefined;
  let killTimer: NodeJS.Timeout | undefined;

  const child = spawn(binary.path, args, {
    cwd: AGY_CWD,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  function settle(run: AgyRun): void {
    if (isSettled) {
      return;
    }

    isSettled = true;
    clearTimeout(timer);
    resolve(run);
  }

  function onStdout(text: string): void {
    if (stdout.length < OUTPUT_MAX) {
      stdout += text;
    }
  }

  function onStderr(text: string): void {
    if (stderr.length < OUTPUT_MAX) {
      stderr += text;
    }
  }

  function onTimeout(): void {
    child.kill('SIGTERM');
    killTimer = setTimeout(() => child.kill('SIGKILL'), KILL_GRACE_MS);
    settle({ kind: 'timeout' });
  }

  timer = setTimeout(onTimeout, timeoutMs);

  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', onStdout);
  child.stderr.on('data', onStderr);

  child.once('error', (error) => settle({ kind: 'failed', message: error.message }));
  child.once('exit', () => clearTimeout(killTimer));

  whenEnded(child, [child.stdout, child.stderr], (code) => settle({ code, kind: 'exited', stderr, stdout }));

  return promise;
}

/**
 * Runs `agy --print <slash>` and collects its output. Past `timeoutMs` the process is stopped; `agy`'s own
 * `--print-timeout` is a second earlier.
 *
 * @param binary The executable to run.
 * @param slash The slash command, such as `/usage`.
 * @param timeoutMs The time limit of the run, in milliseconds.
 * @param env The process's whole environment.
 *
 * @returns How the run ended. It never rejects.
 */
export function runAgy(binary: AgyBinary, slash: string, timeoutMs: number, env: NodeJS.ProcessEnv): Promise<AgyRun> {
  const args = printArgs(slash, Math.max(1, Math.floor(timeoutMs / 1000) - 1));

  return runAgyArgs(binary, args, timeoutMs, env);
}

/**
 * A URL without the sentence punctuation after it.
 *
 * @param url A URL that starts with `https://`.
 *
 * @returns The URL up to its last character that is not punctuation.
 */
function withoutTrailingPunctuation(url: string): string {
  let end = url.length;

  // `https://` ends the loop at the latest: `/` is not punctuation here.
  while (TRAILING_PUNCTUATION.includes(url.charAt(end - 1))) {
    end -= 1;
  }

  return url.slice(0, end);
}

/**
 * The complete `https://` URLs in `text`, in order: each one followed by whitespace, a quote, an angle bracket or an
 * escape sequence, with sentence punctuation after it removed. Once the output is idle, a URL that ends it counts too.
 *
 * @param text Output text to search.
 * @param isIdle Whether the output has stopped, so a URL at its very end is whole.
 *
 * @returns The URLs found.
 */
export function findCompleteUrls(text: string, isIdle = false): string[] {
  const urls: string[] = [];

  // An escape sequence (colors, OSC 8 links) ends a URL as whitespace does.
  const plain = text.replaceAll('\u{1B}', ' ');

  for (const match of plain.matchAll(URL_PATTERN)) {
    const url = withoutTrailingPunctuation(match[0]);
    const isComplete = isIdle || match.index + match[0].length < plain.length;

    if (isComplete && url.length > 'https://'.length) {
      urls.push(url);
    }
  }

  return urls;
}

/**
 * Starts an interactive `agy login --no-browser` process, capturing the sign-in URL and accepting the
 * authorization code on stdin without ever logging or storing the code.
 *
 * @param binary The `agy` executable to run.
 * @param env The process's whole environment.
 * @param timeoutMs Maximum lifetime of the login session before it is killed.
 *
 * @returns A handle controlling the login process.
 */
export function startAgyLogin(
  binary: AgyBinary,
  env: NodeJS.ProcessEnv,
  timeoutMs: number = LOGIN_TIMEOUT_MS,
): AgyLoginHandle {
  const urlReady = Promise.withResolvers<AgyLoginState>();
  const done = Promise.withResolvers<AgyLoginState>();

  const child = spawn(binary.path, ['login', '--no-browser'], {
    cwd: AGY_CWD,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let current: AgyLoginState = { state: 'starting' };
  let stdout = '';
  let stderr = '';
  let stdinError = '';
  let submittedCode = '';
  let isFinished = false;
  let isCancelled = false;
  let timer: NodeJS.Timeout | undefined;
  let idleTimer: NodeJS.Timeout | undefined;
  let killTimer: NodeJS.Timeout | undefined;

  function finish(finalState: AgyLoginState): void {
    if (isFinished) {
      return;
    }

    isFinished = true;
    clearTimeout(timer);
    clearTimeout(idleTimer);
    clearTimeout(killTimer);
    submittedCode = '';
    current = finalState;
    urlReady.resolve(finalState);
    done.resolve(finalState);
  }

  function acceptUrl(url: string): void {
    // Only called while starting: `scanForUrl` checks it, and `finish` clears the idle timer.
    clearTimeout(idleTimer);
    current = { state: 'awaiting-code', url };
    urlReady.resolve(current);
  }

  function pickUrl(isIdle: boolean): string | undefined {
    const urls = [...findCompleteUrls(stdout, isIdle), ...findCompleteUrls(stderr, isIdle)];

    for (const url of urls) {
      if (url.startsWith(GOOGLE_SIGN_IN)) {
        return url;
      }
    }

    return isIdle ? urls[0] : undefined;
  }

  function onIdle(): void {
    // `agy` printed nothing for a while: it waits for the code, so its URLs are whole.
    const url = pickUrl(true);

    if (url) {
      acceptUrl(url);
    }
  }

  function scanForUrl(): void {
    if (current.state !== 'starting') {
      return;
    }

    const signIn = pickUrl(false);

    if (signIn) {
      acceptUrl(signIn);

      return;
    }

    clearTimeout(idleTimer);
    idleTimer = setTimeout(onIdle, URL_IDLE_MS);
  }

  function onStdout(text: string): void {
    if (stdout.length < OUTPUT_MAX) {
      stdout += text;
    }

    scanForUrl();
  }

  function onStderr(text: string): void {
    if (stderr.length < OUTPUT_MAX) {
      stderr += text;
    }

    scanForUrl();
  }

  function onStdinError(error: Error): void {
    // `agy` stopped reading (EPIPE): the process's exit decides the final state.
    stdinError = error.message;
  }

  function scrub(text: string): string {
    if (!submittedCode) {
      return text;
    }

    // `agy` may echo the code as typed or URL-encoded (`/` as `%2F` or `%2f`, a space as `%20` or `+`).
    const encoded = encodeURIComponent(submittedCode);

    let scrubbed = text.replaceAll(submittedCode, '[code]');

    for (const form of [encoded, encoded.replaceAll('%20', '+')]) {
      scrubbed = replaceIgnoringCase(scrubbed, form, '[code]');
    }

    return scrubbed;
  }

  function onEnded(code: null | number): void {
    if (isCancelled) {
      finish(CANCELLED);

      return;
    }

    if (code === 0) {
      finish({ state: 'succeeded' });

      return;
    }

    const detail = firstNonEmptyLine(stderr) || (stdinError ? '' : firstNonEmptyLine(stdout));

    const message = detail
      ? t('account.sign-in.failed-detail', { detail: scrub(detail) })
      : (stdinError
          ? t('account.sign-in.input-failed', { detail: scrub(stdinError) })
          : t('account.sign-in.failed-exit', { code: String(code) }));

    finish({ message, state: 'failed' });
  }

  function onTimeout(): void {
    child.kill('SIGKILL');
    finish({ message: t('account.sign-in.timed-out'), state: 'failed' });
  }

  timer = setTimeout(onTimeout, timeoutMs);

  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', onStdout);
  child.stderr.on('data', onStderr);
  child.stdin.on('error', onStdinError);
  child.once('error', (error) => finish({ message: t('cli.start-failed', { detail: error.message }), state: 'failed' }));

  whenEnded(child, [child.stdout, child.stderr], onEnded);

  function cancel(): void {
    if (isFinished) {
      return;
    }

    if (current.state === 'completing') {
      // `agy` is completing the sign-in: let it stop cleanly and report once it has exited.
      isCancelled = true;
      child.kill('SIGTERM');
      killTimer = setTimeout(() => child.kill('SIGKILL'), KILL_GRACE_MS);

      return;
    }

    child.kill('SIGKILL');
    finish(CANCELLED);
  }

  function submitCode(code: string): Promise<AgyLoginState> {
    if (current.state !== 'awaiting-code') {
      return Promise.resolve(current);
    }

    submittedCode = code.trim();
    current = { state: 'completing', url: current.url };
    child.stdin.end(`${submittedCode}\n`);

    return done.promise;
  }

  return {
    cancel,
    done: done.promise,
    status: () => current,
    submitCode,
    waitForUrl: () => urlReady.promise,
  };
}
