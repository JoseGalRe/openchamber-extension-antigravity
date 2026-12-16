import { describe, expect, it } from 'vite-plus/test';

import { messageText, t, translate } from './i18n.ts';
import english from './locales/en.json' with { type: 'json' };

import type { Catalog } from './i18n.types.ts';

const CATALOGS = import.meta.glob<typeof english>('./locales/*.json', { eager: true, import: 'default' });

function placeholders(section: Catalog): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(section)) {
    expect(key.split('-').every((part) => /^[a-z][a-z0-9]*$/u.test(part))).toBe(true);
    expect(typeof value !== 'string' || value.trim().length > 0).toBe(true);

    if (typeof value === 'string') {
      result[key] = (value.match(/\{\{[\w-]+\}\}/gu) ?? []).toSorted((a, b) => a.localeCompare(b));
    } else {
      result[key] = placeholders(value);
    }
  }

  return result;
}

describe('translation catalogs', () => {
  it.each(Object.entries(CATALOGS))('checks the locale tag, nested keys and placeholders in %s', (path, catalog) => {
    const tag = path.slice('./locales/'.length, -'.json'.length);

    expect(Intl.getCanonicalLocales(tag)).toEqual([tag]);
    expect(placeholders(catalog)).toEqual(placeholders(english));
    expect(translate(tag, 'common.refresh')).toBe(catalog.common.refresh);
  });

  it('uses the host language and falls back to English before connection or for unsupported locales', () => {
    expect(translate('ES-x-test', 'account.sign-in.google')).toBe('Iniciar sesión con Google');
    expect(translate(null, 'account.sign-in.google')).toBe('Sign in with Google');
    expect(translate('und-x-test', 'common.refresh')).toBe('Refresh');
  });

  it('inserts supplied names literally, even when they resemble replacement tokens', () => {
    expect(translate('en', 'tools.servers.confirm-remove', { name: '$& {{name}}' }))
      .toBe('Remove MCP server "$& {{name}}" from agy?');

    expect(translate('es', 'maintenance.cleanup.days', { count: 7 })).toBe('7 días');
    expect(translate('en', 'maintenance.cleanup.days', {})).toBe('{{count}} days');
  });

  it('rejects section paths at compile time and shows the path if called from untyped code', () => {
    // @ts-expect-error A section is not a translatable leaf.
    const section = t('account.sign-in');

    expect(messageText(section, translate.bind(null, 'en'))).toBe('account.sign-in');
  });
});
