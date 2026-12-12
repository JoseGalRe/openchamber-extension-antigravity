import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vite-plus/test';

import { checkGlobalOpenCodePlugin } from './global-plugin.ts';

const folders: string[] = [];

afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { force: true, recursive: true })));
});

async function scratch(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'antigravity-global-plugin-'));

  folders.push(folder);

  return folder;
}

describe('checkGlobalOpenCodePlugin', () => {
  it('returns false when neither XDG_CONFIG_HOME nor HOME is set or no duplicate exists', async () => {
    await expect(checkGlobalOpenCodePlugin({})).resolves.toEqual({ hasDuplicate: false, location: null });

    const home = await scratch();

    await mkdir(join(home, '.config', 'opencode', 'plugins'), { recursive: true });
    await writeFile(join(home, '.config', 'opencode', 'plugins', 'other.js'), '');

    await expect(checkGlobalOpenCodePlugin({ HOME: home })).resolves.toEqual({ hasDuplicate: false, location: null });
  });

  it('detects a duplicate in global opencode.json', async () => {
    const xdg = await scratch();
    const dir = join(xdg, 'opencode');
    const config = join(dir, 'opencode.json');

    await mkdir(dir, { recursive: true });
    await writeFile(config, JSON.stringify({ plugin: ['@josegalre/opencode-plugin-antigravity-acp'] }));

    await expect(checkGlobalOpenCodePlugin({ XDG_CONFIG_HOME: xdg })).resolves.toEqual({
      hasDuplicate: true,
      location: config,
    });
  });

  it('detects a duplicate in global plugins directory', async () => {
    const home = await scratch();
    const pluginsDir = join(home, '.config', 'opencode', 'plugins');

    await mkdir(pluginsDir, { recursive: true });
    await writeFile(join(home, '.config', 'opencode', 'opencode.json'), '{"plugin":[]}');
    await writeFile(join(pluginsDir, 'antigravity-acp.js'), '');

    // Only a file or folder named after the plugin package is a copy of it.
    await expect(checkGlobalOpenCodePlugin({ HOME: home })).resolves.toEqual({ hasDuplicate: false, location: null });

    await mkdir(join(pluginsDir, 'opencode-plugin-antigravity-acp'));

    await expect(checkGlobalOpenCodePlugin({ HOME: home })).resolves.toEqual({
      hasDuplicate: true,
      location: join(pluginsDir, 'opencode-plugin-antigravity-acp'),
    });
  });

  it('matches the package name as a string, pinned or not, in opencode.json and opencode.jsonc, outside comments', async () => {
    const xdg = await scratch();
    const dir = join(xdg, 'opencode');
    const json = join(dir, 'opencode.json');
    const jsonc = join(dir, 'opencode.jsonc');

    await mkdir(dir, { recursive: true });

    // Another package whose name contains ours, a comment, and a string holding `//` are no match.
    await writeFile(
      json,
      JSON.stringify({
        $schema: 'https://opencode.ai/config.json',
        plugin: ['@josegalre/opencode-plugin-antigravity-acp-extra'],
      }),
    );

    await writeFile(
      jsonc,
      [
        '{',
        '  // "plugin": ["@josegalre/opencode-plugin-antigravity-acp"],',
        '  "$schema": "https://opencode.ai/config.json", // "@josegalre/opencode-plugin-antigravity-acp"',
        String.raw`  "note": "say \"hi\" // \"@josegalre/opencode-plugin-antigravity-acp\"",`,
        '}',
      ].join('\n'),
    );

    await expect(checkGlobalOpenCodePlugin({ XDG_CONFIG_HOME: xdg })).resolves.toEqual({ hasDuplicate: false, location: null });

    await writeFile(jsonc, '{\n  "plugin": ["@josegalre/opencode-plugin-antigravity-acp@0.13.1"] // pinned\n}\n');

    await expect(checkGlobalOpenCodePlugin({ XDG_CONFIG_HOME: xdg })).resolves.toEqual({ hasDuplicate: true, location: jsonc });

    // A URL's `//` earlier on the line is not a comment.
    await writeFile(
      json,
      JSON.stringify({ $schema: 'https://opencode.ai/config.json', plugin: ['@josegalre/opencode-plugin-antigravity-acp'] }),
    );

    await expect(checkGlobalOpenCodePlugin({ XDG_CONFIG_HOME: xdg })).resolves.toEqual({ hasDuplicate: true, location: json });
  });
});
