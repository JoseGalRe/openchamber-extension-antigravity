# openchamber-extension-antigravity

An OpenChamber extension for Google Antigravity. It carries the published OpenCode plugin
`@josegalre/opencode-plugin-antigravity-acp` into the OpenCode that OpenChamber starts, shows the Antigravity quota on
OpenChamber's Usage page from a local service that runs the official `agy` CLI, and adds two frames over the same
service: the Antigravity panel (rail icon, full page and mobile; account, maintenance, tools, services and diagnostics) and
a Work Status section (Gemini quota used, sign-in and shared server state). It ships as a ZIP installed from Settings →
Extensions.

The plugin lives in `../opencode-plugin-antigravity-acp`. Its boundaries, toolchain and code format apply here too;
this file repeats what this repository needs and adds what is its own.

## Read when

- **`docs/verified-facts.md`**: before relying on how OpenChamber or `agy` behaves (a limit, an output format, an
  environment detail). Add what you verify, with the version and date.
- **`docs/releasing.md`**: before a release or a change under `.github/workflows/`.
- **`PRODUCT.md`** and **`DESIGN.md`**: before changing what the Panel or the Work Status section offers or how they
  look.

## Boundaries that do not move

- **`agy` owns local state and actions** (decided 2026-11-25, widened 2026-12-18). The service reads local state and acts
  on it only by running `agy` as the user would in a terminal: a slash command its `/help` lists in print mode
  (`agy --print /usage --output-format json`), or, since 2026-12-11, one of these native subcommands: `--help`,
  `--version`, `usage --json`, `login --status`, `login --no-browser`, `logout`, `models`, `conversations` (`list`,
  `clean`, `compact`, each action also as `--dry-run`; `compact --undo` and `--delete-backups`), `mcp`, `plugin`,
  `remote-control`, `server` (`status`, `start`, `stop`, `restart --wait`), `update`, `changelog`.
  Require `server` in native `--help` and a fresh, compatible status before a server action. Never force a restart.
  `login --no-browser` relays the authorization code the user pastes to `agy`'s stdin; the service never logs
  or stores it (it keeps it only to scrub it from a failure message). Every
  name, id or target the Panel sends is validated before it reaches `agy` (no leading `-`, no control character,
  conversation ids as `agy` lists them, a clean needs a non-zero filter and `keepRecent` alone keeps at least one,
  the code passes `isValidLoginCode`, which the Panel shares), and `mcp add` passes the command after `--`. Never read
  `agy`'s or Antigravity's credentials, never call a Google endpoint, never pass a flag that changes where `agy`
  connects. The one variable the service adds to `agy`'s environment is `XDG_RUNTIME_DIR` (`/run/user/<uid>`, when
  unset and the user owns it): the systemd user runtime folder `agy remote-control` needs to reach the user bus that
  runs its daemon, not where `agy` connects. `agy` never gets OpenChamber's `OPENCHAMBER_SERVICE_*` (port, token).
  OpenChamber's built-in Antigravity usage provider reads the credentials from disk and calls Google's quota endpoint
  with them; that is exactly what this extension does not do.
- **Published version only** (2026-12-18). The Panel's `GET /updates` is the sole exception to CLI-only reads.
  `src/agy/updates/` reads the public CLI changelog at one fixed GitHub URL without credentials or redirects.
  Never send local data. See `README.md` (Terms and privacy) for timing. Keep a failed check distinct from a
  current version. Only a confirmed `agy update` installs anything. Usage and Work Status never check releases.
- **`/usage` only after `/help`** (decided 2026-11-25; native read added 2026-12-11). `agy` 1.5.17 sends a slash
  command it does not know to the model as a prompt, which starts a conversation and spends quota. So the usage read
  first runs `agy --help` once per `agy` build (path, size, modification time; native and offline, 3 seconds at most)
  and, when its `Available subcommands:` list names `usage`, reads `agy usage --json` (the same JSON as the print path).
  A `--help` that times out, or a `usage --json` answered as a model turn or another command, ends that read with a
  failed reading and counts as not listing `usage`: later reads of that build take the print path (one that could not
  start is asked again). So a request runs at most `--help` and `usage --json` (3 + 8 seconds) or `/help` and `/usage`
  (8 + 8, after a `--help` that answered at once). A `--help` that answers without `usage` leaves the print path: the
  service runs `/help` once per build and runs `/usage` only when `agy` answered `/help` as the `help` command and its
  list names `usage`. A build that answered either command as a model turn (no `command`, or another `command.name`), or
  whose `/help` timed out or failed (a real `/help` answers at once, offline), is never asked again while the service
  runs. The account's `/credits` read shares that one `/help` per build (the Probe in `src/agy/usage/`): it runs only
  when the list names `credits`, a `/credits` that times out is not asked again for that build, and one answered as a
  model turn makes the whole build unfit. Never run `agy --print` with anything but a slash command its `/help` lists,
  tests and manual checks included.
