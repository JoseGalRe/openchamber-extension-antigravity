# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Developers using Google Antigravity (`agy` CLI) through OpenChamber and OpenCode (`@josegalre/opencode-plugin-antigravity-acp`). They use the extension inside OpenChamber on desktop (narrow sidebar rail, wide rail, full page, and Work Status section) and mobile (workspace drawer and full page) to monitor quota/credits, sign in or out, maintain local `agy` state, and manage `agy` tools without leaving OpenChamber for a terminal.

## Product Purpose

Provide a complete, trustworthy local management UI for Google Antigravity inside OpenChamber while carrying the published `@josegalre/opencode-plugin-antigravity-acp` plugin into OpenCode. Success means the developer can sign in/out (including headless/remote `--no-browser` OAuth), inspect full quota windows and G1 credits, compact or clean saved `agy` conversations, toggle Remote Control, manage `agy` MCP servers and plugins, inspect available models, and verify CLI/plugin health and updates—all without ever leaving OpenChamber.

## Positioning

`agy` is the only source for account, quota, installed capabilities and service state. The service reads the public CLI changelog on GitHub solely to detect newly published versions. See [Terms and privacy](README.md#terms-and-privacy).

The panel replaces the terminal steps of `agy login --no-browser`, particularly on mobile or remote hosts. The user
opens the CLI's URL and returns the one-time code to the waiting process. Only `agy` handles the token exchange.
OpenCode exposes the agent through its provider interface, but `agy` owns the conversation and tool decisions.
See [access, privacy and branding](docs/terms.md) for the rationale and limits of this design.

## Operating Context

- Runs as an OpenChamber extension ZIP (`contributes.opencodePlugin`, `contributes.panel`, `contributes.statusSection`, `contributes.service`, `contributes.quota`, `contributes.providerLogos`).
- Frames run inside OpenChamber sandboxed iframes (classic IIFE bundles built with Solid 2 and `@openchamber/sdk/ui`) and talk only to the extension's loopback Node service (`127.0.0.1:$OPENCHAMBER_SERVICE_PORT` with Bearer token).
- The local service inherits only `PATH`, `HOME`, temp, and locale from the host, resolves `agy` from `PATH` or `~/.local/bin`, and executes `agy` subcommands (preferring native subcommands over `--print` slash commands, and guarding `--print` slash commands behind `/help`).
- Ships alongside sibling OpenChamber extensions (`openchamber-extension-kiro`, `openchamber-extension-chester`, `openchamber-extension-azure-devops`) and shares their operational patterns and host theme integration.

## Capabilities and Constraints

- **v1 Panel scope (all included):**
  - **Account:** sign-in status (`agy login --status`), interactive `--no-browser` sign-in flow (show URL to open/copy, paste authorization code into `agy` stdin without logging or storing it), sign-out (`agy logout`), detailed quota windows (`agy usage --json`) and G1 credits (`/credits` with `remaining_credits` and `upgrade_uri`).
  - **Maintenance:** saved conversations (`agy conversations list --sort size|age`), clean and compact with a dry-run preview, and pre-compact backups (restore, delete).
  - **Tools:** `agy` MCP servers (`agy mcp list|enable|disable|remove|add`), `agy` plugins (`agy plugin list --json|enable|disable|install|uninstall|import`), strict local plugin checks (`agy plugin validate --strict --json`), and available models (`agy models`).
  - **Services:** shared server status with confirmed start, stop and restart when idle; Remote Control with daemon account, instance name, OS session scope and confirmed stop. Keep service management inside OpenChamber.
  - **Diagnostics:** automatic update status, confirmed `agy update`, CLI capabilities, executable path, `agy changelog` and OpenCode plugin status (bundled version and duplicate-install detection). Announce newer releases across tabs.
  - **Work Status:** put Gemini quota first. Show the percentage used while the host does not expose its display preference. Include sign-in and supported shared server state without account identifiers.
- **Surfaces:** Panel (narrow rail from 280 px, wide rail, full page, mobile drawer/page) + Work Status section in OpenChamber + existing Usage card (`POST /quota`).
- **Hard boundaries:**
  - Never read `agy`/Antigravity credentials from disk or call Google endpoints directly.
  - Never run `agy --print` with a slash command not listed by `/help`; prefer native subcommands wherever available.
  - Never store or log authorization codes, tokens, prompts, or answers.
  - After a sign-in ends or the panel signs out, discard cached account, quota, model and Remote Control readings.
    Results still in flight belong to the old session. Keep CLI capability checks scoped to the executable build.
  - Every destructive or session-changing action (`logout`, `conversations clean`, `mcp remove`, `plugin uninstall`, etc.) requires inline confirmation (`ConfirmRow`), never modal dialogs.
  - Follow the host language for panel and Work Status labels (English and Spanish). Keep CLI output verbatim.
  - Show the service machine in Account and Services and Remote Control identity in Services. Keep them out of compact summaries and notifications.
  - Node built-ins only (`node:*`) in the service; 100% test coverage threshold via `pnpm ready` (`vp check --no-fmt && pnpm run eslint:check && pnpm run cspell:check && pnpm run zip && vp test --coverage`).

## Brand Commitments

- Name: **Antigravity** (`@josegalre/openchamber-extension-antigravity`).
- Icon asset: `assets/icon.svg` (Antigravity mark, `currentColor`, copied to `dist/icon.svg`).
- Visual language: inherits the OpenChamber host theme tokens and the Kiro / Azure DevOps extension pattern (Solid 2 + `@openchamber/sdk/ui`, collapsible `Section` and `Card` blocks, inline `ConfirmRow`, responsive from 280 px rail to full page and mobile touch targets).

## Evidence on Hand

- Existing working service and Usage card: `src/agy/cli/`, `src/agy/usage/`, `src/openchamber/service/`, `src/openchamber/usage-card/`.
- [CLI checks and release-specific behavior](docs/verified-facts.md), including potential additions beyond the current panel.
- Verified `agy` CLI subcommands and flags (`login --status`, `login --no-browser`, `logout`, `usage --json`, `models`, `mcp`, `plugin`, `conversations`, `remote-control`, `update`, `changelog`, `/help`, `/credits`).
- Reference extension implementation in `../openchamber-extension-kiro` (Solid 2 panel, Work Status section, `@openchamber/sdk/ui` kit, layout primitives, scheduler, and confirmation flows).
- Icon asset at `assets/icon.svg`.

## Product Principles

1. **CLI-faithful transparency:** Map local state and actions to official `agy` commands. Explain the public release check in the panel and keep credentials with `agy`.
2. **Safe by default:** Read-only inspection is immediate and cheap; any state-mutating or destructive command is user-initiated and guarded by inline confirmation.
3. **Host-native ergonomics:** The panel and Work Status section feel native to OpenChamber across narrow rails, full pages, light/dark themes, and mobile touchscreens.
4. **Resilient to CLI drift:** Gracefully handle missing `agy`, signed-out states, unsupported subcommands, and slow or failing runs without breaking the rest of the panel.

## Accessibility & Inclusion

- Responsive from 280 px rail width to full desktop page and mobile drawers.
- Touch targets meet OpenChamber SDK kit sizes under `@media (pointer: coarse)` (44 px rows, 36 px small buttons/tabs).
- Light and dark themes follow OpenChamber host tokens; animations respect `prefers-reduced-motion`.
- Keyboard-accessible controls with clear focus states, `aria-expanded`, `aria-pressed`, and `aria-busy` attributes.
