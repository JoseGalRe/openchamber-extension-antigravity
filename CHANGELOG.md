# openchamber-antigravity

<!-- cspell:words cemarta -->

## 0.17.1

### Patch Changes

- On Windows, the `agy` background updater could block extension updates with `swap-failed`. The service now
  starts `agy` outside the extension folder. If an updater from an earlier version is still running, let it
  finish before retrying the update. See [#7](https://github.com/JoseGalRe/openchamber-extension-antigravity/issues/7).

## 0.17.0

### Minor Changes

- Bundles `@josegalre/opencode-plugin-antigravity-acp` 0.20.1. `agy` can discover available OpenCode skill IDs
  through the shared `skill` tool. **Character limit per catalog** applies separately to skills and Code Mode.
- Full reads of `skills/<name>/SKILL.md` appear as `antigravity.skill` in the conversation.

### Patch Changes

- Updates the OpenChamber SDK to 2.12.1, including its fix for text field help after validation errors.
- Context from OpenCode's `experimental.step` hook stays out of `agy` prompts and no longer interrupts tool calls.
- Tool sharing on Windows uses a named pipe to avoid `EACCES` when opening the bridge.
- Text and reasoning blocks close when each model step ends, even while a background command is running.
- Automatic compaction preserves pending tool results, including parallel calls and embedded images. Manual
  compaction ends a waiting turn without sending an extra prompt to `agy`.

## 0.16.0

### Minor Changes

- Enable **Allow subagents** in the extension's OpenCode plugin settings to delegate tasks to Antigravity.
  Each child session has its own `agy acp` conversation and uses your Antigravity quota. The setting is off by
  default. Thanks to [@cemarta7](https://github.com/cemarta7) for
  [#6](https://github.com/JoseGalRe/openchamber-extension-antigravity/pull/6).

### Patch Changes

- The bundled `@josegalre/opencode-plugin-antigravity-acp` 0.19.0 filters out messages OpenCode marks as
  automations, including in child sessions and after automatic compaction.
- OpenCode's system updates and instruction notices no longer interrupt an Antigravity turn waiting for a tool result.

## 0.15.0

### Minor Changes

- Bundles `@josegalre/opencode-plugin-antigravity-acp` 0.18.0. OpenChamber now shows `agy` commands, file writes
  and task updates as `shell`, `write` and `todowrite`. Expand `antigravity.read` and `antigravity.edit` to inspect
  file reads and replacements. Edit previews include a unified patch when both file versions are available and the
  change fits the preview limits.

### Patch Changes

- Tool results retain output and command exit codes when `agy` sends them before the final status update.

## 0.14.0

### Minor Changes

- Bundles `@josegalre/opencode-plugin-antigravity-acp` 0.17.0: turns ending with `agy`'s standalone `\n⚠ …\n`
  diagnostic chunk (such as transient 404s and quota / 429 messages) are now reported as failed turns instead of
  clean stops, OpenCode's `subagent` tool is no longer bridged so `agy` uses its native `invoke_subagent`, and
  starting `agy acp` on Windows no longer opens an extra console window.
- Adds the opt-in **Continue once after a terminal 404** (`autoRetry`, off by default) plugin option in OpenChamber
  to allow one visible `continue` in the same `agy` session after `agy`'s `NOT_FOUND (code 404)` warning.
- Publishes the extension on npm under both `@josegalre/openchamber-extension-antigravity` and
  `openchamber-extension-antigravity`.

### Patch Changes

- Updates `@openchamber/sdk` to 2.11.2.

## 0.13.1

### Patch Changes
- The ZIP and npm package include `CHANGELOG.md` at the root, next to `README.md`.

## 0.13.0

### Minor Changes

- In **Services**, manage Remote Control and start, stop or restart the shared server on supported versions of
  `agy`. A restart waits up to a minute for active turns to finish and never forces them to stop.
- The panel now tells you when a newer version of `agy` is available. Choose **Review update** to see the details
  in **Diagnostics**. Installation starts only after you confirm **Update agy**.
- The panel remembers which sections you expand or collapse on each device when OpenChamber supports device storage.
- **Work Status** shows the percentage of Gemini quota used, followed by sign-in status and shared server status
  when available. Reset times use OpenChamber's language and the time zone of the machine running `agy`.
- Bundles `@josegalre/opencode-plugin-antigravity-acp` 0.16.1. With `agy` 1.6.0 or later, OpenCode offers only
  the thinking levels each model supports.

## 0.12.0

### Minor Changes

- The panel, Usage card, Work Status and notifications now follow OpenChamber's language. Spanish and English
  are available. Messages from the Antigravity CLI stay in their original language.
- Configure the bundled plugin in OpenChamber, including model access, tool sharing, automatic compaction and
  the OpenCode terminal sidebar. In **OpenCode tool guidance**, choose whether to append your own instructions,
  replace the default guidance or turn it off. Start a new conversation to apply the change.
- Bundles `@josegalre/opencode-plugin-antigravity-acp` 0.16.0. Rewind a conversation in OpenCode and continue from
  the last retained answer, even after a restart. Partial forks require `agy` 1.5.28 or later.

## 0.11.2

### Patch Changes

- The ZIP and the `stable` Git branch now include both the light and dark architecture diagrams shown in the README.

## 0.11.1

### Patch Changes

- Bundles `@josegalre/opencode-plugin-antigravity-acp` 0.15.3. In new conversations, the plugin asks `agy` to
  discover relevant tools through Code Mode and favor specialized editor tools when both options fit.
- A background command in `agy` no longer holds up results from OpenCode tools for more than 15 seconds.
  Cancelled turns show the reason and keep their token usage and fork point.
- The message that triggers automatic compaction reaches `agy` even when OpenCode prepared the summary in advance.
- GitHub releases now attach the installable ZIP before publication so it is included when the release becomes immutable.

## 0.11.0

### Minor Changes

- **Tools:** use **Check plugin** to validate a local directory, `plugin.json` or ZIP with `agy` before installing
  it. The check reports errors and warnings without installing the plugin.
- **Account:** give a Remote Control instance a name and choose whether to run it only for the current OS login.
- **Diagnostics:** expand all the release notes returned by `agy`, including entries beyond the first ten.
- Bundles `@josegalre/opencode-plugin-antigravity-acp` 0.15.0. In new conversations, `agy` is encouraged to prefer
  suitable editor tools. With `agy` 1.5.29 or later, its questions can appear in OpenCode's form. For simple visual
  choices, the preview can finish before the question, giving you more than three minutes to decide.

### Patch Changes

- Quota, models and Remote Control refresh when you sign in or out, so you do not see the previous account's data.
- The Usage card explains when `agy` reports quota information but no metered windows for the account.
- The panel rejects links containing credentials or hidden control characters.

## 0.10.1

### Patch Changes

- The Work Status section takes the height its content needs, so it no longer shows an inner scrollbar on phones
  (larger touch buttons) or when the **Low quota** line appears.
- The Account tab ends with a note, at the bottom of the panel, that the extension never calls Google and never reads
  your credentials: everything runs through the official `agy` CLI.

## 0.10.0

### Minor Changes

- New **Antigravity panel** (rail icon, full page and mobile), driven only by the official `agy` CLI:
  - **Account:** sign-in state, signing in with Google without leaving OpenChamber (`agy login --no-browser`: open or
    copy the link, paste the code; the code is never logged or stored), sign-out, every quota window with its reset
    time, G1 credits, and the Remote Control daemon (start, stop, open the instance in Antigravity).
  - **Maintenance:** saved conversations; clean up by age, size or how many to keep, and compact idle conversations,
    each with a preview first and acting only on what the preview showed; restore or delete pre-compact backups.
  - **Tools:** `agy`'s MCP servers (add, enable, disable, remove), plugins (install, enable, disable, uninstall,
    import from Claude or Gemini) and available models.
  - **Diagnostics:** `agy` version and path, update `agy`, its release notes, and a warning when a copy of the plugin
    installed in OpenCode's global config shadows the bundled one.
  - Every action that deletes something or changes the session asks first, inline. On a wide panel the sections sit in
    two columns.
- New **Work Status** section: sign-in state, refresh, a shortcut to the panel, the Gemini 5-hour and weekly meters
  with the exact reset date and time on hover, and a **Low quota** line once a window passes 90%. It refreshes every
  minute while visible.
- The quota is read with `agy usage --json` when `agy` offers it (1.5.29 does), without going through print mode;
  older `agy` builds keep the previous `/help` + `/usage` read.
- Remote Control works from OpenChamber: the service hands `agy` the systemd user runtime folder it needs to reach its
  daemon.

## 0.9.0

### Minor Changes

- A window nothing has used yet reads **0%** on the Usage card and in Work Status, like any other, instead of
  **Unused**; it still shows no reset time until `agy` starts it.
- Updated the bundled `@josegalre/opencode-plugin-antigravity-acp` plugin to `0.13.1`: forking an `antigravity`
  session at an earlier message keeps `agy`'s conversation up to that point (`agy` 1.5.28 or later), a quota window
  `agy` cannot measure shows as unavailable in OpenCode's terminal UI, and a session `agy` no longer has open
  (`Session not found`) is resumed instead of failing every later turn.

## 0.8.0

### Minor Changes

- The Usage card names every window — **Gemini (5h)**, **Gemini (weekly)**, **Others (5h)** and **Others (weekly)** —
  with no window label repeated beside it, and a window nothing has used yet reads **Unused** instead of 0%.
- Updated the bundled `@josegalre/opencode-plugin-antigravity-acp` plugin to `0.12.0`: OpenCode's terminal UI gains
  an Antigravity quota view (`/agy-usage`, the command palette and the session sidebar). The extension now bundles
  the plugin's TUI part too, so the view works from the extension's copy as well.

## 0.7.1

### Patch Changes

- The Usage card lists the Claude and GPT models' 5-hour and weekly windows as **Others** under **Model quotas**.
- Updated the bundled `@josegalre/opencode-plugin-antigravity-acp` plugin to `0.11.1`: audio and video attached by
  path in OpenCode (`@clip.mp4`) also reach Antigravity.

## 0.7.0

### Minor Changes

- Updated the bundled `@josegalre/opencode-plugin-antigravity-acp` plugin to `0.11.0`: audio and video attached in
  OpenCode now reach Antigravity, read back from the message OpenCode stored. In OpenChamber they still do not:
  OpenChamber sends audio and video as a note naming the saved file, which `agy` cannot open as media. The 0.6.0
  notes said audio and video went in the prompt; they did not reach `agy` in that version.

## 0.6.0

### Minor Changes

- The Usage card also shows the Claude and GPT models' quota when `agy` reports it: their 5-hour and weekly windows
  appear under **Model quotas**, below the Gemini windows. Those models run only with the plugin's `"models": "all"`.
- Updated the bundled `@josegalre/opencode-plugin-antigravity-acp` plugin to `0.10.0`:
  - PDFs, audio and video up to 20 MB go in the prompt itself with `agy` 1.5.27 or later, and Antigravity models accept
    audio and video attachments.
  - Forking a whole `antigravity` session in OpenCode continues `agy`'s conversation in the fork.
  - The `antigravity` RPC's `usage` method answers the quota `agy usage` reports.
  - With `agy` 1.5.26 or later the model sees OpenCode's tools by name and description again.

### Patch Changes

- The Usage card works again with `agy` 1.5.27: a Claude and GPT window not used yet comes without a reset time, and
  every read failed with "agy answered /usage in a shape this extension does not know."

## 0.5.0

### Minor Changes

- Updated the bundled `@josegalre/opencode-plugin-antigravity-acp` plugin to `0.9.0`:
  - Conversations you are not using no longer keep their `opencode` MCP server running: a conversation with no turn
    for 10 minutes is closed on its own while `agy` keeps running, and its next turn resumes it where it left off.
  - Deleting a session in OpenCode closes its Antigravity conversation at once, ends a turn still waiting on a tool,
    and forgets the saved conversation.

## 0.4.0

### Minor Changes

- Updated the bundled `@josegalre/opencode-plugin-antigravity-acp` plugin to `0.8.0`:
  - OpenCode's tools (skills, questions, subagents, Code Mode's `execute`, tools of other plugins and MCP servers) now
    reach Antigravity inside `agy`'s own loop, through an MCP server named `opencode`. OpenCode runs each call under
    your permission rules and shows it in its UI. The server is started with `node`, so Node.js must be on the `PATH`
    OpenCode runs with.
  - New plugin options `toolsPrompt`, `catalogLimit`, `excludeTools` and `models`; the extension's copy runs with the
    defaults (Gemini models only), so set them through the npm package in your global config.
  - Supports OpenCode 2.4.5.
- Built against `@openchamber/sdk` 2.9.0; it still runs on OpenChamber 2.7.0 or later.

### Patch Changes

- The README explains which copy of the plugin runs when it is also installed in your global OpenCode config.
- Development: Vite+ 1.9.0, cspell 10.7.0, `@vitest/coverage-v8` 5.1.2 and Node 26.14.0 in CI.

## 0.3.0

### Minor Changes

- Added `contributes.providerLogos` so OpenChamber shows the Antigravity icon in the model picker and chat composer
  footer.
- Updated the bundled `@josegalre/opencode-plugin-antigravity-acp` plugin to `0.7.0`, syncing session titles from the
  short titles `agy acp` generates automatically without sending extra prompts or overwriting manual renames.

## 0.2.0

### Minor Changes

- Updated the bundled `@josegalre/opencode-plugin-antigravity-acp` plugin to `0.6.2`:
  - Conversations survive OpenCode and `agy` restarts (`session/resume`).
  - `agy acp` closes automatically after 10 minutes of inactivity and restarts transparently on the next turn.
  - Multi-step turns cap reported usage to the actual context window occupancy while preserving the prompt cache hit
    ratio.

### Patch Changes

- Expanded the test suite to 100% coverage across every source file, enforced in `pnpm ready`, and added a coverage
  badge to the README.

## 0.1.1

### Patch Changes

- Published to npm from GitHub Actions with npm provenance. The README shows the latest release, the npm version, the
  test status and the license.

## 0.1.0

### Minor Changes

- First version: carries `@josegalre/opencode-plugin-antigravity-acp` 0.5.0 into the OpenCode OpenChamber starts, and
  shows the Gemini models' 5-hour and weekly quota on the Usage page, read from `agy`'s own `/usage`.
