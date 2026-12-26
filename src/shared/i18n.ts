// The texts the app shows, in the languages it speaks. Turkish is the source (locales/tr.ts); the others
// are checked by the compiler to have the same keys. A viewer's choice, or the TV's own language when the
// choice is "auto", picks one; a language the app does not have falls back to English.
import { de } from './locales/de';
import { en } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { ru } from './locales/ru';
import { type MessageKey, type Messages, tr } from './locales/tr';

export const CATALOGUES: Record<string, Messages> = { tr, en, de, fr, es, ru };

/** What each language is called in itself, which is how a viewer who cannot read the rest finds it. */
export const LANGUAGES = {
  tr: 'Türkçe',
  en: 'English',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
  ru: 'Русский',
} as const;

export type Language = keyof typeof LANGUAGES;
/** What the viewer chooses: a language, or whatever the TV is set to. */
export type LanguageChoice = Language | 'auto';

/** The locale that dates and times are written in for each language (a 24-hour clock in all of them). */
const LOCALES: Record<Language, string> = { tr: 'tr-TR', en: 'en-GB', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', ru: 'ru-RU' };

export const isLanguage = (value: unknown): value is Language => typeof value === 'string' && Object.hasOwn(LANGUAGES, value);

/** The language for a choice; "auto" follows the TV, whose own language is in navigator.language. */
export function resolveLanguage(choice: unknown, system: string | readonly string[] | undefined = globalThis.navigator?.languages): Language {
  if (isLanguage(choice)) return choice;
  for (const tag of typeof system === 'string' ? [system] : (system ?? [])) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLanguage(base)) return base;
  }
  return 'en';
}

let current: Language = 'en';

export function setLanguage(language: Language): void {
  current = language;
}

export const language = (): Language => current;
export const locale = (): string => LOCALES[current];

/** The text for a key in the language in use; {name} marks where a value goes. */
export function t(key: MessageKey, values: Record<string, string | number> = {}): string {
  const text = CATALOGUES[current]![key] ?? en[key];
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

/** A text split at its [[Key]] marks: the parts that are key caps, and the plain text between them. */
export function splitKeyCaps(text: string): { text: string; cap: boolean }[] {
  return text.split(/\[\[(.+?)\]\]/).map((part, index) => ({ text: part, cap: index % 2 === 1 }));
}

/** A text with [[Key]] marks, as nodes: the marks become key caps, the rest plain text (never markup). */
export function richText(text: string): Node[] {
  return splitKeyCaps(text).map((part) => {
    if (!part.cap) return document.createTextNode(part.text);
    const cap = document.createElement('kbd');
    cap.textContent = part.text;
    return cap;
  });
}

export type { MessageKey };
