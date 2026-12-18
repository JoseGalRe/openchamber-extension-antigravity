/// <reference types="node" />

import { join } from 'node:path';

import { antfu } from '@josegalre/code-standards-eslint/antfu';
import { eslintConfig } from '@josegalre/code-standards-eslint/core';
import { custom } from '@josegalre/code-standards-eslint/custom';
import { javascript } from '@josegalre/code-standards-eslint/javascript';
import { jsdoc } from '@josegalre/code-standards-eslint/jsdoc';
import { jsonc } from '@josegalre/code-standards-eslint/jsonc';
import { node } from '@josegalre/code-standards-eslint/node';
import { others } from '@josegalre/code-standards-eslint/others';
import { overrides } from '@josegalre/code-standards-eslint/overrides';
import { perfectionist } from '@josegalre/code-standards-eslint/perfectionist';
import { promise } from '@josegalre/code-standards-eslint/promise';
import { regexp } from '@josegalre/code-standards-eslint/regexp';
import { security } from '@josegalre/code-standards-eslint/security';
import { setup } from '@josegalre/code-standards-eslint/setup';
import { sonar } from '@josegalre/code-standards-eslint/sonar';
import { stylistic } from '@josegalre/code-standards-eslint/stylistic';
import { typescript } from '@josegalre/code-standards-eslint/typescript';
import { unicorn } from '@josegalre/code-standards-eslint/unicorn';
import { yml } from '@josegalre/code-standards-eslint/yml';
import solid from 'eslint-plugin-solid/configs/v2';

export default eslintConfig(
  setup(),
  antfu(),
  javascript(),
  typescript(),
  promise(),
  node(),
  sonar(),
  regexp(),
  security(),
  unicorn(),
  others(),
  jsonc(),
  jsdoc(),
  yml(),
  stylistic(),
  perfectionist(),
  custom(),
  overrides(),
  {
    files: ['**/*.ts', '**/*.tsx'],
    name: 'openchamber-extension-antigravity-solid-rules',
    ...solid,
  },
  {
    files: ['**/*.ts'],
    name: 'openchamber-extension-antigravity-node-imports',
    rules: {
      'n/no-missing-import': ['error', {
        ignoreTypeImport: true,
        resolverConfig: {
          /**
           * Let the resolver read paths at their source. The plugin otherwise resolves inherited paths
           * relative to src/frames/tsconfig.json.
           */
          alias: {},
          tsconfig: join(import.meta.dirname, './tsconfig.node.json'),
        },
      }],
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    name: 'openchamber-extension-antigravity-rules',
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['../../*'],
          message: 'Use a domain alias or #root/ for imports beyond the parent directory.',
        }],
      }],
      'perfectionist/sort-imports': ['error', {
        groups: [
          'value-builtin',
          'value-external',
          'value-internal',
          'value-parent',
          'value-sibling',
          'value-index',
          ['type-internal', 'type-parent', 'type-sibling', 'type-index'],
          { newlinesBetween: 0 },
          ['type-builtin', 'type-external'],
        ],
        tsconfig: {
          filename: './tsconfig.node.json',
          rootDir: import.meta.dirname,
        },
        type: 'natural',
      }],
      'unicorn/import-style': ['error', {
        styles: {
          path: {
            named: true,
          },
        },
      }],
    },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx', 'tests/**/*.ts'],
    name: 'openchamber-extension-antigravity-test-rules',
    rules: {
      'security/detect-non-literal-fs-filename': ['off'],
    },
  },
  {
    files: ['scripts/**/*.ts', 'src/agy/cli/**/*.ts', 'src/openchamber/global-plugin/**/*.ts'],
    name: 'openchamber-extension-antigravity-fs-rules',
    rules: {
      'security/detect-non-literal-fs-filename': ['off'],
    },
  },
);
