import { appendFile } from 'node:fs/promises';

import packageJson from '#root/package.json' with { type: 'json' };
import { assetName, unscopedName } from '#root/scripts/release/metadata/metadata.ts';

const { name, version } = packageJson;

const { GITHUB_OUTPUT: output, GITHUB_REF_NAME: tag } = process.env;

if (tag !== `v${version}`) {
  throw new Error(`Tag ${tag} does not match package.json (v${version})`);
}

if (!output) {
  throw new Error('GITHUB_OUTPUT is not set.');
}

async function isPublished(packageName: string): Promise<boolean> {
  // Read public metadata anonymously, without the placeholder token in setup-node's npmrc.
  const response = await fetch(`https://registry.npmjs.org/${packageName}/${version}`, {
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });

  if (response.status === 404) {
    return false;
  }

  if (!response.ok) {
    throw new Error(`npm lookup for ${packageName}@${version} failed with HTTP ${response.status}`);
  }

  const metadata: unknown = await response.json();

  if (
    !metadata || typeof metadata !== 'object'
    || !('name' in metadata) || metadata.name !== packageName
    || !('version' in metadata) || metadata.version !== version
  ) {
    throw new Error(`Unexpected npm metadata for ${packageName}@${version}`);
  }

  console.info(`${packageName}@${version} is already on npm: nothing to publish`);

  return true;
}

const secondary = unscopedName(name);
const [scoped, unscoped] = await Promise.all([isPublished(name), isPublished(secondary)]);

await appendFile(
  output,
  `scoped=${scoped}\nunscoped=${unscoped}\nunscoped_name=${secondary}\nzip=${assetName(name, version)}\n`,
);
