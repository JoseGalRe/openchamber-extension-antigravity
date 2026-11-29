# openchamber-antigravity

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
