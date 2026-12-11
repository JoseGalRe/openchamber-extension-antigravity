import { readFileSync } from 'node:fs';

import { defineConfig } from 'vite-plus';

/**
 * Every dependency is bundled into the service, so its file carries their licenses.
 */
const BUNDLED_LICENSES = [
  ['@openchamber/sdk', 'https://github.com/openchamber/openchamber'],
  ['zod', 'https://github.com/colinhacks/zod'],
].map(([name, url]) => {
  const license = readFileSync(`node_modules/${name}/LICENSE`, 'utf8').trimEnd();

  return `Includes ${name} (${url}):\n${license}`;
});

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
        files: ['**/*.test.ts', 'tests/**', 'scripts/**'],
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
  pack: {
    banner: {
      js: `/*\n${BUNDLED_LICENSES.join('\n\n')}\n*/`,
    },
    clean: true,
    deps: {
      alwaysBundle: [/.*/],
      onlyBundle: false,
      onlyImport: [],
    },
    /**
     * The service is a program OpenChamber starts; nothing imports its types.
     */
    dts: false,
    entry: {
      index: 'src/index.ts',
    },
    fixedExtension: false,
    format: ['esm'],
    inputOptions: {
      experimental: {
        attachDebugInfo: 'none',
      },
    },
    minify: true,
    outDir: 'dist/service',
    platform: 'node',
    root: 'src',
    sourcemap: false,
    /**
     * OpenChamber runs the service with its own runtime: Node 22 or later under Electron, or Bun.
     */
    target: 'node22',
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
        '**/*.test.ts',
        '**/*.types.ts',
        'src/index.ts',
        '**/*.json',
      ],
      include: ['src/**/*.ts', 'scripts/release-lib.ts', 'scripts/zip-lib.ts'],
      thresholds: {
        branches: 100,
        functions: 100,
        lines: 100,
        perFile: true,
        statements: 100,
      },
    },
    environment: 'node',
    globals: true,
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    testTimeout: 30_000,
  },
});
