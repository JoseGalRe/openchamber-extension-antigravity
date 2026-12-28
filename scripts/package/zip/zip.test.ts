import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { parseManifestJson } from '@openchamber/sdk/schemas';
import { unzipSync } from 'fflate';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import packageJson from '#root/package.json' with { type: 'json' };
import { assetName, unscopedName } from '#root/scripts/release/metadata/metadata.ts';

import { limitViolations, readPackage, ZIP_LIMITS } from '../archive/archive.ts';

import type { BuiltZip, PublishedPlugin } from '../archive/archive.types.ts';

const { buildZip, readFile, remove, writeFile } = vi.hoisted(() => ({
  buildZip: vi.fn<() => Promise<BuiltZip>>(),
  readFile: vi.fn<() => Promise<string>>(),
  remove: vi.fn<() => Promise<void>>(),
  writeFile: vi.fn<(path: string, data: string | Uint8Array) => Promise<void>>(),
}));

vi.mock('node:fs/promises', () => ({
  copyFile: vi.fn<() => Promise<void>>(),
  mkdir: vi.fn<() => Promise<void>>(),
  readFile,
  rm: remove,
  writeFile,
}));

vi.mock(import('../archive/archive.ts'), async (original) => ({
  ...(await original()),
  buildZip,
  packageFiles: () => Promise.resolve(['package.json']),
}));

const LOCAL_FILE = 0x04_03_4B_50;
const CENTRAL_DIRECTORY = 0x02_01_4B_50;

const { name, version }: PublishedPlugin = readPackage(readFileSync('package.json', 'utf8')) ?? { name: '', version: '' };
const zipPath = join('dist', assetName(name, version));
const pluginRoot = dirname(dirname(createRequire(import.meta.url).resolve('@josegalre/opencode-plugin-antigravity-acp')));

let zip = new Uint8Array();
let files: Record<string, Uint8Array> = {};

beforeAll(() => {
  if (!existsSync(zipPath)) {
    return;
  }

  zip = new Uint8Array(readFileSync(zipPath));
  files = unzipSync(zip);
});

/**
 * The flags, method and name of every local file header, walked the way OpenChamber's extractor walks them.
 *
 * @param archive The raw ZIP archive bytes.
 *
 * @returns The parsed local file header entries.
 */
function localEntries(archive: Uint8Array): { flags: number; method: number; name: string }[] {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const entries: { flags: number; method: number; name: string }[] = [];

  let offset = 0;

  while (view.getUint32(offset, true) === LOCAL_FILE) {
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;

    entries.push({
      flags: view.getUint16(offset + 6, true),
      method: view.getUint16(offset + 8, true),
      name: new TextDecoder().decode(archive.subarray(nameStart, nameStart + nameLength)),
    });

    offset = nameStart + nameLength + extraLength + compressedSize;
  }

  expect(view.getUint32(offset, true)).toBe(CENTRAL_DIRECTORY);

  return entries;
}

function text(file: string): string {
  expect(Object.keys(files)).toContain(file);

  return new TextDecoder().decode(files[file]);
}

