# Releasing and CI

## CI

GitHub pushes to `main`, pull requests and manual runs use `.github/workflows/ci.yml` to run `pnpm ready`.
A `v<version>` tag runs `.github/workflows/publish.yml`. Only the tag workflow publishes releases.

Node runs the workflow scripts directly, without an install. `scripts/ci/check-publish/check-publish.ts` checks
the tag and looks up the exact version of both npm packages anonymously. Only an HTTP 404 allows a new publish
for that name. A matching name and version skips that package. An unexpected response stops the job before either
publish. The ZIP still comes from `pnpm ready` on reruns.

### SonarQube Cloud

`pnpm ready` runs the tests once and writes `coverage/lcov.info` alongside the local coverage reports.
The GitHub CI workflow checks that the report exists and sends it to SonarQube Cloud with the source analysis.
Fork pull requests, Dependabot runs and other Git hosts run checks without the scanner. Keep coverage exclusions
in `sonar-project.properties` aligned with `vite.config.ts`. The scanner does not block releases on the Quality Gate.

Before the first CI scan, set the GitHub Actions repository secret `SONAR_TOKEN` with permission to execute
analysis and turn off **Automatic Analysis** under **Administration → Analysis Method** in the
[SonarQube Cloud project](https://sonarcloud.io/project/overview?id=JoseGalRe_openchamber-extension-antigravity).
Run **Actions → CI → Run workflow** on `main` to refresh the badges after setup. Check the scanner log for
the LCOV import and unresolved file paths.

## Releases

`pnpm release` publishes to the server for `origin` using its `/api/v1/repos` release API. Configure the server
once per clone. Store only the name of the token environment variable in Git, never its value:

```bash
git config --local release.url https://git.example.org
git config --local release.tokenEnv RELEASE_TOKEN
```

Use the server's base URL, without `/api/v1`. `release.tokenEnv` defaults to `RELEASE_TOKEN`. To override the
destination for one run, supply both `RELEASE_URL` and `RELEASE_TOKEN`; the override ignores the local token
variable setting. `pnpm release --dry-run` checks the working tree, version, tag and notes without credentials,
pushes or uploads.

Release in this order:

1. Bump `version` in `package.json` and write its `## <version>` section in `CHANGELOG.md` (`### Minor Changes` or
   `### Patch Changes`, one bullet per change, written for the user). Commit.
2. Run `pnpm release` (`scripts/release/publish/publish.ts`) with the token in the configured environment variable.
   It refuses uncommitted tracked changes, a missing CHANGELOG section, or a tag `v<version>` that points elsewhere.
   It pushes the branch and the tag (created on HEAD when missing), builds the ZIP again (`pnpm run zip`), and
   creates or updates the release with that section as its notes and the ZIP attached.
3. Push `main` and the tag to GitHub: `git push github main v<version>`. `.github/workflows/publish.yml` checks that
   the tag is package.json's version, runs `pnpm ready`, and runs `npm publish` with npm trusted publishing (OIDC,
   `id-token: write`, provenance) for each missing package version. If the second publish fails, fix the cause
   and rerun the workflow for the same tag. The `release` job runs
   `scripts/ci/github-release/github-release.ts` with the same notes (`scripts/release/metadata/metadata.ts`) and the ZIP
   of that build. Actions are pinned to commit SHAs with the version in a comment; update both together.
4. After the release is published, `publish.yml` calls `stable.yml`. The `release` and `stable` jobs have
   `contents: write`. Check that `stable` now has the release version in `package.json` and a verified commit.

## Git installs and updates

OpenChamber tracks `#stable` by the version in its root `package.json`. This branch has independent history and
contains only the files in the latest stable release ZIP. Its ruleset requires signed commits and blocks deletion
and force pushes. Never merge `main` into it.

`stable.yml` runs `scripts/ci/stable/stable.ts`. Its `downloadStable` step verifies the release tag and commit
signatures, checks the immutable asset's SHA-256 and refuses a downgrade. The script then sends file changes
and deletions to GitHub's `createCommitOnBranch` with the checked-out `stable` head as `expectedHeadOid`.
GitHub signs the bot's commit. A concurrent change fails the update rather than overwriting it.

To retry without republishing, run **Actions → Update stable → Run workflow** on `main`. It reads the latest
immutable release and makes no commit when the files already match.

## Release artifacts

**Immutable GitHub releases.** `publish.yml` creates a draft with the ZIP attached and publishes it last. A rerun
can finish a draft or update a published release's title and notes. Once published, the ZIP and tag are immutable.
If the ZIP is missing or needs replacing, ship a new version.

**npm.** `@josegalre/openchamber-extension-antigravity` is the primary package. The workflow publishes it from the
checkout, then extracts the tested ZIP into a temporary directory and changes only `package.json`'s `name` to
`openchamber-extension-antigravity` for the second publish. Both use `--ignore-scripts` to preserve the tested build.
The ZIP and `stable` keep the scoped manifest. Both npm packages install as unpacked folders with the same extension ID.

Configure a [trusted publisher](https://docs.npmjs.com/trusted-publishers/) separately for each npm name:
`JoseGalRe/openchamber-extension-antigravity`, workflow `publish.yml`, permission `npm publish`. Keep `repository.url`
pointing at GitHub for provenance. A new configuration needs a successful OIDC publish within two days. If it expires,
delete the expired configuration and recreate it before retrying the release.
