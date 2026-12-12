import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { GlobalPluginCheck } from '../../agy/commands/commands.types.ts';

/**
 * The plugin's package name without its scope; a file or folder in the global plugins folder whose name starts with
 * it is a copy of the plugin.
 */
const PLUGIN_NAME = 'opencode-plugin-antigravity-acp';

/**
 * The plugin as a config lists it: the package name as a JSON string, optionally pinned (`…-acp@0.13.1`).
 */
const PLUGIN_SPEC = /"@josegalre\/opencode-plugin-antigravity-acp(?:"|@[^"\s]*")/;

/**
 * OpenCode's global config files, in the order they are checked.
 */
const CONFIG_FILES: readonly string[] = ['opencode.json', 'opencode.jsonc'];

/**
 * OpenCode's global config folder.
 *
 * @param env Environment containing `XDG_CONFIG_HOME` or `HOME`.
 *
 * @returns The folder, or `null` when neither variable is set.
 */
function configRoot(env: NodeJS.ProcessEnv): null | string {
  if (env.XDG_CONFIG_HOME) {
    return join(env.XDG_CONFIG_HOME, 'opencode');
  }

  if (env.HOME) {
    return join(env.HOME, '.config', 'opencode');
  }

  return null;
}

/**
 * A config line without its `//` comment; a `//` inside a string, such as a URL's, stays.
 *
 * @param line One line of a JSON or JSONC file.
 *
 * @returns The line up to its comment.
 */
function withoutLineComment(line: string): string {
  let isInString = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];

    if (character === '\\' && isInString) {
      index += 1;
    } else if (character === '"') {
      isInString = !isInString;
    } else if (character === '/' && !isInString && line[index + 1] === '/') {
      return line.slice(0, index);
    }
  }

  return line;
}

/**
 * Whether a config lists the plugin outside a `//` comment.
 *
 * @param content The config file's text.
 *
 * @returns `true` when a line names the package as a string.
 */
function hasPluginEntry(content: string): boolean {
  for (const line of content.split(/\r?\n/)) {
    if (PLUGIN_SPEC.test(withoutLineComment(line))) {
      return true;
    }
  }

  return false;
}

/**
 * Checks whether OpenCode's global config (`opencode.json` or `opencode.jsonc`) or global plugins folder lists this
 * extension's Antigravity plugin, which would shadow the copy bundled in `dist/plugin`. OpenChamber hands the Service
 * only `PATH`, `HOME`, temp and locale, so it does not see the `XDG_CONFIG_HOME` or `OPENCODE_CONFIG` OpenCode runs
 * with: it reads `~/.config/opencode` unless `XDG_CONFIG_HOME` reaches it, and never the file `OPENCODE_CONFIG` names.
 *
 * @param env Environment containing `XDG_CONFIG_HOME` or `HOME`.
 *
 * @returns Detection result with the first matching path, if any.
 */
export async function checkGlobalOpenCodePlugin(env: NodeJS.ProcessEnv): Promise<GlobalPluginCheck> {
  const root = configRoot(env);

  if (!root) {
    return { hasDuplicate: false, location: null };
  }

  for (const file of CONFIG_FILES) {
    const configPath = join(root, file);

    try {
      const content = await readFile(configPath, 'utf8');

      if (hasPluginEntry(content)) {
        return { hasDuplicate: true, location: configPath };
      }
    } catch {
      // Missing or unreadable global config means no duplicate there.
    }
  }

  const pluginsDir = join(root, 'plugins');

  try {
    const entries = await readdir(pluginsDir);

    for (const entry of entries) {
      if (entry.startsWith(PLUGIN_NAME)) {
        return { hasDuplicate: true, location: join(pluginsDir, entry) };
      }
    }
  } catch {
    // Missing global plugins directory means no duplicate there.
  }

  return { hasDuplicate: false, location: null };
}
