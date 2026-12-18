import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { basename, isAbsolute } from 'node:path';

import {
  isOpenChamberLocale,
  OPENCHAMBER_LOCALE_HEADER,
  QUOTA_PROVIDER_PATH,
  readQuotaProviderRequest,
} from '@openchamber/sdk';
import * as z from 'zod/mini';

import packageJson from '../../../package.json' with { type: 'json' };
import { isValidLoginCode } from '../../agy/login-code/login-code.ts';
import { DAEMON_STATES } from '../i18n/i18n.messages.ts';
import { localizedTextSchema, messageText, t, translate } from '../i18n/i18n.ts';
import { createJobs } from '../jobs/jobs.ts';
import { statusView } from '../status-view/status-view.ts';
import { failedCard } from '../usage-card/usage-card.ts';

import type {
  AgyClient,
  AuthStatus,
  CleanConversationsOptions,
  ConversationsPreviewResult,
} from '../../agy/commands/commands.types.ts';
import type { LocalizedText, Translator } from '../i18n/i18n.types.ts';
import type { Jobs, JobsRunResult } from '../jobs/jobs.types.ts';
import type { RouteAnswer, ServiceOptions } from './service.types.ts';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';

/**
 * A request body past this many characters is refused.
 */
const BODY_MAX = 64 * 1024;

/**
 * The longest name, target or argument passed on to `agy`.
 */
const OPERAND_MAX = 1024;

/**
 * The longest `--older-than` or `--min-size` value.
 */
const CLEAN_AMOUNT_MAX = 32;

/**
 * How many conversations `GET /conversations` lists without a valid `limit`.
 */
const CONVERSATIONS_LIMIT_DEFAULT = 20;

/**
 * The most conversations `GET /conversations` lists; `0` lists them all, as `agy` does.
 */
const CONVERSATIONS_LIMIT_MAX = 500;

/**
 * A conversation id as `agy conversations list` prints it (a UUID); it cannot start with `-`.
 */
const CONVERSATION_ID = /^[\da-f][\da-f-]{7,}$/i;

/**
 * A whole `--older-than` (`30d`, `2w`, `24h`) or `--min-size` (`50MB`) amount: a digit other than `0` first, so it is
 * never a flag and never `0d` or `0`, which would match every conversation.
 */
const WHOLE_AMOUNT = /^[1-9]\d*[a-z]*$/i;

/**
 * A decimal amount, such as `1.5GB` or `0.5GB`: `0` or a digit other than `0` before the point. `isCleanAmount` also
 * requires a digit other than `0` somewhere, so `0.0GB` is refused.
 */
const DECIMAL_AMOUNT = /^(?:0|[1-9]\d*)\.\d+[a-z]*$/i;

/**
 * A digit other than `0`: an amount without one is zero.
 */
const NON_ZERO_DIGIT = /[1-9]/;

/**
 * What a refused clean request says: `agy` needs a filter or ids.
 */
const CLEAN_INVALID_MESSAGE = t('service.invalid.clean');

/**
 * The client routes answered on `GET`.
 */
const GET_ROUTES: ReadonlySet<string> = new Set([
  '/account',
  '/conversations',
  '/conversations/backups',
  '/diagnostics',
  '/jobs',
  '/mcp',
  '/models',
  '/plugins',
  '/remote-control',
  '/services',
  '/status',
  '/updates',
]);

/**
 * The client routes answered on `POST`.
 */
const POST_ROUTES: ReadonlySet<string> = new Set([
  '/conversations/clean',
  '/conversations/clean/preview',
  '/conversations/compact',
  '/conversations/compact/delete-backups',
  '/conversations/compact/preview',
  '/conversations/compact/undo',
  '/login/cancel',
  '/login/code',
  '/login/start',
  '/logout',
  '/mcp/add',
  '/mcp/remove',
  '/mcp/toggle',
  '/plugins/import',
  '/plugins/install',
  '/plugins/toggle',
  '/plugins/uninstall',
  '/plugins/validate',
  '/remote-control',
  '/services/server',
  '/status',
  '/update',
]);

