# openchamber-extension-antigravity

[![release](https://img.shields.io/github/v/release/JoseGalRe/openchamber-extension-antigravity?label=release)](https://github.com/JoseGalRe/openchamber-extension-antigravity/releases/latest)
[![npm](https://img.shields.io/npm/v/@josegalre/openchamber-extension-antigravity?label=npm)](https://www.npmjs.com/package/@josegalre/openchamber-extension-antigravity)
[![Monthly npm downloads](https://img.shields.io/npm/dm/@josegalre/openchamber-extension-antigravity?label=npm%20downloads)](https://www.npmjs.com/package/@josegalre/openchamber-extension-antigravity)
[![GitHub release downloads](https://img.shields.io/github/downloads/JoseGalRe/openchamber-extension-antigravity/total?label=release%20downloads)](https://github.com/JoseGalRe/openchamber-extension-antigravity/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/JoseGalRe/openchamber-extension-antigravity/ci.yml?branch=main&label=CI)](https://github.com/JoseGalRe/openchamber-extension-antigravity/actions/workflows/ci.yml)
[![license](https://img.shields.io/github/license/JoseGalRe/openchamber-extension-antigravity)](LICENSE)

[![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=JoseGalRe_openchamber-extension-antigravity&metric=alert_status)](https://sonarcloud.io/project/overview?id=JoseGalRe_openchamber-extension-antigravity)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=JoseGalRe_openchamber-extension-antigravity&metric=coverage)](https://sonarcloud.io/component_measures?id=JoseGalRe_openchamber-extension-antigravity&metric=coverage)
[![Maintainability](https://sonarcloud.io/api/project_badges/measure?project=JoseGalRe_openchamber-extension-antigravity&metric=sqale_rating)](https://sonarcloud.io/component_measures?id=JoseGalRe_openchamber-extension-antigravity&metric=sqale_rating)
[![Reliability](https://sonarcloud.io/api/project_badges/measure?project=JoseGalRe_openchamber-extension-antigravity&metric=reliability_rating)](https://sonarcloud.io/component_measures?id=JoseGalRe_openchamber-extension-antigravity&metric=reliability_rating)
[![Security](https://sonarcloud.io/api/project_badges/measure?project=JoseGalRe_openchamber-extension-antigravity&metric=security_rating)](https://sonarcloud.io/component_measures?id=JoseGalRe_openchamber-extension-antigravity&metric=security_rating)

Run the official Google Antigravity agent in OpenChamber, manage `agy` from the Antigravity panel, and see your
quota in Usage and Work Status. The bundled
[`@josegalre/opencode-plugin-antigravity-acp`](https://www.npmjs.com/package/@josegalre/opencode-plugin-antigravity-acp)
connects OpenCode to `agy acp`. Antigravity runs the agent; OpenCode shows the conversation and provides tools.

> This is an independent community project. It is not affiliated with, endorsed by or sponsored by Google.
> Antigravity and Gemini are trademarks of Google LLC.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/architecture-light.svg" />
    <img src="docs/assets/architecture-dark.svg" width="100%" alt="openchamber-extension-antigravity architecture: OpenChamber runs the Antigravity panel, Usage card, local service, and bundled opencode-plugin-antigravity-acp against the local agy CLI; only agy connects over HTTPS to Google Antigravity" />
  </picture>
</p>

## Install

1. Install the [Antigravity CLI](https://antigravity.google/docs/install/?tab=cli) (`agy`) on the machine running
   OpenChamber. We recommend 1.6.6 or later. See the
   [Antigravity CLI changelog](https://raw.githubusercontent.com/google-antigravity/antigravity-cli/refs/heads/main/CHANGELOG.md).
2. In OpenChamber 2.10.2 or later, open **Settings → Extensions** and add this Git URL for update notifications:

   ```text
   https://github.com/JoseGalRe/openchamber-extension-antigravity.git#stable
   ```

   `stable` contains the unpacked release ZIP. Choose **Check for updates** and **Update** to install a newer
   version. The `main` branch contains the source and needs a build. For changes to the host app, see the
   [OpenChamber changelog](https://raw.githubusercontent.com/openchamber/openchamber/refs/heads/main/CHANGELOG.md).

3. Allow the local service and **Add a plugin to OpenCode**.
4. Open **Antigravity → Account** and choose **Sign in with Google**, or run `agy login` in a terminal on that machine.
   If `agy` is already signed in, it reuses that session.

For a manual install, use the [release ZIP](https://github.com/JoseGalRe/openchamber-extension-antigravity/releases/latest),
its URL, a local build (`pnpm run zip`) or an unpacked npm package. The primary package is
[`@josegalre/openchamber-extension-antigravity`](https://www.npmjs.com/package/@josegalre/openchamber-extension-antigravity).
[`openchamber-extension-antigravity`](https://www.npmjs.com/package/openchamber-extension-antigravity) ships the same
build under a shorter name. Install only one: both use the `antigravity` extension ID. ZIP and folder installs need
manual updates.

OpenChamber then lists the plugin in the OpenCode config it manages, and the `antigravity/…` Gemini models show in the
model picker. For an OpenCode that OpenChamber did not start, use OpenChamber's **Add to global config**, or install
the plugin from npm.

The plugin passes OpenCode's tools to `agy` through a small MCP server that `agy` starts with `node`, so Node.js must
be on the `PATH` OpenCode runs with; without it `agy` still answers, with no OpenCode tools.

If `@josegalre/opencode-plugin-antigravity-acp` is also in your global `opencode.json` or in
`~/.config/opencode/plugins/`, OpenCode runs that copy and skips the extension's as a duplicate plugin id: keep one of
the two. OpenChamber's plugin settings expose `models`, `tools`, `toolsPromptMode`, `toolsPromptText`, `autoCompact`,
`allowSubagents`, `autoRetry`, `idleTimeout`, `catalogLimit`, `sidebar` and `command`. The defaults keep Gemini only, leave `autoRetry`
off, and find `agy` on OpenCode's `PATH`. For arrays (`args`, `excludeTools`), configure the npm package in OpenCode
instead.
`command` changes the provider executable only. The panel and quota reader use the CLI on the extension service host.

To try [Context Mode and other editor tools](docs/terms.md#how-can-i-prefer-editor-tools), ask in an interactive
Antigravity conversation: “Use Context Mode to index `docs/verified-facts.md` once, then search that source for
the service timeout and the quota read. Quote only the relevant lines.” Check the tool calls in OpenChamber.

### Delegating tasks

Turn on **Allow subagents** in the extension's OpenCode plugin settings to let an OpenCode agent delegate a task
to an `antigravity/…` model. Each child session uses a separate `agy acp` conversation and spends your Antigravity
quota. The setting defaults to off. Background generation stays disabled.

### Custom instructions

> [!WARNING]
> You alone are responsible for your custom instructions and their consequences, including data loss, quota use,
> violations of applicable terms and account restrictions. The plugin does not review their intent. Never include secrets.

With tool sharing enabled, enter **Custom instructions** first, then choose **OpenCode tool guidance**:

- **Default** uses the plugin's guidance and ignores the text field.
- **Append** adds your text after the plugin's guidance. **Override** replaces only that guidance, not `agy`'s system
  instructions. Both require nonblank text and keep the Code Mode and skill catalogs.
- **Off** omits the guidance and both catalogs. Tool sharing stays enabled.

**Character limit per catalog** (`catalogLimit`, default 4,096) applies separately to the Code Mode catalog
in `execute` and the list of available OpenCode skill IDs in `skill`. The list excludes manual-only skills.

Start a new conversation to apply the change. Custom instructions require plugin 0.16.0 or later.
Check **Diagnostics** for the bundled plugin version.

## The panel

The panel, Usage card and Work Status use OpenChamber's exact language tag, then its base language, then English.
CLI output stays as reported. The panel requests native notifications for failed sign-ins and the results of
maintenance and updates. They contain only the kind of action and its outcome. The inline result remains available
if notifications are off.

- **Account:** sign in or out and check quota and credits on the CLI host.
- **Maintenance:** preview cleanup or compaction and manage pre-compact backups.
- **Tools:** manage MCP servers and `agy` plugins, and inspect the models `agy` lists for your account. **Check plugin**
  runs strict validation on an absolute directory, `plugin.json` or ZIP path on the CLI host. Warnings fail the
  check. This checks loader compatibility, not the safety of a plugin's code, and does not install it.
- **Services:** check **CLI host** before starting, stopping or restarting the shared server. Restart waits up to
  one minute for active turns. Expand **Remote Control** to see its daemon account (which can differ from the CLI
  login), name the instance and optionally limit it to this OS login.
- **Diagnostics:** check whether the CLI supports the shared server, review its path, version and release notes,
  and see whether a global plugin takes precedence over the bundled one.

While the panel is open, a notice below the tabs announces a newer `agy` release. **Review update** opens
Diagnostics. Only confirming **Update agy** runs `agy update`. A published version may precede the binary for your
platform. If the check fails, Diagnostics reports that the latest release could not be verified.

The panel remembers which sections you expand or collapse on this device, across tabs, projects and language
changes. Hosts without device storage keep these choices until the panel closes. HTTPS links open through
OpenChamber. Work Status formats reset times in the host language and the service machine's time zone.

### What happens when you sign in

The panel replaces the terminal in `agy login --no-browser`. Open or copy the URL printed by `agy`, sign in with
Google in your browser, then paste the one-time code into **Authorization code** and choose **Complete sign-in**.
This also works when your browser and the machine running `agy` are different.

The code passes through OpenChamber to the extension's local service, which writes it to the waiting `agy` process's
standard input. The extension does not log or persist the code. Only `agy` exchanges it for tokens, saves credentials
and refreshes them. **Sign out** runs `agy logout` on that machine, affecting other clients of the same CLI account.

## The Usage card

**Settings → Usage** shows an **Antigravity** card with the Gemini models' **5h** and **weekly** windows, as
**Gemini (5h)** and **Gemini (weekly)**: how much of each is used, and when it resets. When `agy` also reports the
Claude and GPT models' quota, its **5h** and **weekly** windows join the same card as **Others (5h)** and
**Others (weekly)**. A measured full window reads **0% used**. A missing share appears as **Unavailable** in the
panel and is omitted from the card. A reported zero remaining means **100% used**. Tick **Show in Work Status**
and it joins the header's rate limits, Work Status, the
phone and the desktop tray.

The separate **Antigravity** section in Work Status shows Gemini quota **used**, then sign-in and shared server
status when supported. OpenChamber 2.10.2 does not pass the Usage card's display preference to custom sections.
The folded summary contains no account identity. Use **Refresh** to request a new reading.

The service prefers `agy usage --json` when `agy --help` lists it. Otherwise it checks `/help` before running
`agy --print /usage --output-format json`. The panel and card share a reading for up to one minute, including
failures. The card uses the language saved in OpenChamber on each read, even when the reading is cached.
A sign-in ending or a sign-out through the panel clears the service's saved reading. If `agy` returns
only informational groups with empty buckets, the card reports that there are no metered windows. It cannot
calculate a percentage from a shared pool without a meter.

## Terms and privacy

Google's [Antigravity terms](https://antigravity.google/terms/) (§6) permit third-party interfaces over ACP and
supported CLI and MCP integrations. The extension is designed for your own account and interactive requests.
The agent decides when to call tools. Returning a tool result resumes its turn. Do not use the subscription as a
raw model API, share it across users or route automated OpenCode jobs through this plugin.

The bundled plugin offers **Gemini only** by default. Seeing Claude or GPT in Tools or a quota window does not
enable those models. See [how the terms apply, including model selection and sign-in](https://github.com/JoseGalRe/openchamber-extension-antigravity/blob/main/docs/terms.md).
Google has not certified this extension.

- **Account and quota.** The service never reads `agy`'s or Antigravity's credential files, never calls a Google endpoint and
  never changes where `agy` connects. `/usage` spends no tokens and starts no conversation.
- **Release checks.** When the panel opens and every five minutes while open, the local service compares `agy --version`
  with the first release in the [public CLI changelog](https://raw.githubusercontent.com/google-antigravity/antigravity-cli/main/CHANGELOG.md).
  GitHub sees the host's network request, including its IP address. The request sends no credentials, installed
  version, account or workspace data. The service caches the published version for one hour and failures for five
  minutes. Work Status and Usage never trigger this check.
- **No accidental prompts.** `agy` sends a slash command it does not know to the model as a prompt. So the service runs
  `/usage` only on an `agy` whose `/help` lists it, and stops asking an `agy` that answered either command as a model
  turn.
- **The plugin as published.** The ZIP carries the npm package's `dist/index.js` and `dist/tui.js` byte for byte. What the plugin does,
  and its own boundaries, are in [its README](https://github.com/JoseGalRe/opencode-plugin-antigravity-acp).

## Development

See [AGENTS.md](AGENTS.md). `pnpm ready` checks, builds, zips and tests.

To add a language, copy `src/openchamber/i18n/locales/en.json` to a sibling file named for its language tag
(for example, `fr.json` or `fr-CA.json`). Translate the values, keeping the keys and `{{name}}` placeholders.
The next build includes the catalog automatically.

## License

[MIT](LICENSE), like the plugin it carries.
