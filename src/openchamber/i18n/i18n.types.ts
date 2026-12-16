import type english from './locales/en.json';

/**
 * Only paths ending in a string are valid; sections are not messages.
 */
type MessagePaths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${MessagePaths<T[K]>}`;
}[keyof T & string];

/**
 * Dotted message paths derived from the English catalog.
 */
export type TranslationKey = MessagePaths<typeof english>;

/**
 * Nested JSON sections and their untranslated templates.
 */
export type Catalog = {
  /**
   * One kebab-case segment within a section.
   */
  readonly [segment: string]: Catalog | string;
};

/**
 * Plain text or numbers to insert into the template's named placeholders.
 */
export type TranslationValues = Readonly<Record<string, number | string>>;

/**
 * Looks up a message in the caller's current language.
 */
export type Translator = (key: TranslationKey, values?: TranslationValues) => string;

/**
 * A deferred lookup. Preserve the key so restricted channels can accept only their own messages.
 */
export type LocalizedText<Key extends TranslationKey = TranslationKey> = {
  /**
   * Literal path in the catalog, also used on the service-to-frame wire.
   */
  readonly translationKey: Key;
  /**
   * Literal replacements, omitted for a static label.
   */
  readonly values?: TranslationValues;
};

/**
 * A message written by the extension, or verbatim text from the CLI or user.
 */
export type Message = LocalizedText | string;
