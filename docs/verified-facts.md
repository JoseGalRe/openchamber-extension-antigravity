# Verified facts about OpenChamber and `agy`

What was checked in the OpenChamber source or by running the real binaries, with the version and date of each check.
Recheck a fact before relying on it after an upgrade, and add what you verify here.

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

## `agy`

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
