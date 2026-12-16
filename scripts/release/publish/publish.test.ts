import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

const { read, run } = vi.hoisted(() => ({
  read: vi.fn<(path: string) => Promise<Buffer | string>>(),
  run: vi.fn<(command: string, args: string[]) => string>(),
}));

vi.mock('node:child_process', () => ({ execFileSync: run }));
vi.mock('node:fs/promises', () => ({ readFile: read }));

const request = vi.fn<typeof fetch>();
const asset = 'extension-1.2.3.zip';
const api = 'https://example.org/git/api/v1/repos/team/extension/releases';

const git = new Map<string, string>();

const release = {
  assets: [],
  html_url: 'https://example.org/git/team/extension/releases/tag/v1.2.3',
  id: 42,
};

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('fetch', request);
  vi.stubEnv('RELEASE_URL', 'https://example.org/git/');
  vi.stubEnv('RELEASE_TOKEN', 'test-only');
  vi.spyOn(console, 'info').mockImplementation(() => {});

  read.mockImplementation((path) => {
    if (path.endsWith('/package.json')) {
      return Promise.resolve(JSON.stringify({ name: '@team/extension', version: '1.2.3' }));
    }

    if (path.endsWith('/CHANGELOG.md')) {
      return Promise.resolve('## 1.2.3\n\nRelease notes\n');
    }

    if (path.endsWith(`/dist/${asset}`)) {
      return Promise.resolve(Buffer.from('built ZIP'));
    }

    throw new Error(`Unexpected file: ${path}`);
  });

  git.clear();
  git.set('branch', 'main');
  git.set('remote', 'git@example.org:team/extension.git');
  git.set('rev-parse', 'abc1234');

  run.mockImplementation((command, args) => {
    if (args[0] === 'config') {
      return args.at(-1) === 'release.url' ? 'https://example.org/git' : 'ORIGIN_TOKEN';
    }

    return command === 'git' ? (git.get(args[0] ?? '') ?? '') : '';
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('publish to origin', () => {
  it('refuses an incomplete package manifest before consulting Git', async () => {
    read.mockResolvedValueOnce('{"name":"extension"}');

    await expect(import('./publish.ts')).rejects.toThrow('package.json has no name or version');
    expect(run).not.toHaveBeenCalled();
  });

  it('requires release notes even if the changelog cannot be read', async () => {
    read.mockResolvedValueOnce('{"name":"extension","version":"1.2.3"}').mockRejectedValueOnce(new Error('ENOENT'));

    await expect(import('./publish.ts')).rejects.toThrow('CHANGELOG.md has no section for 1.2.3');
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    ['branch', '', 'HEAD is detached'],
    ['remote', 'local', 'no owner/repository'],
    ['tag', 'v1.2.3', 'already points at def5678'],
  ])('stops before pushing with an invalid %s', async (command, output, message) => {
    git.set(command, output);
    git.set('rev-list', 'def5678');

    await expect(import('./publish.ts')).rejects.toThrow(message);
    expect(run.mock.calls.some(([, args]) => args[0] === 'push')).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it('refuses an invalid override before pushing', async () => {
    vi.stubEnv('RELEASE_URL', 'file:///tmp');

    await expect(import('./publish.ts')).rejects.toThrow('Set RELEASE_URL');
    expect(run.mock.calls.some(([, args]) => args[0] === 'push')).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it('stops on a failed lookup instead of creating a release', async () => {
    request.mockResolvedValueOnce(new Response(null, { status: 503 }));

    await expect(import('./publish.ts')).rejects.toThrow('GET /releases/tags/v1.2.3 answered 503');
    expect(request).toHaveBeenCalledOnce();
  });

  it('refuses malformed asset metadata before editing', async () => {
    request.mockResolvedValueOnce(Response.json({ ...release, assets: [{ id: 'bad', name: asset }] }));

    await expect(import('./publish.ts')).rejects.toThrow('invalid release');
    expect(request).toHaveBeenCalledOnce();
  });

  it('stops if the release disappears during the update', async () => {
    request.mockResolvedValueOnce(Response.json(release)).mockResolvedValueOnce(new Response(null, { status: 404 }));

    await expect(import('./publish.ts')).rejects.toThrow('PATCH /releases/42 answered 404');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('refuses a dirty tree before any push or upload', async () => {
    run.mockReturnValueOnce(' M package.json');

    await expect(import('./publish.ts')).rejects.toThrow('uncommitted changes');
    expect(run).toHaveBeenCalledTimes(1);
    expect(request).not.toHaveBeenCalled();
  });

  it('checks a dry run without requesting credentials, pushing, building or uploading', async () => {
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'publish.ts', '--dry-run']);
    vi.stubEnv('RELEASE_TOKEN', undefined);

    await import('./publish.ts');

    expect(console.info).toHaveBeenCalledWith(expect.stringContaining(`publish ${asset}`));

    expect(run.mock.calls.map(([command, args]) => `${command} ${args[0]}`))
      .toEqual(['git status', 'git branch', 'git remote', 'git rev-parse', 'git tag']);

    expect(request).not.toHaveBeenCalled();
  });

  it('requires a separate token for an override before pushing', async () => {
    vi.stubEnv('RELEASE_TOKEN', undefined);
    vi.stubEnv('ORIGIN_TOKEN', 'local-only');

    await expect(import('./publish.ts')).rejects.toThrow('RELEASE_TOKEN is not set');
    expect(run.mock.calls.some(([, args]) => args[0] === 'push')).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it('creates a missing release and attaches the built ZIP under its versioned name', async () => {
    request
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json(release))
      .mockResolvedValueOnce(new Response(null, { status: 201 }));

    await import('./publish.ts');

    expect(run).toHaveBeenCalledWith('pnpm', ['run', 'zip'], expect.anything());
    expect(request.mock.calls.map(([url]) => url)).toEqual([`${api}/tags/v1.2.3`, api, `${api}/42/assets?name=${asset}`]);

    const create = request.mock.calls[1]?.[1];
    const upload = request.mock.calls[2]?.[1];

    expect(create?.method).toBe('POST');
    expect(JSON.parse(String(create?.body))).toMatchObject({ body: 'Release notes', tag_name: 'v1.2.3' });
    expect(new Headers(create?.headers).get('Authorization')).toBe('token test-only');

    const file = upload?.body instanceof FormData && upload.body.get('attachment');

    expect(file).toBeInstanceOf(File);
    expect(file instanceof File && file.name).toBe(asset);
    expect(file instanceof File && file.type).toBe('application/zip');
    expect(file instanceof File && (await file.text())).toBe('built ZIP');
  });

  it('updates an existing release and replaces only the matching asset', async () => {
    git.set('tag', 'v1.2.3');
    git.set('rev-list', 'abc1234');
    vi.stubEnv('RELEASE_URL', undefined);
    vi.stubEnv('ORIGIN_TOKEN', 'local-only');

    const existing = {
      ...release,
      assets: [
        { id: 7, name: 'other.js' },
        { id: 8, name: asset },
      ],
    };

    request
      .mockResolvedValueOnce(Response.json(existing))
      .mockResolvedValueOnce(Response.json(existing))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 201 }));

    await import('./publish.ts');

    expect(run.mock.calls.some(([, args]) => args[0] === 'tag' && args[1] === '-a')).toBe(false);
    expect(new Headers(request.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe('token local-only');

    expect(request.mock.calls.map(([url, init]) => [init?.method ?? 'GET', url])).toEqual([
      ['GET', `${api}/tags/v1.2.3`],
      ['PATCH', `${api}/42`],
      ['DELETE', `${api}/42/assets/8`],
      ['POST', `${api}/42/assets?name=${asset}`],
    ]);
  });
});