/**
 * Whether `text` has no control character (U+0000 to U+001F, U+007F), such as a newline or an escape.
 *
 * @param text The text to check.
 *
 * @returns `true` when every character is printable.
 */
function isPrintable(text: string): boolean {
  for (const character of text) {
    if (character === '\u{7F}' || character < ' ') {
      return false;
    }
  }

  return true;
}

/**
 * Whether `text` can be passed to `agy` as a name, id or target: printable and not starting with `-`, so `agy` never
 * reads it as a flag.
 *
 * @param text The text to check.
 *
 * @returns `true` when it is safe as an operand.
 */
function isOperand(text: string): boolean {
  return !text.startsWith('-') && isPrintable(text);
}

/**
 * Whether `text` is an `--older-than` or `--min-size` amount that is not zero, such as `30d`, `50MB`, `1.5GB` or
 * `0.5GB`.
 *
 * @param text The amount.
 *
 * @returns `true` for a non-zero amount with an optional unit.
 */
function isCleanAmount(text: string): boolean {
  return WHOLE_AMOUNT.test(text) || (DECIMAL_AMOUNT.test(text) && NON_ZERO_DIGIT.test(text));
}

/**
 * Whether a clean request names what to delete: `agy` refuses a clean without a filter or id, and a dry run is the
 * only request allowed without one. `keepRecent` alone must keep at least one conversation: `--keep-recent 0` by
 * itself would delete every conversation.
 *
 * @param options The clean request.
 *
 * @returns `true` when it has an age, a size or ids, keeps at least one conversation, or is a dry run.
 */
function hasCleanFilter(options: CleanConversationsOptions): boolean {
  return (
    options.dryRun === true
    || options.olderThan !== undefined
    || options.minSize !== undefined
    || (options.ids ?? []).length > 0
    || (options.keepRecent ?? 0) >= 1
  );
}

/**
 * A name, id or target passed on to `agy`, trimmed.
 */
const operandSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(OPERAND_MAX), z.refine(isOperand));

/**
 * An argument of an MCP server's command; it may start with `-`, since it follows `--`.
 */
const argumentSchema = z.string().check(z.maxLength(OPERAND_MAX), z.refine(isPrintable));

/**
 * A conversation id.
 */
const conversationIdSchema = z.string().check(z.regex(CONVERSATION_ID));

/**
 * An `--older-than` or `--min-size` value.
 */
const cleanAmountSchema = z.string().check(z.maxLength(CLEAN_AMOUNT_MAX), z.refine(isCleanAmount));

/**
 * `POST /login/code`: the authorization code, trimmed, on one line.
 */
const loginCodeBodySchema = z.object({
  code: z.string().check(z.trim(), z.refine(isValidLoginCode)),
});

/**
 * `POST /conversations/compact`, `/conversations/compact/preview` and `/conversations/compact/delete-backups`.
 */
const compactBodySchema = z.object({
  ids: z.exactOptional(z.array(conversationIdSchema)),
});

/**
 * `POST /conversations/compact/undo`: `agy` restores only conversations it is given.
 */
const undoCompactBodySchema = z.object({
  ids: z.array(conversationIdSchema).check(z.minLength(1)),
});

/**
 * `POST /conversations/clean/preview`: the clean's filters and ids; a `dryRun` is dropped, a preview is always one.
 */
const cleanPreviewBodySchema = z
  .object({
    ids: z.exactOptional(z.array(conversationIdSchema)),
    keepRecent: z.exactOptional(z.int().check(z.minimum(0))),
    minSize: z.exactOptional(cleanAmountSchema),
    olderThan: z.exactOptional(cleanAmountSchema),
  })
  .check(z.refine(hasCleanFilter));

/**
 * `POST /conversations/clean`.
 */
const cleanBodySchema = z
  .object({
    ...cleanPreviewBodySchema.shape,
    dryRun: z.exactOptional(z.boolean()),
  })
  .check(z.refine(hasCleanFilter));