- **The plugin as published** (decided 2026-11-25; `tui.js` added 2026-12-10). The ZIP carries the npm package's
  `dist/index.js` and, since plugin 0.12.0, its `dist/tui.js` byte for byte, with its LICENSE, in `dist/plugin/`: no
  patching, no wrapper. The folder's `package.json` maps `exports` `.` and `./server` to `index.js` and `./tui` to
  `tui.js`, so OpenCode's server loads the provider and its TUI loads the terminal usage view by the package name.
  OpenChamber passes scalar options from `contributes.opencodePlugin.options` directly. Match their defaults to the
  pinned plugin. Keep `toolsPromptMode` and `toolsPromptText` separate: the SDK rejects nested values. Keep arrays
  in advanced OpenCode configuration.
- **Gemini on the card, the other groups as windows too** (decided 2026-12-09, changed 2026-12-10). The card's windows
  are the Gemini group's `5h` and `weekly` (the group whose bucket ids start with `gemini-`), named in English `Gemini (5h)` and
  `Gemini (weekly)`; without it the card fails. Every other group `/usage` lists (Claude and GPT, which the plugin runs
  with `"models": "all"`) goes in `usage.windows` too, one window per window named `Others (<window>)`; a second group
  with the same window keeps `<group name> (<window>)`. Windows, not model quotas: OpenChamber shows a model's first
  window only and puts that window's localized label beside the name, so `Others (5h)` as a model read
  `Others (5h) · 5 horas`, while a window is shown under its own key. All windows together stay within OpenChamber's
  32. A group `/usage` does not list is not shown.

## Layout

`src/` has one folder per domain (`agy`, `openchamber`, `frames`) and, inside it, one folder per module that holds the
module, its `*.types.ts` and its `*.test.ts`. Nothing but `src/index.ts` sits directly in `src/` or in a domain folder,
except the frames' shared `base.css` and `tsconfig.json`.

- `src/index.ts`: the service, the build entry. It reads `OPENCHAMBER_SERVICE_PORT` and `OPENCHAMBER_SERVICE_TOKEN`
  and listens on loopback.
- `src/agy/cli/`: finds `agy` (the `PATH` OpenChamber hands the service, then `~/.local/bin`, where `agy` installs
  itself), runs a slash command in print mode or a native subcommand (`SIGTERM` at its time limit, `SIGKILL` two
  seconds later; settled half a second after the process exits even if a daemon it started holds the pipes, which are
  then drained and unreferenced, never closed, so the daemon lives), runs the interactive `agy login --no-browser`, and
  derives `agy`'s environment (`XDG_RUNTIME_DIR`).
- `src/agy/login-code/`: `isValidLoginCode`, the authorization code rule the service and the Panel share; no Node
  built-in, so the frames import it.
- `src/agy/usage/`: the usage read: the native `agy --help` check and `usage --json` read, the `/help` Probe (shared
  with `/credits`) for the print path, the JSON schemas (`zod/mini`), the shared read in flight and the last reading,
  kept for a minute whether it succeeded or not.
- `src/agy/commands/`: the `agy` client behind the Panel and Work Status routes: the native subcommands, their parsers
  (the clean, compact and backup dry runs as a `ConversationsPreview`), and stale-while-revalidate caches that keep
  only successful reads (a missing `agy` is never cached; the backup listing is emptied by every conversations action).
