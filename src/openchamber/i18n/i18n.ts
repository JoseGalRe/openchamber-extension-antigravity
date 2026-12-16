import * as z from 'zod/mini';

import english from './locales/en.json' with { type: 'json' };

import type { Catalog, LocalizedText, Message, TranslationKey, TranslationValues, Translator } from './i18n.types.ts';

/**
 * Describes a message outside a component, before a frame or language is available.
 *
 * @param key Dotted path to a message in en.json.
 * @param values Optional replacements for the message's placeholders.
 *
 * @returns A lookup that uses the translator supplied at render time.
 */
export function t<Key extends TranslationKey>(key: Key, values?: TranslationValues): LocalizedText<Key> {
  return values ? { translationKey: key, values } : { translationKey: key };
}

/**
 * Resolves only extension messages, even when a CLI string happens to be a catalog path.
 *
 * @param message Deferred copy or literal output.
 * @param lookup Translator for the current frame or request.
 *
 * @returns The text to display.
 */
export function messageText(message: Message, lookup: Translator): string {
  return typeof message === 'string' ? message : lookup(message.translationKey, message.values);
}

function messages(catalog: Catalog): ReadonlyMap<string, string> {
  const entries = new Map<string, string>();

  function visit(section: Catalog, prefix: string): void {
    for (const [name, value] of Object.entries(section)) {
      const path = prefix + name;

      if (typeof value === 'string') {
        entries.set(path, value);
      } else {
        visit(value, `${path}.`);
      }
    }
  }

  visit(catalog, '');

  return entries;
}

const ENGLISH = messages(english);

const LOCALES = import.meta.glob<Catalog>(['./locales/*.json', '!./locales/en.json'], {
  eager: true,
  import: 'default',
});

const CATALOGS = new Map<string, ReadonlyMap<string, string>>([['en', ENGLISH]]);

for (const [path, catalog] of Object.entries(LOCALES)) {
  const tag = path.slice('./locales/'.length, -'.json'.length).toLowerCase();

  CATALOGS.set(tag, messages(catalog));
}

/**
 * Only known catalog leaves and plain replacements can cross the service boundary as deferred messages.
 */
export const localizedTextSchema: z.ZodMiniType<LocalizedText> = z.object({
  translationKey: z.custom<TranslationKey>((key) => typeof key === 'string' && ENGLISH.has(key)),
  values: z.exactOptional(z.record(z.string(), z.union([z.string(), z.number()]))),
});

/**
 * Looks up extension copy by path. Substitutions are literal text, never another template.
 *
 * @param locale Language tag provided by the host, or null before it connects.
 * @param key Dotted path to a message in en.json.
 * @param values Optional replacements for `{{name}}` placeholders.
 *
 * @returns Text from the exact locale, its base language or English, in that order.
 */
export function translate(locale: null | string, key: TranslationKey, values?: TranslationValues): string {
  const tag = (locale ?? 'en').toLowerCase();
  const catalog = CATALOGS.get(tag) ?? CATALOGS.get(tag.replace(/-.*/u, '')) ?? ENGLISH;
  const text = catalog.get(key) ?? ENGLISH.get(key) ?? key;

  return values
    ? text.replaceAll(/\{\{([\w-]+)\}\}/gu, (match, name: string) => String(values[name] ?? match))
    : text;
}
