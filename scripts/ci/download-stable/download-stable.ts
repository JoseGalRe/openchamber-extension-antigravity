import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

import packageJson from '#root/package.json' with { type: 'json' };
import { assetName } from '#root/scripts/release/metadata/metadata.ts';

const VERSION = /^\d+\.\d+\.\d+$/u;

function checkVersion(version: string): void {
  if (!existsSync('channel/package.json')) {
    return;
  }

  const current: unknown = JSON.parse(readFileSync('channel/package.json', 'utf8'));

  if (!current || typeof current !== 'object' || !('version' in current)
    || typeof current.version !== 'string' || !VERSION.test(current.version)) {
    throw new Error('Invalid stable channel version.');
  }

  if (current.version.localeCompare(version, 'en', { numeric: true }) > 0) {
    throw new Error(`Refusing to downgrade stable from ${current.version} to ${version}.`);
  }
}

function verifySignatures(repository: string, tag: string): void {
  const ref = execFileSync('gh', ['api', `${repository}/git/ref/tags/${tag}`, '--jq', '.object.sha'], { encoding: 'utf8' }).trim();

  const commit = execFileSync('gh', [
    'api',
    `${repository}/git/tags/${ref}`,
    '--jq',
    'select(.verification.verified == true and .object.type == "commit") | .object.sha',
  ], { encoding: 'utf8' }).trim();

  if (!commit) {
    throw new Error(`Unverified release tag: ${tag}`);
  }

  const verified = execFileSync('gh', [
    'api',
    `${repository}/commits/${commit}`,
    '--jq',
    '.commit.verification.verified',
  ], { encoding: 'utf8' }).trim();

  if (verified !== 'true') {
    throw new Error(`Unverified release commit: ${commit}`);
  }
}

/**
 * Downloads the latest immutable release as `release.zip` and checks its signatures, version and digest.
 *
 * @param repository Owner and repository from the workflow.
 * @param pushedTag Tag that triggered the workflow, omitted for manual runs.
 *
 * @returns The verified tag, or `null` when a newer release superseded the push.
 */
export function downloadStable(repository: string, pushedTag?: string): null | string {
  const api = `repos/${repository}`;
  const release: unknown = JSON.parse(execFileSync('gh', ['api', `${api}/releases/latest`], { encoding: 'utf8' }));

  if (!release || typeof release !== 'object'
    || !('immutable' in release) || release.immutable !== true
    || !('draft' in release) || release.draft !== false
    || !('prerelease' in release) || release.prerelease !== false
    || !('tag_name' in release) || typeof release.tag_name !== 'string'
    || !('assets' in release) || !Array.isArray(release.assets)) {
    throw new Error('Expected an immutable, published stable release.');
  }

  const tag = release.tag_name;
  const version = tag.slice(1);

  if (!tag.startsWith('v') || !VERSION.test(version)) {
    throw new Error(`Unexpected stable release tag: ${tag}`);
  }

  if (pushedTag !== undefined && pushedTag !== tag) {
    console.info(`Skipping ${pushedTag}: the latest release is ${tag}.`);

    return null;
  }

  verifySignatures(api, tag);
  checkVersion(version);

  const asset = assetName(packageJson.name, version);

  const files: unknown[] = release.assets.filter((file: unknown) =>
    file !== null && typeof file === 'object' && 'name' in file && file.name === asset);

  const [file] = files;

  if (!file || typeof file !== 'object' || files.length !== 1 || !('digest' in file) || typeof file.digest !== 'string') {
    throw new Error(`Expected a single ${asset} with a digest.`);
  }

  execFileSync('gh', ['release', 'download', tag, '--pattern', asset, '--output', 'release.zip']);

  const digest = createHash('sha256').update(readFileSync('release.zip')).digest('hex');

  if (`sha256:${digest}` !== file.digest) {
    throw new Error(`SHA-256 mismatch for ${asset}.`);
  }

  return tag;
}