- `src/openchamber/usage-card/`: the reading as OpenChamber's usage card (`QuotaProviderUsageData`).
- `src/openchamber/service/`: the HTTP server on OpenChamber's service contract: the bearer token, `GET /health`,
  `POST /quota`, and the Panel and Work Status routes (`400 INVALID_BODY` for a body it refuses, `405` with `Allow` for
  a known path on the wrong method). The previews are reads, not jobs: `POST /conversations/clean/preview` (the clean's
  filters without `dryRun`), `POST /conversations/compact/preview` and `GET /conversations/backups` answer `200` with a
  `ConversationsPreview`, or `502 { error: 'AGY_FAILED', message }` when `agy` gave none (an empty preview would read
  as nothing to touch). `POST /conversations/compact/undo` (`{ ids }`, at least one) and
  `POST /conversations/compact/delete-backups` (`{ ids? }`) are `conversations` jobs. Every route answers within 12 to
  15 seconds, since OpenChamber cuts a service request at 20 (`docs/verified-facts.md`): an action answers its
  `CommandActionResult` or a `PendingAction` (`{ jobId, pending: true }`) to poll on `GET /jobs?id=`;
  `/login/start` and `/login/code` answer the current state (`starting`, `completing`) after 12 seconds and the Panel
  polls `GET /account?fresh=1`; the account read stops at 15 seconds and leaves out a late `/usage` or `/credits`.
- `src/openchamber/jobs/`: the action jobs, keyed by the resource they work on (`plugin:<name>`, `mcp:<name>`,
  `conversations`, `remote-control`, `server`, `update`, `logout`, `plugins/import`), one at a time per resource: the same
  action with equal arguments answers the running job, anything else `409 { error: 'BUSY', message }`; at most 16
  run (`429 BUSY` past that). A 12-second reply wait; finished results kept ten minutes, at most 16 of them.
- `src/openchamber/global-plugin/`: looks for a copy of the plugin the user installed in OpenCode's global config or
  plugins folder, which would shadow the bundled one.
- `src/frames/panel/`: the Panel (Solid). Name folders and files by domain: `tabs/account/account.tsx`,
  `tabs/services/sections/remote-control/remote-control.tsx`. Keep types and tests beside each component,
  tests that combine sections in the tab, and cross-tab tests in `panel.test.tsx`.
  Keep the native host header outside the frame. See `DESIGN.md` for tabs, Refresh and the update notice.
- `src/openchamber/status-view/`: native Work Status (`/status`), including its folded summary. A declared `source`
  takes precedence over the frame in `src/frames/status/`. Keep account identifiers and login URLs out of both.
- `src/openchamber/i18n/`: add a language as `locales/<language-tag>.json` (for example `pt-BR.json`). Mirror the
  nested kebab-case keys and `{{name}}` placeholders in `en.json`, the type source and fallback. Vite+ bundles all
  catalogs in the service and both frames. `pnpm test src/openchamber/i18n` checks every catalog.
  Keep `i18n.ts` generic. Put Antigravity labels shared by the service and frames in `i18n.messages.ts`.
  Send only static action outcomes through the host notification channel.
- `src/frames/components/<name>/`: one folder per shared component, with its tests and any local types.
  `kit/` connects the SDK controls to Solid. Import SDK prop types directly when they need no extension.
- `src/frames/sections/`: keep a stable `Section` id across language and label changes. Store one collapsed
  boolean per `sections.v1.<id>` in SDK device storage when advertised, otherwise keep choices in the panel.
- `src/frames/client/`: the frames' typed client for the service routes, and the quota formatting they share.
- `src/frames/testing/`: the frames' test helpers (role and label queries, typing that waits for Solid's flush,
  deferred answers, mounting a view); only tests import it.
