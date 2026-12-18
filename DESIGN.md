---
name: Antigravity for OpenChamber
description: Host-native Antigravity operations console inside OpenChamber, backed strictly by the official agy CLI.
colors:
  primary: "#5b8def"
  fg: "#e6e7ea"
  muted: "#8e939e"
  border: "rgba(128, 128, 128, 0.24)"
  success: "#3fb950"
  warning: "#d29922"
  error: "#e05252"
typography:
  title:
    fontFamily: "var(--oc-font, system-ui, -apple-system, sans-serif)"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  body:
    fontFamily: "var(--oc-font, system-ui, -apple-system, sans-serif)"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
  mono:
    fontFamily: "var(--oc-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  xs: "3px"
  sm: "6px"
  md: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "20px"
components:
  card:
    rounded: "{rounded.md}"
    padding: "10px 12px"
  confirm-row:
    rounded: "{rounded.sm}"
    padding: "8px 10px"
  icon-button:
    rounded: "{rounded.sm}"
    width: "28px"
    height: "28px"
---

# Design System: Antigravity for OpenChamber

## Overview

**Creative North Star: "The Host-Native CLI Console"**

Antigravity for OpenChamber inherits the OpenChamber host theme and the Kiro / Azure DevOps extension vocabulary. It operates inside sandboxed iframes across a narrow 280 px rail, full desktop page, mobile drawer, and Work Status strip. Rather than inventing a standalone chrome, it blends into the user's chosen light or dark OpenChamber theme through `--oc-*` custom properties and `@openchamber/sdk/ui` controls.

**Key Characteristics:**
- Operate-mode restraint: calm, scannable layout with zero decorative telemetry or marketing chrome.
- Inline confirmation (`ConfirmRow`) before every destructive or session-changing action—never modal dialogs.
- Tabular numerals (`.num`) for every percentage, credit balance, count, and disk size.
- Button hierarchy: `default` for a card's main action; `outline` for every other action, row actions included (the
  SDK's `secondary` fills with `surface-muted`, the same tone as a Card, so it disappears inside one); `destructive`
  (solid red, white text; `base.css` overrides the kit's faint tint) for any action that deletes or removes;
  `ghost` only for Cancel.
- Full responsiveness from 280 px rail to 960 px full page, with touch-sized controls under `@media (pointer: coarse)`.

## Colors

All colors defer to OpenChamber host theme tokens (`--oc-fg`, `--oc-muted`, `--oc-border`, `--oc-primary`, `--oc-success`, `--oc-warning`, `--oc-error`, `--oc-focus`) written by `applyHostReady`, with dark-neutral fallbacks only for standalone preview.

### Primary
- **Host Primary** (`--oc-primary` / `#5b8def`): primary actions (`Sign in with Google`, `Save server`, `Install`), active focus rings, text selection tint, and default quota meters below 70%.

### Semantic
- **Success** (`--oc-success` / `#3fb950`): signed-in status dot/badge, active Remote Control daemon, and positive command outcomes.
- **Warning** (`--oc-warning` / `#d29922`): signed-out or missing-CLI notices, quota meters at 70–89%, duplicate OpenCode plugin banners, and inline `ConfirmRow` borders/tints.
- **Error** (`--oc-error` / `#e05252`): quota meters at ≥90%, failed CLI runs, and service unavailability banners.

### Neutral
- **Foreground** (`--oc-fg` / `#e6e7ea`): primary labels, titles, and field values.
- **Muted** (`--oc-muted` / `#8e939e`): secondary metadata, timestamps, reset labels, and empty states.
- **Border** (`--oc-border` / `rgba(128, 128, 128, 0.24)`): 1 px hairline card and header dividers.

## Typography

- **UI Font:** `var(--oc-font, system-ui, -apple-system, sans-serif)`
- **Monospace Font:** `var(--oc-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)` — used strictly for CLI paths, model IDs, OAuth URLs, timestamps, versions, and log commands.
- **Hierarchy:** Panel title (`14px` / `600` / `-0.01em`), section toggle (`13px` / `600`), body (`13px` / `400`), metadata/rows (`12px`), Work Status compact meters (`11px`).
- **Conversation rows and preview lists** (Maintenance): title `12px` (`.conversation-title`), size, date and status
  `11px` (`.conversation-meta`), both at line height `1.45`; their buttons keep the kit's size, coarse pointer included.

## Layout

- **Header:** OpenChamber owns the title, icon and window controls. Start the frame with SDK tabs and Refresh on the right, followed by a divider. A new CLI release adds a notice below the divider linking to Diagnostics, where the update controls replace the notice.
- **Disclosure:** Remember open and closed sections per device.
- **Rail (280 px+):** Single-column `minmax(0, 1fr)` stack with `12px` body padding and collapsible `Section` blocks. Wrap tabs into two or three rows as space narrows. Folded Tools sections show counts; Services opens with the shared server and keeps Remote Control folded.
- **Full Page (`html[data-surface="page"]`):** `20px 28px` padding, `max-width: 960px` centered container.
- **Two columns when wide:** `.panel-shell` is the query container (`container: panel / inline-size`), so the Panel's
  own width decides, not the window's. Each tab's `.tab-grid` stacks its sections below `720px` and pairs them from
  `720px` up (`repeat(2, minmax(0, 1fr))`, `14px 16px` gap, aligned to the start, no section top margin). A
  `Section wide` (`.section-wide`) spans both columns: long lists and content that needs the width (Saved
  Conversations, Pre-compact Backups, Available Models, Remote Control). Anything else a tab shows directly (an error
  banner, a skeleton, an outcome) spans both too. Pairs: Account `Session | Quota & Credits`; Maintenance
  `Clean Up | Compact`; Tools `MCP Servers | Plugins`; Diagnostics `CLI updates | CLI capabilities`, then
  `Environment & Versions | Latest agy Release Notes`. Services sections span both columns.
  Without container query support a tab keeps one column.
- **Touch (`@media (pointer: coarse)`):** `.icon-button` and `.section-toggle` expand to `36px`, card padding increases to `12px`.
- **Motion:** 150–220 ms state transitions only; disabled under `prefers-reduced-motion: reduce`.

## Elevation & Depth

Flat tonal layering with 1 px `--oc-border` hairlines and subtle `color-mix(in srgb, var(--oc-fg) 2–4%, transparent)` surface fills. No drop shadows or glassmorphism.

## Shapes

- Meters: `3px` radius (`6px` track height).
- Interactive buttons, confirm rows, and URL boxes: `6px` radius.
- Cards and empty states: `8px` radius.
- Status dots: `50%` circle (`7px`).

## Components

- **SDK Kit (`src/frames/components/`):** `Button`, `Badge`, `Banner`, `Tabs`, `TextField`, `SearchField`, `Select`, `Toggle` mounted via `@openchamber/sdk/ui`.
- **Layout Primitives:** `Section` (collapsible with `aria-expanded`; `wide` spans both columns), `Card`, `Meter` (`role="progressbar"`), `ConfirmRow` (`role="alert"`), `FieldRow`, `IconButton` (`aria-busy` spinner), `SkeletonLines`.
- **Icons:** Drawn inline SVGs (`AntigravityMark` from `assets/icon.svg`, `RefreshIcon`, `ChevronIcon`).

## Do's and Don'ts

- **Do** guard every destructive or session-changing action with inline `ConfirmRow`.
- **Do** use `.num` (`tabular-nums`) for all percentages, sizes, and counts.
- **Don't** add kickers/eyebrows above headings or one-sided accent bars on rounded boxes.
- **Don't** use modals, emoji icons, or hardcoded light/dark backgrounds on `html`/`body`.
