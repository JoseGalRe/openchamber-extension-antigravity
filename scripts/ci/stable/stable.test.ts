import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

const { download, run } = vi.hoisted(() => ({
  download: vi.fn<() => null | string>(),
  run: vi.fn<(command: string, args: string[], options: { input?: string }) => Buffer | string>(),
}));

vi.mock('node:child_process', () => ({ execFileSync: run }));
vi.mock('../download-stable/download-stable.ts', () => ({ downloadStable: download }));

const files = new Map([
  ['CHANGELOG.md', 'changelog'],
  ['dist/plugin/index.js', 'plugin'],
  ['dist/service/index.js', 'service'],
  ['package.json', '{"version":"1.2.3"}'],
]);

const channel = new Map<string, string>();

const signedCommit = vi.fn<() => string>();

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('GITHUB_REPOSITORY', 'team/extension');
  vi.stubEnv('GITHUB_EVENT_NAME', 'push');
  vi.stubEnv('GITHUB_REF_NAME', 'v1.2.3');
  vi.spyOn(console, 'info').mockImplementation(() => {});
  download.mockReturnValue('v1.2.3');
  signedCommit.mockReturnValue('signed');
  channel.clear();
  channel.set('dist/plugin/index.js', 'plugin');
  channel.set('dist/service/index.js', 'old service');
  channel.set('obsolete', 'old');

  run.mockImplementation((command, args) => {
    if (command === 'git') {
      if (args[2] === 'rev-parse') {
        return 'head\n';
      }

      if (args[2] === 'ls-tree') {
        return channel.keys().toArray().join('\0');
      }

      return Buffer.from(channel.get(String(args[3]).slice('head:'.length)) ?? '');
    }

    if (command === 'unzip') {
      return args[0] === '-Z1' ? files.keys().toArray().join('\n') : Buffer.from(files.get(String(args[2])) ?? '');
    }

    return signedCommit();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe('stable channel', () => {
  it.each(['GITHUB_REPOSITORY', 'GITHUB_REF_NAME'])('rejects a push without %s before downloading', async (key) => {
    vi.stubEnv(key, undefined);

    await expect(import('./stable.ts')).rejects.toThrow('Expected GITHUB_REPOSITORY and a tag');
    expect(download).not.toHaveBeenCalled();
  });

  it('rejects an incomplete ZIP before committing', async () => {
    run.mockReturnValueOnce('head').mockReturnValueOnce('').mockReturnValueOnce('package.json\ndist/plugin/index.js');

    await expect(import('./stable.ts')).rejects.toThrow('The ZIP is missing');
    expect(signedCommit).not.toHaveBeenCalled();
  });

  it('fails the workflow when GitHub does not confirm the commit signature', async () => {
    signedCommit.mockReturnValue('');

    await expect(import('./stable.ts')).rejects.toThrow('GitHub did not confirm a valid signature');
    expect(signedCommit).toHaveBeenCalledOnce();
    expect(console.info).not.toHaveBeenCalled();
  });

  it('commits only changed files and deletions against the checked-out head', async () => {
    await import('./stable.ts');

    expect(download).toHaveBeenCalledWith('team/extension', 'v1.2.3');

    const [command, args, options] = run.mock.calls.at(-1) ?? [];

    expect(command).toBe('gh');
    expect(args?.slice(0, 2)).toEqual(['api', 'graphql']);

    expect(JSON.parse(String(options?.input))).toMatchObject({
      variables: {
        input: {
          branch: { branchName: 'stable', repositoryNameWithOwner: 'team/extension' },
          expectedHeadOid: 'head',
          fileChanges: {
            additions: [
              { contents: Buffer.from('changelog').toString('base64'), path: 'CHANGELOG.md' },
              { contents: Buffer.from('service').toString('base64'), path: 'dist/service/index.js' },
              { path: 'package.json' },
            ],
            deletions: [{ path: 'obsolete' }],
          },
        },
      },
    });
  });

  it('does nothing when a newer release supersedes this push', async () => {
    download.mockReturnValue(null);
    await import('./stable.ts');
    expect(run).not.toHaveBeenCalled();
  });

  it('does not create a commit on a manual retry with identical files', async () => {
    vi.stubEnv('GITHUB_EVENT_NAME', 'workflow_dispatch');
    channel.clear();

    for (const [path, text] of files) {
      channel.set(path, text);
    }

    await import('./stable.ts');

    expect(download).toHaveBeenCalledWith('team/extension', undefined);
    expect(console.info).toHaveBeenCalledWith('stable already contains v1.2.3.');
    expect(run.mock.calls.some(([command]) => command === 'gh')).toBe(false);
  });

  it('rejects entries outside the distribution and mismatched manifests before committing', async () => {
    run.mockReturnValueOnce('head').mockReturnValueOnce('').mockReturnValueOnce('dist/../config');
    await expect(import('./stable.ts')).rejects.toThrow('Unexpected release file');

    vi.resetModules();
    download.mockReturnValue('v1.2.4');
    await expect(import('./stable.ts')).rejects.toThrow('does not match');
    expect(run.mock.calls.some(([command]) => command === 'gh')).toBe(false);
  });
});