- `tests/fixtures/fake-agy.ts`: a stand-in for `agy`, run through a `#!/bin/sh` `agy` the tests write in a temporary
  folder. Print mode answers `/help`, `/usage` (it lists the Claude and GPT group as 1.5.27 does) and `/credits`;
  `usage --json` answers what `/usage` does (and follows `turn`, `slow` and `error` too); the native subcommands the
  client runs answer with `agy` 1.5.29's real output (`--help`'s subcommand names, the clean and compact dry runs,
  `compact --undo` without ids, `No pre-compact backups found.`). `FAKE_AGY` picks how it behaves: `ok`, `no-usage`
  (neither `/help` nor `--help` lists `usage`), `no-native-usage` (`--help` does not list `usage`), `backups`
  (`compact --delete-backups --dry-run` lists two rows in the assumed, unverified format), `turn`, `slow`, `error`,
  `signed-out`, and for `login --no-browser` `login-fail`, `login-slow`, `login-split` (the URL in two writes),
  `login-other-url`, `login-plain-url`, `login-no-newline` (ends its output with the URL, taken once the output is idle
  for 500 ms), `login-no-stdin` (closes its input: EPIPE), `login-hang`
  (ignores `SIGTERM` once it has the code) and `login-daemon` (fails, leaving a daemon on its pipes). Its invalid-code
  message echoes the code as typed and URL-encoded. `remote-control status` answers as 1.5.29 does: the user bus error
  without `XDG_RUNTIME_DIR`, else `inactive` with the log hint on stderr. The fake-only subcommands `daemon` (leaves a
  child that keeps writing to the stdout it inherited) and `stubborn` (ignores `SIGTERM`) test the runner.
  `FAKE_AGY_LOG` records its arguments. Tests never run the real `agy`; a test that starts a process stops it by its
  PID.
- `scripts/<domain>/<name>/`: keep each script with its `<name>.test.ts` and, when needed, `<name>.types.ts`.
  `package/` builds and checks the installable ZIP, `release/` handles metadata, notes and publishing to `origin`,
  and `ci/` runs the workflow steps. CI scripts run directly in Node without installed packages.
  `scripts/package/zip/zip.test.ts` checks the ZIP as OpenChamber's installer does; it is skipped without one.
- `assets/icon.svg`: the extension's icon, which OpenChamber draws on the Usage card: Antigravity's mark, the same
  path OpenChamber's own icon sprite uses for Antigravity (`app-antigravity`).

## Toolchain

Vite+ (`vp`) owns formatting, Oxlint, the type check, tests and hooks, configured in `vite.config.ts` as in the plugin.
ESLint runs beside it (`eslint.config.ts`, loaded natively with `--flag unstable_native_nodejs_ts_config`):
`@josegalre/code-standards-eslint` for style and `eslint-plugin-solid` (its `v2` config) for the frames' reactivity.
Fix what a rule reports instead of disabling it. cspell checks the spelling of code and docs (`cspell.json`).

- Node `>=26.13.1` and pnpm `>=12.16.1` for development (`engines`). The service itself is built for Node 22
  (`target: 'node22'`): OpenChamber runs it with its own runtime, Node under Electron or Bun on the web.
- `pnpm build`: `vp pack` bundles `src/index.ts` and every dependency (`@openchamber/sdk`, `zod`) into one minified ESM
  file, `dist/service/index.js`, which imports only Node built-ins. Its banner carries the licenses of what it bundles
  (`BUNDLED_LICENSES`).
- `pnpm run zip`: the build, then `scripts/package/zip/zip.ts`: `dist/openchamber-extension-antigravity-<version>.zip`.
- `pnpm ready`, the gate CI runs: `vp check --no-fmt`, `eslint:check`, `cspell:check`, the ZIP, then
  `vp test --coverage` (100% of statements, branches, functions and lines).
- Scripts: `build`, `zip`, `test` / `test:coverage`, `lint:check` / `lint:fix` (Oxlint), `eslint:check` /
  `eslint:fix`, `cspell:check`, `ready`, `release`, and `eslint`, the bare command the other two extend. Name new ones
  `<tool>:<action>`. ESLint keeps a cache in `node_modules/.cache/eslint.json`; delete it when a result looks stale.
- `pnpm-workspace.yaml` exempts the plugin and `@openchamber/sdk` from the one-day release age: both are released
  together with this extension.
- A new plugin version: bump the `@josegalre/opencode-plugin-antigravity-acp` pin, `pnpm install`, `pnpm ready`, and
  release the extension.
- To try the built service against the real `agy`, start `dist/service/index.js` with `OPENCHAMBER_SERVICE_PORT` and
  `OPENCHAMBER_SERVICE_TOKEN` under `env -i PATH=/usr/bin:/bin HOME=$HOME` (OpenChamber hands a service only PATH, HOME,
  temp and locale), `POST /quota` a `usage.read` or `GET` a Panel route (`/account`, `/models`, …) with that bearer,
  and stop it by its PID. Try an action only as a dry run (`POST /conversations/clean` with `dryRun: true`).
