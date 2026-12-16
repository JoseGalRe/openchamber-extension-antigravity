import { createHash } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { downloadStable } from './download-stable.ts';

const { exists, read, run } = vi.hoisted(() => ({
  exists: vi.fn<() => boolean>(),
  read: vi.fn<(path: string) => Buffer | string>(),
  run: vi.fn<(command: string, args: string[]) => string>(),
}));

vi.mock('node:child_process', () => ({ execFileSync: run }));
vi.mock('node:fs', () => ({ existsSync: exists, readFileSync: read }));

const zip = Buffer.from('release bytes');
const name = 'openchamber-extension-antigravity-1.10.0.zip';
const digest = `sha256:${createHash('sha256').update(zip).digest('hex')}`;

const release = {
  assets: [{ digest, name }],
  draft: false,
  immutable: true,
  prerelease: false,
  tag_name: 'v1.10.0',
};

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  exists.mockReturnValue(true);
  read.mockImplementation((path) => path === 'channel/package.json' ? '{"version":"1.9.0"}' : zip);

  run.mockImplementation((_command, args) => {
    switch (args[1]) {
      case 'download': {
        return '';
      }
      case 'repos/team/extension/commits/commit': {
        return 'true';
      }
      case 'repos/team/extension/git/ref/tags/v1.10.0': {
        return 'ref';
      }
      case 'repos/team/extension/git/tags/ref': {
        return 'commit';
      }
      case 'repos/team/extension/releases/latest': {
        return JSON.stringify(release);
      }
      default: {
        throw new Error(`Unexpected command: ${args.join(' ')}`);
      }
    }
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe('stable release download', () => {
  it('selects the exact ZIP of the latest immutable release on manual runs', () => {
    expect(downloadStable('team/extension')).toBe('v1.10.0');

    expect(run).toHaveBeenLastCalledWith('gh', [
      'release',
      'download',
      'v1.10.0',
      '--pattern',
      name,
      '--output',
      'release.zip',
    ]);
  });

  it('skips a superseded push before downloading anything', () => {
    expect(downloadStable('team/extension', 'v1.9.0')).toBeNull();
    expect(run).toHaveBeenCalledOnce();
  });

  it.each([{ draft: true }, { immutable: false }, { prerelease: true }, { tag_name: 'v1.10.0-rc' }, { assets: [] }])(
    'rejects an ineligible release: %j',
    (override) => {
      run.mockReturnValueOnce(JSON.stringify({ ...release, ...override }));

      expect(() => downloadStable('team/extension')).toThrow(/release|digest/u);
      expect(run.mock.calls.some(([, args]) => args[1] === 'download')).toBe(false);
    },
  );

  it('stops at an unverified tag or commit', () => {
    run.mockReturnValueOnce(JSON.stringify(release)).mockReturnValueOnce('ref').mockReturnValueOnce('');
    expect(() => downloadStable('team/extension')).toThrow('Unverified release tag');

    run
      .mockReturnValueOnce(JSON.stringify(release))
      .mockReturnValueOnce('ref')
      .mockReturnValueOnce('commit')
      .mockReturnValueOnce('false');

    expect(() => downloadStable('team/extension')).toThrow('Unverified release commit');
    expect(read).not.toHaveBeenCalled();
  });

  it('refuses to replace a channel whose version cannot be compared', () => {
    read.mockReturnValueOnce('{"version":"latest"}');
    expect(() => downloadStable('team/extension')).toThrow('Invalid stable channel version');
    expect(run.mock.calls.some(([, args]) => args[1] === 'download')).toBe(false);
  });

  it('refuses a downgrade before downloading the ZIP', () => {
    read.mockReturnValueOnce('{"version":"1.11.0"}');
    expect(() => downloadStable('team/extension')).toThrow('downgrade');
    expect(run.mock.calls.some(([, args]) => args[1] === 'download')).toBe(false);
  });

  it('checks the digest even on first install', () => {
    exists.mockReturnValue(false);
    read.mockReturnValueOnce(Buffer.from('different bytes'));
    expect(() => downloadStable('team/extension', 'v1.10.0')).toThrow('SHA-256 mismatch');
  });
});
