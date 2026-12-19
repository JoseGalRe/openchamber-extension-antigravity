import { execFileSync } from 'node:child_process';

import { downloadStable } from '../download-stable/download-stable.ts';

/**
 * OpenChamber's uncompressed ZIP limit, also the most a single entry can contain.
 */
const MAX_BUFFER = 40 * 1024 * 1024;

const { GITHUB_EVENT_NAME, GITHUB_REF_NAME, GITHUB_REPOSITORY } = process.env;

if (!GITHUB_REPOSITORY || (GITHUB_EVENT_NAME === 'push' && !GITHUB_REF_NAME)) {
  throw new Error('Expected GITHUB_REPOSITORY and a tag for push events.');
}

const tag = downloadStable(GITHUB_REPOSITORY, GITHUB_EVENT_NAME === 'push' ? GITHUB_REF_NAME : undefined);

if (tag) {
  const head = execFileSync('git', ['-C', 'channel', 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const tracked = execFileSync('git', ['-C', 'channel', 'ls-tree', '-rz', '--name-only', head], { encoding: 'utf8' });
  const previous = new Set(tracked.split('\0').filter(Boolean));
  const paths = execFileSync('unzip', ['-Z1', 'release.zip'], { encoding: 'utf8' }).trimEnd().split('\n');

  const additions = [];

  for (const path of paths) {
    // Read the ZIP as bytes, never extract into the checkout or execute anything from the distribution.
    if (!/^(?:CHANGELOG\.md|LICENSE|README\.md|package\.json|(?:dist|docs\/assets)\/[\w./-]+)$/.test(path) || path.split('/').includes('..')) {
      throw new Error(`Unexpected release file: ${path}`);
    }

    const bytes = execFileSync('unzip', ['-p', 'release.zip', path], { maxBuffer: MAX_BUFFER });

    if (path === 'package.json') {
      const manifest: unknown = JSON.parse(bytes.toString());

      if (!manifest || typeof manifest !== 'object' || !('version' in manifest) || manifest.version !== tag.slice(1)) {
        throw new Error(`The ZIP manifest does not match ${tag}.`);
      }
    }

    if (previous.delete(path)) {
      const current = execFileSync('git', ['-C', 'channel', 'show', `${head}:${path}`], { maxBuffer: MAX_BUFFER });

      if (bytes.equals(current)) {
        continue;
      }
    }

    additions.push({ contents: bytes.toString('base64'), path });
  }

  if (!paths.includes('package.json') || !paths.includes('dist/plugin/index.js') || !paths.includes('dist/service/index.js')) {
    throw new Error('The ZIP is missing the manifest, plugin or service.');
  }

  if (additions.length === 0 && previous.size === 0) {
    console.info(`stable already contains ${tag}.`);
  } else {
    const input = {
      branch: { branchName: 'stable', repositoryNameWithOwner: GITHUB_REPOSITORY },
      expectedHeadOid: head,
      fileChanges: { additions, deletions: Array.from(previous, (path) => ({ path })) },
      message: { headline: `chore(dist): ${tag}` },
    };

    const query = `mutation Distribute($input: CreateCommitOnBranchInput!) {
      createCommitOnBranch(input: $input) {
        commit { oid signature { isValid wasSignedByGitHub } }
      }
    }`;

    const signed = execFileSync('gh', [
      'api',
      'graphql',
      '--input',
      '-',
      '--jq',
      '.data.createCommitOnBranch.commit | select(.signature.isValid and .signature.wasSignedByGitHub) | .oid',
    ], {
      encoding: 'utf8',
      input: JSON.stringify({ query, variables: { input } }),
    }).trim();

    if (!signed) {
      throw new Error('GitHub did not confirm a valid signature on the stable commit.');
    }

    console.info(`Published ${tag} to stable: ${signed}`);
  }
}
