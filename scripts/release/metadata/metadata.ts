import { readFile, writeFile } from 'node:fs/promises';

import packageJson from '#root/package.json' with { type: 'json' };

import type { ReleaseTarget, Repository } from './metadata.types.ts';

/**
 * Selects the release server without forwarding the clone's named credential to an override.
 *
 * @param override The optional `RELEASE_URL` for this invocation.
 * @param localUrl The clone's configured server, or an empty string if unset.
 * @param localTokenEnv The clone's token variable name, defaulting to `RELEASE_TOKEN`.
 *
 * @returns The destination and token variable name, or `null` for a missing or invalid server.
 */
export function releaseTarget(override: string | undefined, localUrl: string, localTokenEnv: string): null | ReleaseTarget {
  const url = URL.parse(override || localUrl);

  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || /[?#]/u.test(url.href)) {
    return null;
  }

  let base = url.href;

  while (base.endsWith('/')) {
    base = base.slice(0, -1);
  }

  return { base, tokenEnv: override ? 'RELEASE_TOKEN' : localTokenEnv };
}

/**
 * The CHANGELOG.md section of a version: everything under its `## <version>` heading up to the next `## ` heading,
 * trimmed.
 *
 * @param changelog The whole CHANGELOG.md.
 * @param version The version, as in package.json (`0.1.0`).
 *
 * @returns The section, or `null` when there is none or it is empty.
 */
export function changelogSection(changelog: string, version: string): null | string {
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === `## ${version}`);

  if (start === -1) {
    return null;
  }

  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## '));
  const section = (end === -1 ? rest : rest.slice(0, end)).join('\n').trim();

  return section.length > 0 ? section : null;
}

/**
 * The repository a Git remote points at, for SSH (`host:owner/name.git`, `ssh://git@host:port/owner/name.git`) and
 * HTTP remotes alike.
 *
 * @param remote The remote's URL, as `git remote get-url` prints it.
 *
 * @returns The owner and name, or `null` for anything else.
 */
export function repositoryOf(remote: string): null | Repository {
  const match = /[:/]([^/:\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(remote.trim());
  const [, owner, name] = match ?? [];

  return owner && name ? { name, owner } : null;
}

/**
 * The name shared by the second npm distribution and the release ZIP.
 *
 * @param packageName The `name` in package.json.
 *
 * @returns The package name without its npm scope.
 */
export function unscopedName(packageName: string): string {
  return packageName.slice(packageName.lastIndexOf('/') + 1);
}

/**
 * The file name the extension's ZIP is built and published under: the package name and the version, so a downloaded
 * copy says what it is.
 *
 * @param packageName The `name` in package.json.
 * @param version The `version` in package.json.
 *
 * @returns The ZIP's name (`openchamber-extension-antigravity-0.1.0.zip`).
 */
export function assetName(packageName: string, version: string): string {
  return `${unscopedName(packageName)}-${version}.zip`;
}

/**
 * Prepares the same notes and asset name as `pnpm release` for the GitHub release.
 *
 * @param output Where to write the current version's CHANGELOG.md section.
 *
 * @returns The ZIP's release asset name.
 */
export async function writeReleaseNotes(output: string): Promise<string> {
  const { name, version } = packageJson;

  const changelog = await readFile(new URL(import.meta.resolve('#root/CHANGELOG.md')), 'utf8');
  const notes = changelogSection(changelog, version);

  if (!notes) {
    throw new Error(`CHANGELOG.md has no section for ${version}.`);
  }

  await writeFile(output, `${notes}\n`);

  return assetName(name, version);
}
