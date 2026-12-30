# Verified facts about OpenChamber and `agy`

What was checked in the OpenChamber source or by running the real binaries, with the version and date of each check.
Recheck a fact before relying on it after an upgrade, and add what you verify here.

## OpenChamber 2.12.1 on extension updates (2026-12-30)

- The [service launcher](https://github.com/openchamber/openchamber/blob/v2.12.1/packages/web/server/lib/guests/service.ts#L479-L506)
  starts the service in `packageRoot`. It first creates `OPENCHAMBER_SERVICE_DATA_DIR` under
  [`guest-data/<id>`](https://github.com/openchamber/openchamber/blob/v2.12.1/packages/web/server/lib/guests/storage.ts#L18),
  outside the checkout. The [update](https://github.com/openchamber/openchamber/blob/v2.12.1/packages/web/server/lib/guests/updates.ts#L393-L400)
  stops the service before swapping the checkout.
- [Issue #7](https://github.com/JoseGalRe/openchamber-extension-antigravity/issues/7) reports that a detached
  `agy` updater held the checkout open on Windows 11. On Linux a simulated CLI and its detached child inherited
  the service's working directory. The Windows rename failure was not reproduced locally.

## Extension 0.17.0 and plugin 0.20.1 (2026-12-30)

- The built service's `GET /diagnostics` reported extension 0.17.0, bundled plugin 0.20.1 and `agy` 1.6.6 on
  Linux. Both plugin bundles in the ZIP matched the npm package byte for byte. The eleven plugin options kept
  their IDs, types and defaults from 0.16.0.
- SDKs 2.11.2 and 2.12.1 parsed the ZIP manifest. Comparing the [2.11.2 and 2.12.1 sources](https://github.com/openchamber/openchamber/compare/v2.11.2...v2.12.1)
  showed identical `opencode-plugin-schemas.ts`, `status-control-schemas.ts` and `status-view-schemas.ts`.
- With plugin 0.20.0, OpenCode 2.7.0 `run --standalone` and `fake-agy`, a separate test plugin added
  messages through the global `experimental.step` hook. ACP received the unmarked text and text marked with
  a custom `metadata.source` alongside the user's input. The plugin filtered out `source: "automation"`.
  The `context` hook saw all four messages as `role: "user"`; `session.context()` identified the three added
  messages as `synthetic` with matching IDs. With 0.20.1 only the user's input reached ACP. This test used
  no real model.

## OpenChamber SDK 2.11.2 (2026-12-23)

- `parseManifestJson` returned identical manifests and versions for the extension's `0.13.1` package with and
  without the `@josegalre/` npm scope. Both have `contributes.panel.id` set to `antigravity`.

## OpenChamber SDK 2.11.0 (2026-12-18)

- `parseManifestJson` in SDK 2.10.2 and 2.11.0 accepted the same ZIP manifest with all nine options for plugin
  0.16.1. Both versions accepted `↻` as the native Work Status refresh button label and rejected `icon` and
  `tooltip` separately in `guestStatusViewSchema`.

## OpenChamber 2.10.2 and agy 1.6.0 (2026-12-18)

- Native Work Status header buttons accept only `kind`, `id`, `label` and optional `disabled`. The SDK's
  `guestStatusViewSchema` rejects `icon` and `tooltip`. The web host uses `label` for the visible text, tooltip
  and accessible name (`StatusHeaderControls`). The refresh button uses `↻` for all three. The fallback frame
  can render `RefreshIcon` with a separate localized label.
- The SDK documents browser-profile storage via `host.storage` with `scope: 'device'` when
  `features.deviceStorage` is true (`API.md` lines 317–321).
- The installed web host passes `locale`, `directory` and `sessionId` to the custom Work Status source. SDK
  `onSettings` exposes extension settings. Neither exposes the Usage card's `displayMode`.
- `agy --help` lists `server`. `agy help server` lists `status`, `start`, `stop`, `restart` and `run`.
  `agy server restart --help` offers `--wait` and `--force`.
  The extension limits `--wait` to one minute and never forces a restart. `agy server status` returned
  `Status: inactive` with exit code 0. Active status, server version and turn count formats are provisional:
  tests use synthetic output. No real server was started or stopped.
- `agy conversations list --help` exposes sorting and a limit, without a live status filter.
- `agy update --help` and `agy help update` returned `Usage of update:` and exit code 2 without a check-only
  option. The first release heading in the public CLI changelog was `## 1.6.0`. The built service returned
  `installed: "1.6.0"`, `published: "1.6.0"`, `available: false` at `/updates`, an inactive server at `/services`
  and four rows including the server at `/status?locale=es`.

## OpenChamber 2.10.2 and agy 1.5.32 (2026-12-16)

- SDK 2.10.2 accepts the extension manifest with scalar `opencodePlugin.options`, `notify` and both `entry` and
  `source` in `statusSection`. The Work Status renderer selects the native source over the frame when present.
  The service receives `locale` as a query parameter. The SDK validates the view and its summary separately from
  the Usage card. Frame service requests now also have a binary overload; the panel uses text JSON.
- SDK 2.10.2 `isOpenCodePluginOptionsObject` accepted `toolsPromptMode` and `toolsPromptText` as separate strings
  and rejected a nested object or array. `resolveOpenCodePluginDefaults` kept a dotted field ID as one literal key.
- `agy remote-control status` printed a separate `Signed in as:` line alongside daemon status, logs and instance
  name. This field belongs to the daemon. The service still checks `agy login --status` for the CLI account.
- Running the built service on loopback against the real CLI, `/account` returned the service machine,
  `/remote-control` returned the daemon account and `/status?locale=es` passed `guestStatusViewSchema` with
  three rows. The status response contained neither account nor machine name.

## OpenChamber (2.7, SDK 2.9.0)

- The usage provider is `ext-<panel.id>` (`ext-antigravity`, at most 28 characters); `usage.read` has 20 seconds.
  `quota.providers: []` because no credential comes from OpenCode.
- A panel with no `entry` is valid when the service provides a role (`provides: ["quota"]`): no rail icon.
- `contributes.opencodePlugin` is a folder inside the package. OpenCode finds its entry by `exports` beside `name` and
  loads it with nothing installed. OpenChamber passes the plugin no options, through `OPENCODE_CONFIG_CONTENT`.
  OpenCode runs only the first plugin of an id and reports the other as a duplicate; checked on OpenCode 2.4.5, the
  global config and the global plugins folder come before `OPENCODE_CONFIG`, which comes before
  `OPENCODE_CONFIG_CONTENT` and the project's config, so a copy the user installed there wins over the extension's.
- The service inherits only PATH, HOME, temp and locale from the host, and stops after 10 minutes without calls. It
  gets no `XDG_RUNTIME_DIR`: under it `agy remote-control status` prints `Daemon status: Failed to connect to user
  scope bus …` (exit 0), so the service adds the user's `/run/user/<uid>` (checked by a real smoke test, 2026-12-11).
- OpenChamber's server proxy cuts every request to a guest service at `GUEST_REQUEST_TIMEOUT_MS` = 20 seconds
  (`packages/web/server/lib/guests/routes.ts`), the frame SDK waits 20 seconds too, and an extension cannot raise
  either. So every route answers well within it: actions reply after at most 12 seconds (`ACTION_REPLY_WAIT_MS`) with
  a pending job, the login steps after 12, the account read after 15.
- A failed card (`ok: false`) keeps OpenChamber's last sample; `configured: false` shows the card as not configured.

## OpenChamber 2.10.0 and Context Mode 2.2.14 (2026-12-12)

The installed web host's `build/server/lib/agent-tool/runtime.js` registers `openchamber_secret` and
`openchamber_render` with `codeMode: false` when enabled. These are direct tools, not entries to call inside
`execute`. `ctx_doctor` reported an in-process OpenCode plugin here; `ctx_index` and `ctx_search` indexed and
queried a local document. Given these names as direct functions, the ACP plugin's `bridgeableTools` kept them,
`question` and `execute`, and dropped native file, command and web duplicates. This checks the filter with a
synthetic offer, not which tools a particular Antigravity session receives or chooses.

## `agy`

### 1.5.30 (2026-12-12)

**Checked locally.** `agy --version` prints `1.5.30`. `--help` still lists the 1.5.29 subcommands below.
`agy login --help` describes `--no-browser` as printing the sign-in URL and taking a pasted code, and `--status`
as checking sign-in with exit 0 or 1. See [who authenticates](terms.md#who-authenticates) for the panel's role.
`agy usage --help` lists `--json` as shorthand for `--output-format json`. On a metered account the JSON had
`status: "SUCCESS"`, `command.name: "usage"`, an empty conversation ID and zero total tokens. Both groups had
two buckets. `agy changelog` starts with `1.5.30:` followed by `· ` bullets.

The bundled service started with only `PATH=/usr/bin:/bin`, `HOME` and the two OpenChamber service variables.
With the real CLI, `POST /quota` returned four windows, `GET /remote-control` recognized the daemon status and
`GET /diagnostics` returned version `1.5.30` and 33 release notes, including the saved ACP permission fix
hidden by the previous ten-note cap. Diagnostics keeps all bullets up to the next version heading.

**Reported upstream, not reproduced locally.** The [1.5.30 commit](https://github.com/google-antigravity/antigravity-cli/commit/c41a9ac00a3e6f59dac39b694747df65e415c404)
changes only `CHANGELOG.md`. The following fixes run in `agy` itself:

- ACP now honors saved `allow`, `deny` and `ask` rules. MCP browser policy enforcement and shell permission
  checks also changed. Keep the CLI's decisions separate from OpenCode's own checks on bridged tools.
- Remote Control drops a previous account's tunnel on account changes. The daemon now marks conversations in use
  so cleanup can recognize them. `conversations compact` and `--undo` roll back database and write-ahead log moves
  if removing the source shared-memory file fails. Keep previews and explicit IDs; do not manipulate these files.
- `usage` and headless `/usage` now print **text** for informational groups without meters. This does not specify a
  new JSON shape. The card can explain groups with `buckets: []` but still requires Gemini windows to report usage.
  A shared-pool account's actual JSON has not been verified.
- The context percentages in `/context` and custom status lines use the auto-compaction ceiling. Raw context size,
  ACP token counts and subscription quota are distinct. The release does not describe an ACP usage schema change.
- The CLI's live catalog for Cloud accounts, Python fallback for eligible managed plugins and MCP authentication
  fixes need no extra service environment variables. The duplicate plugin name fix names headless `/plugin` commands;
  it does not establish how native `agy plugin` handles two marketplaces.

**Panel commands and limits.**

- Checked `agy plugin validate <target> --strict --json` with temporary local directories and a ZIP. A valid
  manifest without a logo returned 0 with a `note`; an invalid manifest or missing version returned 1 with
  `error` or `warning` findings. Both exit codes carry JSON on stdout (`findings[]` with `file`, `severity`,
  `message`); stderr can carry a separate error summary. The panel accepts absolute local paths, not URLs or
  marketplace catalogs, to check one plugin without installing it. The built service's `POST /plugins/validate`
  reproduced the error, warning and note-only outcomes against the real CLI.
- `agy remote-control start --help` describes `--session` as scoped to OS login instead of starting at boot,
  and `--name` as setting the instance name. OS logout is different from signing out of Antigravity. Checked the
  argument combinations in tests, without registering a real daemon.
- `agy mcp add --help` and the [MCP reference](https://antigravity.google/docs/mcp/) document repeated `--env`
  and `--header` with literal values. Neither establishes that `agy` resolves variable references at runtime.
  Do not expand secrets into command arguments or assume that a shell expression is a supported reference.
- The [CLI reference](https://antigravity.google/docs/cli/reference/) lists `agy agents` (alias `agent`) for
  discovering custom agents. This is distinct from selecting an agent. The service does not run either command;
  no output schema has been verified.

### Earlier builds

Checked on 1.5.17 (2026-11-25) unless a fact names a later version.

- `agy --print /<command> --output-format json` answers `{ conversation_id: "", status: "SUCCESS", usage, command:
  { name, data } }` for a slash command, with zero tokens, in about three seconds. Without `command`, it ran a model
  turn.
- `/usage`'s `data.groups[]` has `name`, `description` and `buckets[]` of `{ id, name, description?, window: "5h" |
  "weekly", remaining_fraction, reset_time? }`; the Gemini group's bucket ids start with `gemini-`, the Claude and GPT
  group's with `3p-`. A window not used yet resets at `1970-01-01T00:00:00Z`. On 1.5.27 (2026-12-09) a Claude and
  GPT window not used yet has no `reset_time` at all; the 0.5.0 schema required it and failed every read.
- `/help` lists `commands[]` with `name`; `/credits` answers `{ remaining_credits, upgrade_uri }`; `/model` the default
  model.
- A failure prints `AGY_ERROR: {"short_error": …, "status": …}` on stderr.
- Run with only `PATH=/usr/bin:/bin` and `HOME`, `agy` from `~/.local/bin` still answers `/usage`: it needs no other
  variable from the session.
- On 1.5.29 (2026-12-11, from `--help` and real output): `agy --version` prints only `1.5.29`; `agy login --status`
  exits 0 when signed in (`Signed in as <email> (Google OAuth).`) and 1 otherwise; `agy models` prints
  `Fetching available models...` before its `id<TAB>name` lines; `agy mcp add` takes its flags before the name and `--`
  before a command; `agy conversations clean` without a filter or id prints `Error: specify at least one filter …` with
  exit code 0; `agy mcp list` with servers is not verified yet.
- On 1.5.29 (2026-12-11, real output): `agy --help` ends with an `Available subcommands:` block of
  `  <name>  <description>` lines: `acp`, `agent`, `agents`, `changelog`, `conversations`, `help`, `install`, `login`,
  `logout`, `mcp`, `mic-serve`, `models`, `plugin`, `plugins`, `remote-control`, `update`, `usage`. `agy usage --json`
  prints the same JSON as `agy --print /usage --output-format json` (`conversation_id: ""`, `status: "SUCCESS"`, the
  table as `response`, zero-token `usage`, `command: { name: "usage", data: { description, groups } }`).
- On 1.5.29 (2026-12-11, real output): `agy remote-control status` prints on stdout `Daemon status: inactive` and
  `Instance name: agamotto-deep-aurora (find it at https://antigravity.google.com)`, or, before the daemon has a name,
  `Instance name: not assigned yet; the daemon generates one on its first start.`; on stderr
  `Check logs with: journalctl --user -u antigravity-cli-daemon.service -n 50`. The daemon is the systemd user unit
  `antigravity-cli-daemon.service`, which runs `agy remote-control serve`.
- On 1.5.29 (2026-12-11): `conversations clean [--dry-run] [--keep-recent N] [--min-size 50MB] [--older-than 30d]
  [--yes] [id...]` and `conversations compact [--delete-backups] [--dry-run] [--undo] [--yes] [id...]`. A dry run
  prints `Matched N conversation(s) to delete (20.0 MB on disk):` (`to compact` for compact), a header
  `ID  SIZE  MODIFIED  [ROLE]  TITLE` (clean has `ROLE`, such as `main`; compact does not), one row per conversation
  starting with its UUID (columns two or more spaces apart, `(untitled)` for no title), then `Dry run only; no changes
  made.`; compact adds `Originals are kept as backups in ~/.gemini/antigravity-cli/conversations_precompact until you
  delete them.` A clean that matches nothing prints `No conversations matched.`. `compact --undo` without ids prints
  `Error: --undo needs the IDs of the conversations to restore` (its exit code was not recorded); `compact
  --delete-backups --dry-run` without backups prints `No pre-compact backups found.`.
- **Not verified**: what `compact --delete-backups --dry-run` prints when backups exist, and what `compact --undo` and
  `compact --delete-backups` print when they act. The parser assumes the dry-run layout above and takes any line that
  starts with a UUID as a row even without a header (read as `ID  SIZE  MODIFIED  TITLE`); without a `Matched` line the
  count is the number of rows and the size is empty.
