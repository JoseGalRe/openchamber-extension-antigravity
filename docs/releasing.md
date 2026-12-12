# Releasing and CI

## CI

- CI runs per tag, never per commit, as in the plugin: pushes to `main` run nothing. A `v*` tag runs
  `.github/workflows/publish.yml` on both hosts: on GitHub its `publish` and `release` jobs, on the Gitea mirror its
  `ready` job only (`pnpm ready` on the self-hosted runner labelled `linux`). `.github/workflows/ci.yml` runs the same
  gate for pull requests and manual runs. Gitea reads `.github/workflows` because the repository has no
  `.gitea/workflows`. Do not add one.

## Releases

1. Bump `version` in `package.json` and write its `## <version>` section in `CHANGELOG.md` (`### Minor Changes` or
   `### Patch Changes`, one bullet per change, written for the user). Commit.
2. Run `GITEA_TOKEN=… pnpm release` (`scripts/release.ts`). It refuses uncommitted tracked changes, a missing
   CHANGELOG section, or a tag `v<version>` that points elsewhere. It pushes the branch and the tag (created on HEAD
   when missing), builds the ZIP again (`pnpm run zip`), and creates or updates the release on Gitea
   (`http://127.0.0.1:7531`; `GITEA_URL` overrides) with that section as its notes and the ZIP attached.
   `pnpm release --dry-run` only checks and prints.
3. Push `main` and the tag to GitHub: `git push github main v<version>`. `.github/workflows/publish.yml` checks that
   the tag is package.json's version, runs `pnpm ready`, and runs `npm publish` with npm trusted publishing (OIDC,
   `id-token: write`, provenance), skipping a version npm already has. A second job, the only one with
   `contents: write`, creates or updates the GitHub release with the same notes (`scripts/release-notes.ts`) and the
   ZIP of that build. Actions are pinned to commit SHAs with the version in a comment; update both together.

**npm.** The package is `@josegalre/openchamber-extension-antigravity`: `dist/service/`, `dist/plugin/`,
`dist/icon.svg`, the README, the LICENSE and package.json with the manifest, the same files as the ZIP. OpenChamber
installs from a folder, a ZIP or Git, not from npm, so an npm copy installs as a folder. The first version is published
by hand; then the package's trusted publisher on npmjs.com names this repository and `publish.yml` and allows
`npm publish`. `repository.url` must stay the GitHub repository: npm checks it against the provenance. The ZIP leaves
the npm scope out of its name (`assetName`).
