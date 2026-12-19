import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vite-plus/test';

import { buildZip, bundledPluginManifest, limitViolations, packageFiles, readPackage, ZIP_LIMITS } from './archive.ts';

describe('limitViolations', () => {
  it('is empty for an archive inside every limit, at the limit included', () => {
    expect(limitViolations({ compressedBytes: 1000, files: 10, uncompressedBytes: 2000 })).toEqual([]);
    expect(limitViolations(ZIP_LIMITS)).toEqual([]);
  });

  it('names each limit the archive goes over', () => {
    expect(limitViolations({ ...ZIP_LIMITS, files: ZIP_LIMITS.files + 1 })).toEqual(['501 files, the limit is 500.']);

    expect(
      limitViolations({
        compressedBytes: ZIP_LIMITS.compressedBytes + 1,
        files: ZIP_LIMITS.files + 1,
        uncompressedBytes: ZIP_LIMITS.uncompressedBytes + 1,
      }),
    ).toHaveLength(3);
  });
});

describe('readPackage', () => {
  it('reads the name and version of a package.json', () => {
    expect(readPackage('{"name":"x","version":"1.0.0","private":true}')).toEqual({ name: 'x', version: '1.0.0' });
  });

  it('is null without a name or a version', () => {
    expect(readPackage('{"name":"x"}')).toBeNull();
    expect(readPackage('{"name":"x","version":1}')).toBeNull();
    expect(readPackage('null')).toBeNull();
  });
});

describe('bundledPluginManifest', () => {
  it('names the published package and leads OpenCode to its bundle', () => {
    expect(bundledPluginManifest({ name: '@josegalre/opencode-plugin-antigravity-acp', version: '0.5.0' })).toEqual({
      exports: {
        '.': './index.js',
        './server': './index.js',
        './tui': './tui.js',
      },
      license: 'MIT',
      name: '@josegalre/opencode-plugin-antigravity-acp',
      type: 'module',
      version: '0.5.0',
    });
  });
});

describe('packageFiles and buildZip', () => {
  it('collects the build and README assets while skipping older ZIPs and unrelated docs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'antigravity-archive-'));

    try {
      await mkdir(join(root, 'dist', 'service'), { recursive: true });
      await mkdir(join(root, 'docs', 'assets'), { recursive: true });
      await writeFile(join(root, 'docs', 'assets', 'diagram.svg'), '<svg/>');
      await writeFile(join(root, 'docs', 'releasing.md'), 'ignored');
      await writeFile(join(root, 'package.json'), '{"name":"x"}');
      await writeFile(join(root, 'README.md'), '# hi');
      await writeFile(join(root, 'LICENSE'), 'MIT');
      await writeFile(join(root, 'CHANGELOG.md'), '# changes');
      await writeFile(join(root, 'dist', 'service', 'index.js'), 'export {};');
      await writeFile(join(root, 'dist', 'old.zip'), 'ignored');

      const files = await packageFiles(root);

      expect(files).toEqual([
        'CHANGELOG.md',
        'LICENSE',
        'README.md',
        'dist/service/index.js',
        'docs/assets/diagram.svg',
        'package.json',
      ]);

      const built = await buildZip(root, files);

      expect(built.size.files).toBe(6);
      expect(built.size.compressedBytes).toBe(built.bytes.byteLength);
      expect(built.size.uncompressedBytes).toBeGreaterThan(0);
      expect(Object.keys(unzipSync(built.bytes)).toSorted((a, b) => (a < b ? -1 : Number(a > b)))).toEqual(files);
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });
});