/**
 * `POST /remote-control`.
 */
const remoteControlBodySchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('start'),
    name: z.exactOptional(operandSchema),
    session: z.exactOptional(z.boolean()),
  }),
  z.strictObject({ action: z.literal('stop') }),
]);

/**
 * No server flags, addresses or arbitrary subcommands cross the panel boundary.
 */
const serverBodySchema = z.strictObject({ action: z.enum(['restart', 'start', 'stop']) });

/**
 * `POST /mcp/toggle` and `POST /plugins/toggle`.
 */
const toggleNamedBodySchema = z.object({
  enabled: z.boolean(),
  name: operandSchema,
});

/**
 * `POST /mcp/add`.
 */
const addMcpBodySchema = z.object({
  args: z.exactOptional(z.array(argumentSchema)),
  name: operandSchema,
  target: operandSchema,
  type: z.enum(['http', 'stdio']),
});

/**
 * `POST /mcp/remove` and `POST /plugins/uninstall`.
 */
const namedBodySchema = z.object({
  name: operandSchema,
});

/**
 * `POST /plugins/install`.
 */
const installPluginBodySchema = z.object({
  target: operandSchema,
});

/**
 * `POST /plugins/validate` checks a single local plugin, never a remote URL or marketplace catalog.
 */
const validatePluginBodySchema = z.strictObject({
  target: operandSchema.check(z.refine((target) =>
    isAbsolute(target) && !/^[/\\]{2}/u.test(target) && basename(target).toLowerCase() !== 'marketplace.json')),
});

/**
 * `POST /plugins/import`.
 */
const importPluginsBodySchema = z.object({
  source: z.enum(['claude', 'gemini']),
});

/**
 * Answers with a JSON body.
 *
 * @param response The response to write.
 * @param status The HTTP status.
 * @param body The value sent as JSON.
 * @param headers Extra headers, such as `Allow`.
 */
function send(response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  const request = response.req;
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');

  const lookup: Translator = translate.bind(null, requestLocale(request));

  // Frames resolve messages on render. Plain HTTP consumers still get strings, including on a cached job reply.
  function render(key: string, value: unknown): unknown {
    if (key === 'title' && value === '' && url.pathname.startsWith('/conversations')) {
      return lookup('maintenance.untitled');
    }

    return value !== null && typeof value === 'object' && 'translationKey' in value
      ? messageText(localizedTextSchema.parse(value), lookup)
      : value;
  }

  response.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json', ...headers });
  response.end(JSON.stringify(body, url.searchParams.get('messages') === 'deferred' ? undefined : render));
}

function requestLocale(request: IncomingMessage): string {
  const locale = request.headers[OPENCHAMBER_LOCALE_HEADER];

  return isOpenChamberLocale(locale) ? locale : 'en';
}

/**
 * Plain HTTP replies expose a single summary. Frames need the error separately to translate it again.
 *
 * @param status The cached CLI status.
 *
 * @returns The status with a summary for the response serializer.
 */
function authForHttp(status: AuthStatus) {
  const { error, ...auth } = status;

  if (auth.summary) {
    return auth;
  }

  const summary = error ?? (auth.signedIn ? t('account.signed-in-summary') : t('account.signed-out-summary'));

  return { ...auth, summary };
}

/**
 * The methods a path answers, for a `405` and its `Allow` header.
 *
 * @param pathname The request's path.
 * @param hasClient Whether the client routes are served.
 *
 * @returns The methods, or none for an unknown path.
 */
function allowedMethods(pathname: string, hasClient: boolean): string[] {
  const methods: string[] = [];

  if (pathname === '/health' || (hasClient && GET_ROUTES.has(pathname))) {
    methods.push('GET');
  }

  if (pathname === QUOTA_PROVIDER_PATH || (hasClient && POST_ROUTES.has(pathname))) {
    methods.push('POST');
  }

  return methods;
}