- GitHub CI checks `main`, pull requests and manual runs. Keep SonarQube coverage aligned with Vite+.
  Only tags publish releases. See `docs/releasing.md` for scan conditions and setup.

## Code format

The plugin's AGENTS.md (_Code format_) is the reference; in short:

- Every type lives in the module's `*.types.ts`, private ones too, with a JSDoc block on the type and on every
  property. A function-typed property documents its parameters, result and an `@example`.
- Value imports first, then `import type` (local before external). Keep `.ts` and `.tsx` extensions. Use `./` or
  `../` for nearby modules and `agy/`, `frames/`, `openchamber/` or `tests/` for longer paths. Vite and the pack
  builds read these aliases from `tsconfig.node.json`. Use `#root/` from `package.json` for files at the project
  root and for longer paths in scripts that Node runs directly.
- Functions and closures only, no classes. `isolatedDeclarations` is on: every export carries an explicit type.
- No function that only forwards: pass the function itself (`listModels: modelsCache.get`) or call it where it is
  needed. A callback of one expression used once is an inline arrow (`setTimeout(() => child.kill('SIGKILL'), …)`,
  `createMemo(() => props.account.value)`, `keyed={(server) => server.name}`). A callback is a named function, declared
  before the call, only when it has several statements, is used more than once, or its name says what the expression
  does not (a type predicate, a domain rule such as `isCleanAmount`). Here this rule replaces the plugin's
  named-callback rule (decided 2026-12-11).
- Comments on declarations are `/** */` blocks on their own lines; an exported function's JSDoc has `@param` and
  `@returns`. `//` only inside a function body, for what the code cannot say. No file-header comments.
- Blank lines between blocks as the plugin's _Blank lines_ says.

## Frames

The Panel and the Work Status section are Solid 2 (`solid-js` and `@solidjs/web`), each built as one classic IIFE
bundle that OpenChamber loads in a sandboxed iframe. They talk only to this extension's service, through
`src/frames/client/`.

- The host comes from `connectHost()` once, in each frame's `index.tsx`. The build emits `main.js` for both frames.
  A frame types the host as a `Pick<HostClient, …>` of what it
  calls, and its tests build their host from that same type, so a method the SDK does not have fails the type check.
- Reactive reads stay in a tracked scope (JSX, `createMemo`, an effect's compute, an event handler). A prop read once
  on purpose, such as the host, is read with `untrack(() => props.host)`. Flow callbacks (`<Show>`, `<For>`) read
  their accessor inside the JSX they return, not at the top of the callback.
- Every resource the service reads has its own `ResourceState` and its own error, and a newer answer always wins:
  each read carries a sequence number and an older answer is dropped. Nothing is written after the frame unmounts.
- JSX event handlers are inline arrows. The SDK kit (`@openchamber/sdk/ui`) is wrapped as Solid components in
  `src/frames/components/`; use those, and add a wrapper there before using a new kit control.
- An action that changes the session or deletes something (sign out, clean, remove, uninstall, update) asks first in
  an inline `ConfirmRow`, never a modal. Its result is an `Outcome`: `role="status"` with `Done:`, or `role="alert"`
  with `Error:`, so success and failure are not told apart by color alone. Every control has an accessible name;
  repeated buttons name their item (`Remove fs`).
- Open links through the host. Require `isHttpsUrl` for external URLs. Never auto-open CLI text.
- Tests query by role and label through `src/frames/testing/` and type with `typeInto`, which waits for Solid's flush;
  no structural selectors and no `if (element)` guards.
- Use literal `t('…')` calls so i18n Ally can find every translation. In Solid, get `t` from `useContext(Locale)`
  for reactive strings. Outside components, import `t` from `src/openchamber/i18n/i18n.ts`. Cache the resulting
  message, never its translation: the Usage card and ordinary HTTP responses use each request's `x-openchamber-locale`.
  Frames request `messages=deferred` and resolve messages with `messageText` at render time so visible feedback follows
  language changes. Reserve `Message` for errors and action feedback. Keep CLI data (`summary`, `title`, `rawStatus`),
  user input and resource names as strings. Supply missing labels in the frame or plain HTTP response, not the parser.
