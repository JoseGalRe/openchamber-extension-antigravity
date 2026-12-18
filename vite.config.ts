import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import solid from '@solidjs/vite-plugin';
import { defineConfig } from 'vite-plus';

/**
 * Resolves the bundled packages for their licenses. It resolves from inside `solid-js`, whose own dependency
 * `@solidjs/signals` pnpm does not link at the root, and is anchored at this file rather than the working directory.
 */
const require = createRequire(join(dirname(fileURLToPath(import.meta.url)), 'node_modules', 'solid-js', 'package.json'));

/**
 * Every dependency is bundled into each output file, so each bundle carries their licenses.
 *
 * @param packages Each bundled package's name and home page.
 *
 * @returns The banner with every license, for `pack`.
 */
function licenseBanner(packages: readonly (readonly [string, string])[]): { js: string } {
  const notices = packages.map(([name, url]) => {
    const entry = require.resolve(name);
    const marker = `node_modules/${name}/`;
    const file = join(entry.slice(0, entry.lastIndexOf(marker) + marker.length), 'LICENSE');
    const license = readFileSync(file, 'utf8').trimEnd();

    return `Includes ${name} (${url}):\n${license}`;
  });

  return { js: `/*\n${notices.join('\n\n')}\n*/` };
}

/**
 * The SDK, bundled into the Service and both frames.
 */
const SDK = ['@openchamber/sdk', 'https://github.com/openchamber/openchamber'] as const;

/**
 * What every bundle shares: one minified ESM file with every dependency inside.
 */
const PACK_BASE = {
  banner: licenseBanner([SDK, ['zod', 'https://github.com/colinhacks/zod']]),
  clean: true,
  deps: {
    alwaysBundle: [/.*/],
    onlyBundle: false as const,
    onlyImport: [],
  },
  dts: false,
  fixedExtension: false,
  format: ['esm'] as ['esm'],
  inputOptions: {
    experimental: {
      attachDebugInfo: 'none' as const,
    },
  },
  minify: true,
  platform: 'node' as const,
  root: 'src',
  sourcemap: false,
  target: 'node22' as const,
  tsconfig: 'tsconfig.node.json',
};

/**
 * A frame's bundle: one IIFE for the browser, with Solid's licenses too.
 */
const FRAME_PACK = {
  ...PACK_BASE,
  banner: licenseBanner([
    SDK,
    ['solid-js', 'https://github.com/solidjs/solid'],
    ['@solidjs/web', 'https://github.com/solidjs/solid'],
    ['@solidjs/signals', 'https://github.com/solidjs/signals'],
    ['zod', 'https://github.com/colinhacks/zod'],
  ]),
  format: ['iife'] as ['iife'],
  outputOptions: {
    entryFileNames: '[name].js',
  },
  platform: 'browser' as const,
  plugins: [solid()],
  target: 'es2022' as const,
  tsconfig: 'src/frames/tsconfig.json',
};

export default defineConfig({
  lint: {
    categories: {
      correctness: 'error',
      nursery: 'error',
      suspicious: 'warn',
    },
    env: {
      node: true,
      vitest: true,
    },
    ignorePatterns: ['**/.git', '**/.vscode', '**/build', '**/coverage', '**/dist', '**/node_modules', '**/pnpm-lock.*'],
    options: {
      denyWarnings: true,
      typeAware: true,
      typeCheck: true,
    },
    overrides: [
      {
        env: {
          browser: true,
          node: false,
        },
        files: ['src/frames/**'],
      },
      {
        files: ['**/*.test.ts', '**/*.test.tsx', 'tests/**', 'scripts/**'],
        rules: {
          'eslint/no-shadow': 'off',
          'typescript/no-base-to-string': 'off',
          'typescript/restrict-template-expressions': 'off',
        },
      },
    ],
    plugins: ['eslint', 'jsdoc', 'node', 'oxc', 'promise', 'typescript', 'unicorn', 'import', 'vitest'],
    rules: {
      /**
       * Prevent circular dependencies, which can cause runtime errors and make code harder to understand.
       */
      'import/no-cycle': 'error',
    },
  },
  pack: [
    {
      ...PACK_BASE,
      copy: [{ from: 'CHANGELOG.md', to: 'dist' }],
      entry: {
        index: 'src/index.ts',
      },
      outDir: 'dist/service',
    },
    {
      ...FRAME_PACK,
      entry: {
        main: 'src/frames/panel/index.tsx',
      },
      outDir: 'dist/panel',
    },
    {
      ...FRAME_PACK,
      entry: {
        main: 'src/frames/status/index.tsx',
      },
      outDir: 'dist/status',
    },
  ],
  resolve: {
    tsconfigPaths: true,
  },
  staged: {
    '*.{ts,tsx,json,yml,yaml}': 'pnpm run eslint --fix',
  },
  test: {
    coverage: {
      exclude: [
        '**/node_modules/**',
        '**/build/**',
        '**/dist/**',
        '**/.{git,cache,output,temp}/**',
        '**/*.test.{ts,tsx}',
        '**/*.types.ts',
        '**/*.json',
        'src/index.ts',
        'src/frames/panel/index.tsx',
        'src/frames/status/index.tsx',
      ],
      include: [
        'src/**/*.{ts,tsx}',
        'scripts/**/*.ts',
      ],
      reporter: ['text', 'html', 'clover', 'json', 'lcovonly'],
      thresholds: {
        branches: 100,
        functions: 100,
        lines: 100,
        perFile: true,
        statements: 100,
      },
    },
    globals: true,
    isolate: false,
    projects: [
      {
        extends: true,
        test: {
          environment: 'node',
          exclude: ['src/frames/**'],
          include: [
            'src/**/*.test.ts',
            'scripts/**/*.test.ts',
            'tests/**/*.test.ts',
          ],
          name: 'node',
        },
      },
      {
        extends: true,
        plugins: [solid()],
        test: {
          environment: 'happy-dom',
          include: ['src/frames/**/*.test.{ts,tsx}'],
          name: 'frames',
        },
      },
    ],
    testTimeout: 30_000,
  },
});