/**
 * Answers a request no route took: `405` with `Allow` for a known path, `404` for an unknown one.
 *
 * @param response The response to write.
 * @param pathname The request's path.
 * @param hasClient Whether the client routes are served.
 */
function answerUnmatched(response: ServerResponse, pathname: string, hasClient: boolean): void {
  const methods = allowedMethods(pathname, hasClient);

  if (methods.length === 0) {
    send(response, 404, { error: 'NOT_FOUND' });

    return;
  }

  send(response, 405, { error: 'METHOD_NOT_ALLOWED' }, { Allow: methods.join(', ') });
}

/**
 * A job's answer as a route answers it: `200` with its reply, or `409`/`429` with `{ error: 'BUSY', message }`.
 *
 * @param result What `jobs.run` answered.
 *
 * @returns The status and body.
 */
function answerOf(result: JobsRunResult): RouteAnswer {
  return result.kind === 'reply'
    ? { body: result.reply, status: 200 }
    : { body: { error: 'BUSY', message: result.message }, status: result.status };
}

/**
 * A preview as a route answers it: `200` with the `ConversationsPreview`, or `502` with
 * `{ error: 'AGY_FAILED', message }` when `agy` gave none (an empty preview would read as nothing to touch).
 *
 * @param result What the client read.
 *
 * @returns The status and body.
 */
function previewAnswerOf(result: ConversationsPreviewResult): RouteAnswer {
  return result.ok
    ? { body: result.preview, status: 200 }
    : { body: { error: 'AGY_FAILED', message: result.message }, status: 502 };
}

/**
 * Reads a request body as text, refusing one past `BODY_MAX` characters.
 *
 * @param request The request to read.
 *
 * @returns The body. It rejects when the body is too large or the request fails.
 */
function readBody(request: IncomingMessage): Promise<string> {
  const { promise, reject, resolve } = Promise.withResolvers<string>();

  let body = '';

  function onData(text: string): void {
    body += text;

    if (body.length <= BODY_MAX) {
      return;
    }

    reject(new Error('The body is too large'));
    request.destroy();
  }

  request.setEncoding('utf8');
  request.on('data', onData);
  request.once('end', () => resolve(body));
  request.once('error', reject);

  return promise;
}

/**
 * Reads a request body as JSON and checks it against `schema`.
 *
 * @param request The request to read.
 * @param schema What the body must be.
 *
 * @returns The checked body, or `{ ok: false }` for a body that is too large, not JSON or not what `schema` asks.
 */
