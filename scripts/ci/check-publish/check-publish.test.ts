import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import packageJson from '#root/package.json' with { type: 'json' };

const { name, version } = packageJson;
const secondary = 'openchamber-extension-antigravity';

const appendFile = vi.hoisted(() => vi.fn<(path: string, data: string) => Promise<void>>());

vi.mock('node:fs/promises', () => ({ appendFile }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('GITHUB_REF_NAME', `v${packageJson.version}`);
  vi.stubEnv('GITHUB_OUTPUT', 'output');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('npm publish check', () => {
  it('stops before querying npm without a workflow output file', async () => {
    const lookup = vi.fn<typeof fetch>();

    vi.stubEnv('GITHUB_OUTPUT', undefined);
    vi.stubGlobal('fetch', lookup);

    await expect(import('./check-publish.ts')).rejects.toThrow('GITHUB_OUTPUT');
    expect(lookup).not.toHaveBeenCalled();
  });

  it('stops a mismatched tag before querying npm', async () => {
    const lookup = vi.fn<typeof fetch>();

    vi.stubEnv('GITHUB_REF_NAME', 'v-wrong');
    vi.stubGlobal('fetch', lookup);

    await expect(import('./check-publish.ts')).rejects.toThrow('does not match');
    expect(lookup).not.toHaveBeenCalled();
    expect(appendFile).not.toHaveBeenCalled();
  });

  it.each([
    { scoped: false, unscoped: false },
    { scoped: true, unscoped: false },
    { scoped: false, unscoped: true },
    { scoped: true, unscoped: true },
  ])('reports both versions independently: scoped=$scoped, unscoped=$unscoped', async ({ scoped, unscoped }) => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    const lookup = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ name, version }, { status: scoped ? 200 : 404 }))
      .mockResolvedValueOnce(Response.json({ name: secondary, version }, { status: unscoped ? 200 : 404 }));

    vi.stubGlobal('fetch', lookup);

    await import('./check-publish.ts');

    expect(lookup.mock.calls.map(([url]) => url)).toEqual([
      `https://registry.npmjs.org/${name}/${version}`,
      `https://registry.npmjs.org/${secondary}/${version}`,
    ]);

    expect(appendFile).toHaveBeenCalledWith(
      'output',
      `scoped=${scoped}\nunscoped=${unscoped}\nunscoped_name=${secondary}\nzip=${secondary}-${version}.zip\n`,
    );

    expect(log).toHaveBeenCalledTimes(Number(scoped) + Number(unscoped));
  });

  it.each([
    { body: null, status: 200 },
    { body: 'unknown', status: 200 },
    { body: {}, status: 200 },
    { body: { name, version }, status: 200 },
    { body: { name: secondary }, status: 200 },
    { body: { name: secondary, version: 'wrong' }, status: 200 },
    { body: {}, status: 403 },
    { body: {}, status: 503 },
  ])('blocks both publications on unexpected secondary metadata: $status $body', async ({ body, status }) => {
    const lookup = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json(body, { status }));

    vi.stubGlobal('fetch', lookup);

    await expect(import('./check-publish.ts')).rejects.toThrow(`${secondary}@${version}`);
    expect(appendFile).not.toHaveBeenCalled();
  });
});
