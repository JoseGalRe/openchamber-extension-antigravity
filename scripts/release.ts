import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { assetName, changelogSection, repositoryOf } from './release-lib.ts';

import type { GiteaRelease } from './release.types.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const DEFAULT_GITEA_URL = 'http://127.0.0.1:7531';

const dryRun = process.argv.includes('--dry-run');

function fail(message: string): never {
  throw new Error(`release: ${message}`);
}

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

function isRelease(value: unknown): value is GiteaRelease {
  return value !== null && typeof value === 'object' && 'id' in value && 'html_url' in value && 'assets' in value;
}

const manifest: unknown = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));

const {
  name: packageName,
  version,
} = manifest !== null && typeof manifest === 'object' && 'name' in manifest && 'version' in manifest
  ? {
      name: String(manifest.name),
      version: String(manifest.version),
    }
  : fail('package.json has no name or version.');

const tag = `v${version}`;
const asset = assetName(packageName, version);

let changelogText: string;

try {
  changelogText = await readFile(join(ROOT, 'CHANGELOG.md'), 'utf8');
} catch {
  changelogText = '';
}

const notes = changelogSection(changelogText, version)
  ?? fail(`CHANGELOG.md has no section for ${version}; write it, commit it, then release.`);

if (git('status', '--porcelain', '--untracked-files=no') !== '') {
  fail('tracked files have uncommitted changes; commit them first.');
}

const branch = git('branch', '--show-current') || fail('HEAD is detached; check out a branch.');
const repository = repositoryOf(git('remote', 'get-url', 'origin')) ?? fail('the origin remote names no owner/repository.');
const head = git('rev-parse', 'HEAD');
const tagged = git('tag', '--list', tag) === tag ? git('rev-list', '-n', '1', tag) : null;

if (tagged !== null && tagged !== head) {
  fail(`${tag} already points at ${tagged.slice(0, 7)}, not HEAD; bump the version.`);
}

let base = process.env.GITEA_URL || DEFAULT_GITEA_URL;

while (base.endsWith('/')) {
  base = base.slice(0, -1);
}

const token = process.env.GITEA_TOKEN || (dryRun ? '' : fail('GITEA_TOKEN is not set.'));
const api = `${base}/api/v1/repos/${repository.owner}/${repository.name}`;

async function call(path: string, init: RequestInit = {}, missingIsAnswer = false): Promise<Response> {
  const headers = new Headers(init.headers);

  headers.set('Authorization', `token ${token}`);
  headers.set('Accept', 'application/json');

  const response = await fetch(`${api}${path}`, { ...init, headers });

  if (!response.ok && (!missingIsAnswer || response.status !== 404)) {
    fail(`${init.method ?? 'GET'} ${path} answered ${response.status}: ${await response.text()}`);
  }

  return response;
}

async function readRelease(response: Response): Promise<GiteaRelease> {
  const body: unknown = await response.json();

  return isRelease(body) ? body : fail(`Gitea answered something that is not a release: ${JSON.stringify(body)}`);
}

function json(body: unknown): RequestInit {
  return {
    body: JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json',
    },
  };
}

console.info(`release: ${repository.owner}/${repository.name} ${tag} from ${branch} (${head.slice(0, 7)})`);

if (dryRun) {
  console.info(`release: would push ${branch} and ${tag}, build, and publish ${asset} on ${base}:\n\n${notes}`);
} else {
  git('push', 'origin', branch);

  if (tagged === null) {
    git('tag', '-a', tag, '-m', `${tag}\n\n${notes}`);
  }

  git('push', 'origin', tag);

  execFileSync('pnpm', ['run', 'zip'], { cwd: ROOT, stdio: 'inherit' });

  const zip = await readFile(join(ROOT, 'dist', asset));
  const found = await call(`/releases/tags/${tag}`, {}, true);

  let releaseResponse: Response;

  if (found.status === 404) {
    releaseResponse = await call('/releases', {
      method: 'POST',
      ...json({
        body: notes,
        draft: false,
        name: tag,
        prerelease: false,
        tag_name: tag,
      }),
    });
  } else {
    const existingRelease = await readRelease(found);

    releaseResponse = await call(`/releases/${existingRelease.id}`, { method: 'PATCH', ...json({ body: notes, name: tag }) });
  }

  const release = await readRelease(releaseResponse);

  for (const existing of release.assets) {
    if (existing.name === asset) {
      await call(`/releases/${release.id}/assets/${existing.id}`, { method: 'DELETE' });
    }
  }

  const form = new FormData();

  form.append('attachment', new Blob([zip], { type: 'application/zip' }), asset);
  await call(`/releases/${release.id}/assets?name=${encodeURIComponent(asset)}`, { body: form, method: 'POST' });

  console.info(`release: ${release.html_url} with ${asset}`);
}
