import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGUES, isLanguage, LANGUAGES, language, locale, resolveLanguage, setLanguage, splitKeyCaps, t } from '../../src/shared/i18n';
import { tr } from '../../src/shared/locales/tr';
import { DEFAULTS, LANGUAGE_CHOICES, parseSettings } from '../../src/shared/settings';

const params = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
const caps = (text: string) => [...text.matchAll(/\[\[(.+?)\]\]/g)].length;

afterEach(() => setLanguage('en'));

describe('the languages', () => {
  it('has a catalogue for each language it offers, and none more', () => {
    expect(Object.keys(CATALOGUES).sort()).toEqual(Object.keys(LANGUAGES).sort());
  });

  it.each(Object.keys(LANGUAGES))('%s has every text, none empty, and the same values and key caps as Turkish', (code) => {
    const catalogue = CATALOGUES[code]!;
    expect(Object.keys(catalogue).sort()).toEqual(Object.keys(tr).sort());
    for (const [key, source] of Object.entries(tr)) {
      const text = catalogue[key as keyof typeof tr];
      expect(text.trim(), `${code} ${key}`).not.toBe('');
      expect(params(text), `${code} ${key} values`).toEqual(params(source));
      expect(caps(text), `${code} ${key} key caps`).toBe(caps(source));
    }
  });

  it('does not leave a Turkish text in another language, except words that are the same in both', () => {
    // "Video" and "Tema" (Spanish) are the same word in both.
    const alike = new Set(['menu.video', 'menu.videoCount', 'settings.theme']);
    for (const code of Object.keys(LANGUAGES).filter((code) => code !== 'tr')) {
      const same = Object.entries(tr).filter(([key, source]) => CATALOGUES[code]![key as keyof typeof tr] === source && !alike.has(key));
      expect(
        same.map(([key]) => key),
        code,
      ).toEqual([]);
    }
  });
});

describe('choosing a language', () => {
  it('takes a language that is chosen as it is', () => {
    expect(resolveLanguage('de', ['tr-TR'])).toBe('de');
  });

  it('follows the TV for "auto", by the first language it has', () => {
    expect(resolveLanguage('auto', ['tr-TR', 'en-US'])).toBe('tr');
    expect(resolveLanguage('auto', ['pt-BR', 'ru'])).toBe('ru');
    expect(resolveLanguage('auto', 'FR-ca')).toBe('fr');
  });

  it('falls back to English for a language it does not have, and for nothing at all', () => {
    expect(resolveLanguage('auto', ['ja-JP'])).toBe('en');
    expect(resolveLanguage('auto', [])).toBe('en');
    expect(resolveLanguage(undefined, undefined)).toBe('en');
    expect(resolveLanguage('toString', ['ja'])).toBe('en');
    expect(isLanguage('constructor')).toBe(false);
  });

  it('is kept in the settings, and an unknown one becomes "auto"', () => {
    expect(DEFAULTS.language).toBe('auto');
    expect(parseSettings({ language: 'de' }).language).toBe('de');
    for (const bad of ['xx', 5, null, '__proto__']) expect(parseSettings({ language: bad }).language).toBe('auto');
    expect(Object.keys(LANGUAGE_CHOICES)).toEqual(['auto', ...Object.keys(LANGUAGES)]);
  });
});

describe('writing a text', () => {
  it('uses the language that was set, and fills in values', () => {
    setLanguage('tr');
    expect(t('home.editSite', { name: 'Film' })).toBe('Film düzenle');
    setLanguage('en');
    expect(t('home.editSite', { name: 'Film' })).toBe('Edit Film');
    expect(language()).toBe('en');
  });

  it('leaves a value that was not given where it stands, and does not read values as markup', () => {
    expect(t('home.editSite')).toBe('Edit {name}');
    expect(t('home.editSite', { name: '<b>x</b>$&' })).toBe('Edit <b>x</b>$&');
  });

  it('writes dates in the language, on a 24-hour clock', () => {
    setLanguage('de');
    expect(locale()).toBe('de-DE');
    setLanguage('en');
    expect(new Date(2026, 11, 21, 15, 4).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })).toBe('15:04');
  });

  it('splits key marks from text, so that they can be drawn as key caps and the text is never read as markup', () => {
    expect(splitKeyCaps('Hold [[OK]] now <b>')).toEqual([
      { text: 'Hold ', cap: false },
      { text: 'OK', cap: true },
      { text: ' now <b>', cap: false },
    ]);
    expect(splitKeyCaps('plain')).toEqual([{ text: 'plain', cap: false }]);
  });
});