async function readJsonBody<T>(
  request: IncomingMessage,
  schema: z.ZodMiniType<T>,
): Promise<{ data: T; ok: true } | { ok: false }> {
  try {
    const raw = await readBody(request);
    const parsed = schema.safeParse(JSON.parse(raw));

    return parsed.success ? { data: parsed.data, ok: true } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/**
 * Answers a `POST` whose body `schema` checks: `400 INVALID_BODY` with `invalidMessage`, or the status and body
 * `handler` resolves to.
 *
 * @param request The request.
 * @param response The response to write.
 * @param schema What the body must be.
 * @param invalidMessage What a `400` says, written for the user.
 * @param handler Runs the request on the checked body.
 */
async function postWithBody<T>(
  request: IncomingMessage,
  response: ServerResponse,
  schema: z.ZodMiniType<T>,
  invalidMessage: LocalizedText,
  handler: (data: T) => Promise<RouteAnswer>,
): Promise<void> {
  const body = await readJsonBody(request, schema);

  if (!body.ok) {
    send(response, 400, { error: 'INVALID_BODY', message: invalidMessage });

    return;
  }

  const answer = await handler(body.data);

  send(response, answer.status, answer.body);
}

function conversationLimit(url: URL): number {
  const rawLimit = Number(url.searchParams.get('limit') ?? CONVERSATIONS_LIMIT_DEFAULT);

  return Number.isSafeInteger(rawLimit) && rawLimit >= 0
    ? Math.min(rawLimit, CONVERSATIONS_LIMIT_MAX)
    : CONVERSATIONS_LIMIT_DEFAULT;
}

/**
 * Answers a client `GET` route.
 *
 * @param client The `agy` CLI client.
 * @param jobs The action jobs, for `GET /jobs`.
 * @param url The request's URL; `fresh=1` skips the cache.
 * @param response The response to write.
 *
 * @returns Whether the path was a `GET` route.
 */
async function isHandledGetRoute(client: AgyClient, jobs: Jobs, url: URL, response: ServerResponse): Promise<boolean> {
  const isFresh = url.searchParams.get('fresh') === '1';
  const isDeferred = url.searchParams.get('messages') === 'deferred';

  switch (url.pathname) {
    case '/account': {
      const account = await client.getAccount(isFresh);

      send(response, 200, {
        ...account,
        auth: isDeferred ? account.auth : authForHttp(account.auth),
        machine: hostname(),
      });

      return true;
    }

    case '/conversations': {
      const sort = url.searchParams.get('sort') === 'age' ? 'age' : 'size';

      send(response, 200, await client.listConversations(sort, conversationLimit(url), isFresh));

      return true;
    }

    case '/conversations/backups': {
      const answer = previewAnswerOf(await client.listCompactBackups(isFresh));

      send(response, answer.status, answer.body);

      return true;
    }

    case '/diagnostics': {
      send(response, 200, await client.getDiagnostics(isFresh));

      return true;
    }

    case '/jobs': {
      const reply = jobs.get(url.searchParams.get('id') ?? '');

      if (reply) {
        send(response, 200, reply);
      } else {
        send(response, 404, { error: 'NOT_FOUND' });
      }

      return true;
    }

    case '/mcp': {
      send(response, 200, { items: await client.listMcpServers(isFresh) });

      return true;
    }

    case '/models': {
      send(response, 200, { items: await client.listModels(isFresh) });

      return true;
    }

    case '/plugins': {
      send(response, 200, { items: await client.listPlugins(isFresh) });

      return true;
    }

    case '/remote-control': {
      const remote = await client.getRemoteControl(isFresh);

      send(response, 200, isDeferred || DAEMON_STATES.has(remote.rawStatus.toLowerCase())
        ? remote
        : { ...remote, rawStatus: t('remote-control.read-failed', { detail: remote.rawStatus }) });

      return true;
    }

    case '/services': {
      const services = await client.getServices(isFresh);

      if (services) {
        send(response, 200, { ...services, machine: hostname() });
      } else {
        send(response, 502, { error: 'AGY_FAILED', message: t('services.unavailable') });
      }

      return true;
    }

    case '/status': {
      const query = url.searchParams.get('locale');
      const locale = isOpenChamberLocale(query) ? query : requestLocale(response.req);
      const [account, services] = await Promise.all([client.getAccount(isFresh), client.getServices(isFresh)]);

      send(response, 200, statusView(account, locale, services));

      return true;
    }

    case '/updates': {
      send(response, 200, await client.getUpdate());

      return true;
    }

    default: {
      return false;
    }
  }
}

/**
 * Answers a client `POST` route. Every action that changes something runs as a job (`jobs.run`) keyed by the resource it
 * works on: its reply is the result when it finished within the reply wait, or a pending job to poll on `GET /jobs`;
 * another action on a busy resource gets `409`, and one more while 16 run gets `429`, both `{ error: 'BUSY', message }`.
 *
 * @param client The `agy` CLI client.
 * @param jobs The action jobs.
 * @param pathname The request's path.
 * @param request The request, whose body some routes read.
 * @param response The response to write.
 *
 * @returns Whether the path was a `POST` route.
 */
async function isHandledPostRoute(
  client: AgyClient,
  jobs: Jobs,
  pathname: string,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<boolean> {
  switch (pathname) {
    case '/conversations/clean': {
      await postWithBody(request, response, cleanBodySchema, CLEAN_INVALID_MESSAGE, async (options) => {
        return answerOf(await jobs.run('conversations', client.cleanConversations, options));
      });

      return true;
    }

    case '/conversations/clean/preview': {
      await postWithBody(request, response, cleanPreviewBodySchema, CLEAN_INVALID_MESSAGE, async (options) => {
        return previewAnswerOf(await client.previewCleanConversations(options));
      });

      return true;
    }

    case '/conversations/compact': {
      await postWithBody(request, response, compactBodySchema, t('service.invalid.compact'), async (options) => {
        return answerOf(await jobs.run('conversations', client.compactConversations, options));
      });

      return true;
    }

    case '/conversations/compact/delete-backups': {
      await postWithBody(request, response, compactBodySchema, t('service.invalid.backups'), async (options) => {
        return answerOf(await jobs.run('conversations', client.deleteCompactBackups, options));
      });

      return true;
    }

    case '/conversations/compact/preview': {
      await postWithBody(request, response, compactBodySchema, t('service.invalid.compact'), async (options) => {
        return previewAnswerOf(await client.previewCompactConversations(options));
      });

      return true;
    }

    case '/conversations/compact/undo': {
      await postWithBody(request, response, undoCompactBodySchema, t('service.invalid.restore'), async (body) => {
        return answerOf(await jobs.run('conversations', client.undoCompactConversations, body.ids));
      });

      return true;
    }

    case '/login/cancel': {
      client.cancelLogin();
      send(response, 200, { ok: true });

      return true;
    }

    case '/login/code': {
      await postWithBody(request, response, loginCodeBodySchema, t('service.invalid.code'), async (body) => {
        return { body: await client.submitLoginCode(body.code), status: 200 };
      });

      return true;
    }

    case '/login/start': {
      send(response, 200, await client.startLogin());

      return true;
    }

    case '/logout': {
      const answer = answerOf(await jobs.run('logout', client.logout));

      send(response, answer.status, answer.body);

      return true;
    }

    case '/mcp/add': {
      await postWithBody(request, response, addMcpBodySchema, t('service.invalid.server'), async (input) => {
        return answerOf(await jobs.run(`mcp:${input.name}`, client.addMcpServer, input));
      });

      return true;
    }

    case '/mcp/remove': {
      await postWithBody(request, response, namedBodySchema, t('service.invalid.server-name'), async (body) => {
        return answerOf(await jobs.run(`mcp:${body.name}`, client.removeMcpServer, body.name));
      });

      return true;
    }

    case '/mcp/toggle': {
      await postWithBody(
        request,
        response,
        toggleNamedBodySchema,
        t('service.invalid.server-state'),
        async (body) => {
          return answerOf(await jobs.run(`mcp:${body.name}`, client.toggleMcpServer, body.name, body.enabled));
        },
      );

      return true;
    }

    case '/plugins/import': {
      await postWithBody(request, response, importPluginsBodySchema, t('service.invalid.plugin-source'), async (body) => {
        return answerOf(await jobs.run('plugins/import', client.importPlugins, body.source));
      });

      return true;
    }

    case '/plugins/install': {
      await postWithBody(request, response, installPluginBodySchema, t('service.invalid.plugin-target'), async (body) => {
        return answerOf(await jobs.run(`plugin:${body.target}`, client.installPlugin, body.target));
      });

      return true;
    }

    case '/plugins/toggle': {
      await postWithBody(
        request,
        response,
        toggleNamedBodySchema,
        t('service.invalid.plugin-state'),
        async (body) => {
          return answerOf(await jobs.run(`plugin:${body.name}`, client.togglePlugin, body.name, body.enabled));
        },
      );

      return true;
    }

    case '/plugins/uninstall': {
      await postWithBody(request, response, namedBodySchema, t('service.invalid.plugin-name'), async (body) => {
        return answerOf(await jobs.run(`plugin:${body.name}`, client.uninstallPlugin, body.name));
      });

      return true;
    }

    case '/plugins/validate': {
      await postWithBody(request, response, validatePluginBodySchema, t('service.invalid.plugin-path'), async (body) => {
        return { body: await client.validatePlugin(body.target), status: 200 };
      });

      return true;
    }

    case '/remote-control': {
      await postWithBody(request, response, remoteControlBodySchema, t('service.invalid.daemon'), async (body) => {
        return answerOf(await jobs.run('remote-control', client.setRemoteControl, body));
      });

      return true;
    }

    case '/services/server': {
      await postWithBody(request, response, serverBodySchema, t('services.invalid'), async ({ action }) => {
        return answerOf(await jobs.run('server', client.setServer, action));
      });

      return true;
    }

    case '/status': {
      await postWithBody(request, response, z.object({ id: z.literal('refresh') }), t('service.invalid.refresh'), async () => {
        await Promise.all([client.getAccount(true), client.getServices(true)]);

        return { body: { ok: true }, status: 200 };
      });

      return true;
    }

    case '/update': {
      const answer = answerOf(await jobs.run('update', client.runUpdate));

      send(response, answer.status, answer.body);

      return true;
    }

    default: {
      return false;
    }
  }
}

/**
 * Answers a request for the Panel and Work Status routes: the route's answer, `405` or `404` when no route takes it, or
 * `500` when the client threw.
 *
 * @param client The `agy` CLI client.
 * @param jobs The action jobs.
 * @param url The request's URL.
 * @param request The request.
 * @param response The response to write.
 */
async function answerClientRoute(
  client: AgyClient,
  jobs: Jobs,
  url: URL,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  try {
    const isHandled = request.method === 'GET'
      ? await isHandledGetRoute(client, jobs, url, response)
      : (request.method === 'POST'
          ? await isHandledPostRoute(client, jobs, url.pathname, request, response)
          : false);

    if (!isHandled) {
      answerUnmatched(response, url.pathname, true);
    }
  } catch (error: unknown) {
    if (response.headersSent) {
      // The answer was cut short: close it rather than write a second one.
      response.destroy();

      return;
    }

    const message = error instanceof Error ? error.message : String(error);

    send(response, 500, { error: 'INTERNAL_ERROR', message });
  }
}

/**
 * The Service's HTTP server, on OpenChamber's service contract: every request carries the token as its bearer,
 * `GET /health` says it is ready, `POST /quota` answers OpenChamber's usage read, and the Panel/Status routes
 * delegate to the `agy` CLI client.
 *
 * @param options The token, usage card reader, and optional `agy` CLI client.
 *
 * @returns The server, not listening yet.
 */
export function createService(options: ServiceOptions): Server {
  const jobs = options.jobs ?? createJobs();

  async function answerUsageRead(request: IncomingMessage, response: ServerResponse): Promise<void> {
    let body: string;

    try {
      body = await readBody(request);
    } catch {
      send(response, 400, { error: 'NOT_A_USAGE_READ' });

      return;
    }

    if (!readQuotaProviderRequest(body)) {
      send(response, 400, { error: 'NOT_A_USAGE_READ' });

      return;
    }

    const locale = requestLocale(request);

    try {
      send(response, 200, { data: await options.readCard(locale), ok: true });
    } catch (error: unknown) {
      const message = t('quota.read-failed', { detail: String(error) });

      send(response, 200, { data: failedCard(messageText(message, translate.bind(null, locale))), ok: true });
    }
  }

  function onRequest(request: IncomingMessage, response: ServerResponse): void {
    if (!options.token || request.headers.authorization !== `Bearer ${options.token}`) {
      send(response, 401, { error: 'UNAUTHORIZED' });

      return;
    }

    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const route = url.pathname;

    if (route === '/health' && request.method === 'GET') {
      send(response, 200, { ok: true, version: packageJson.version });

      return;
    }

    if (route === QUOTA_PROVIDER_PATH && request.method === 'POST') {
      void answerUsageRead(request, response);

      return;
    }

    if (options.client) {
      void answerClientRoute(options.client, jobs, url, request, response);

      return;
    }

    answerUnmatched(response, route, false);
  }

  return createServer(onRequest);
}