describe('ZIP command', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it.each([
    ['{}', '{"name":"extension","version":"1.0.0"}', '@josegalre/opencode-plugin-antigravity-acp'],
    ['{"name":"plugin","version":"1.0.0"}', '{}', 'package.json'],
  ])('validates both manifests before replacing the bundled plugin: %s, %s', async (plugin, extension, source) => {
    readFile.mockResolvedValueOnce(plugin).mockResolvedValueOnce(extension);

    await expect(import('./zip.ts')).rejects.toThrow(`${source} has no name or version`);
    expect(remove).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('refuses an oversized build without writing the ZIP', async () => {
    readFile.mockResolvedValue('{"name":"package","version":"1.0.0"}');

    buildZip.mockResolvedValue({
      bytes: new Uint8Array(),
      size: { ...ZIP_LIMITS, files: ZIP_LIMITS.files + 1 },
    });

    await expect(import('./zip.ts')).rejects.toThrow(`${ZIP_LIMITS.files + 1} files`);
    expect(writeFile.mock.calls.some(([path]) => path.endsWith('.zip'))).toBe(false);
  });

  it('writes the built bytes under the extension version, independently of the plugin version', async () => {
    const bytes = new Uint8Array([1, 2, 3]);

    readFile
      .mockResolvedValueOnce('{"name":"plugin","version":"1.2.3"}')
      .mockResolvedValueOnce('{"name":"@team/extension","version":"4.5.6"}');

    buildZip.mockResolvedValue({ bytes, size: { compressedBytes: bytes.length, files: 1, uncompressedBytes: 4 } });

    await import('./zip.ts');

    expect(writeFile).toHaveBeenCalledWith(
      expect.stringContaining('dist/plugin/package.json'),
      expect.stringContaining('"version": "1.2.3"'),
    );

    expect(writeFile).toHaveBeenCalledWith(expect.stringContaining('dist/extension-4.5.6.zip'), bytes);
  });
});

describe.skipIf(!existsSync(zipPath))('the extension ZIP', () => {
  it('stays within OpenChamber’s install limits', () => {
    const uncompressedBytes = Object.values(files).reduce((sum, data) => sum + data.byteLength, 0);

    expect(limitViolations({ compressedBytes: zip.byteLength, files: Object.keys(files).length, uncompressedBytes })).toEqual(
      [],
    );

    expect(zip.byteLength).toBeLessThanOrEqual(ZIP_LIMITS.compressedBytes);
  });

  it('uses only entries OpenChamber’s extractor accepts', () => {
    for (const entry of localEntries(zip)) {
      expect({ descriptor: entry.flags & 0x00_08, encrypted: entry.flags & 0x00_01, name: entry.name }).toEqual({
        descriptor: 0,
        encrypted: 0,
        name: entry.name,
      });

      expect([0, 8]).toContain(entry.method);
      expect(entry.name).not.toMatch(/^\/|^\.\/|\\|(^|\/)\.\.(\/|$)/);
    }
  });

  it('has the manifest, README, LICENSE and CHANGELOG at the root, and no sources', () => {
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md']));
    expect(Object.keys(files)).not.toContain('dist/CHANGELOG.md');
    expect(Object.keys(files).filter((file) => /\.ts$|^src\/|node_modules|\.zip$/.test(file))).toEqual([]);
  });

  it('ships the complete changelog at the root and includes it in the npm file list', () => {
    const changelog = 'CHANGELOG.md';

    expect(text(changelog)).toBe(readFileSync('CHANGELOG.md', 'utf8'));
    expect(JSON.parse(text('package.json'))).toMatchObject({ files: expect.arrayContaining([changelog]) });
  });

  it('ships the local images referenced by the README for both color schemes', () => {
    const images = new Set(text('README.md').match(/docs\/assets\/[\w.-]+\.svg/g));

    expect(images.size).toBeGreaterThanOrEqual(2);

    for (const image of images) {
      expect(text(image)).toBe(readFileSync(image, 'utf8'));
    }
  });

  it('keeps the same OpenChamber identity and contributions under both npm names', () => {
    const secondary = { ...packageJson, name: unscopedName(name) };

    expect(parseManifestJson(JSON.stringify(secondary))).toStrictEqual(parseManifestJson(text('package.json')));
  });

  it('carries a manifest the SDK parses, with its icon, service and plugin', () => {
    const parsed = parseManifestJson(text('package.json'));

    if (!parsed.ok) {
      throw new Error(parsed.message);
    }

    const { opencodePlugin, page, panel, providerLogos, quota, service, statusSection } = parsed.manifest.contributes;

    expect(parsed.version).toBe(version);
    expect(`ext-${panel.id}`.length).toBeLessThanOrEqual(28);
    expect(text(panel.icon)).toContain('<svg');
    expect(panel.entry).toBe('dist/panel/index.html');
    expect(page).toBe(true);
    expect(typeof statusSection === 'object' ? statusSection.entry : null).toBe('dist/status/index.html');
    expect(text('dist/panel/index.html')).toContain('main.js');
    expect(text('dist/panel/main.js').length).toBeGreaterThan(0);
    expect(text('dist/status/index.html')).toContain('main.js');
    expect(text('dist/status/main.js').length).toBeGreaterThan(0);
    expect(service).toMatchObject({ entry: 'dist/service/index.js', provides: ['quota'] });
    expect(text('dist/service/index.js')).toContain('createServer');
    expect(quota?.providers).toEqual([]);

    expect(opencodePlugin).toMatchObject({
      entry: 'dist/plugin',
      options: expect.arrayContaining([
        expect.objectContaining({ default: 'gemini', id: 'models' }),
        expect.objectContaining({ default: true, id: 'tools' }),
        expect.objectContaining({
          choices: ['default', 'append', 'override', 'off'].map((value) => expect.objectContaining({ value })),
          default: 'default',
          id: 'toolsPromptMode',
          type: 'select',
        }),
        expect.objectContaining({
          description: expect.stringContaining('You alone are responsible'),
          id: 'toolsPromptText',
          type: 'string',
        }),
        expect.objectContaining({ default: false, id: 'allowSubagents', type: 'boolean' }),
        expect.objectContaining({ default: false, id: 'autoRetry', type: 'boolean' }),
      ]),
    });

    expect(statusSection).toMatchObject({ source: { interval: 60_000, path: '/status' } });
    expect(parsed.manifest.contributes.capabilities).toContain('notify');
    expect(providerLogos).toEqual({ antigravity: 'dist/icon.svg' });
  });

  it('carries the published plugin byte for byte, with a manifest OpenCode resolves', () => {
    const published = readPackage(readFileSync(join(pluginRoot, 'package.json'), 'utf8'));

    expect(Buffer.from(files['dist/plugin/index.js'] ?? []).equals(readFileSync(join(pluginRoot, 'dist', 'index.js')))).toBe(
      true,
    );

    expect(Buffer.from(files['dist/plugin/tui.js'] ?? []).equals(readFileSync(join(pluginRoot, 'dist', 'tui.js')))).toBe(true);

    expect(JSON.parse(text('dist/plugin/package.json'))).toMatchObject({
      exports: { '.': './index.js', './server': './index.js', './tui': './tui.js' },
      name: published?.name,
      type: 'module',
      version: published?.version,
    });

    expect(text('dist/plugin/LICENSE')).toMatch(/MIT License/);
  });

  it('carries a service and a plugin that import only Node’s own modules', () => {
    const importPattern = /\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

    for (const file of ['dist/service/index.js', 'dist/plugin/index.js']) {
      const specifiers = Array.from(text(file).matchAll(importPattern), (match) => match[1] ?? match[2] ?? '');

      expect({ file, imports: specifiers.filter((specifier) => !specifier.startsWith('node:')) }).toEqual({
        file,
        imports: [],
      });
    }
  });

  it('carries a TUI plugin that imports only what the OpenCode TUI provides', () => {
    const importPattern = /\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
    const specifiers = Array.from(text('dist/plugin/tui.js').matchAll(importPattern), (match) => match[1] ?? match[2] ?? '');

    expect([...new Set(specifiers)].toSorted((a, b) => a.localeCompare(b))).toEqual(['@opentui/solid', 'solid-js']);
  });
});
