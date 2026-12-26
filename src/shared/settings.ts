// The viewer's choices, kept by the start screen. Sites get only the theme, colour and language, through the
// launch parameters (see handoff.ts); the rest stays on the start screen.
import { LANGUAGES } from './i18n';
import { DEFAULT_SEARCH } from './url';

/** The names of themes and colours are texts in the viewer's language: theme.<name> and accent.<name>. */
export const THEMES = { dark: 'dark', light: 'light' } as const;

export const ACCENTS = {
  violet: { from: '#7c5cff', to: '#22b8f0' },
  ocean: { from: '#2563eb', to: '#0fb9a0' },
  sunset: { from: '#e8457c', to: '#ff9838' },
  emerald: { from: '#0d8f6f', to: '#6abf1f' },
} as const;

/** "auto" follows the TV's own language. */
export const LANGUAGE_CHOICES = { auto: 'auto', ...LANGUAGES } as const;

export const ENGINES = {
  google: { label: 'Google', url: DEFAULT_SEARCH },
  duckduckgo: { label: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
  bing: { label: 'Bing', url: 'https://www.bing.com/search?q=%s' },
  yandex: { label: 'Yandex', url: 'https://yandex.com.tr/search/?text=%s' },
} as const;

export interface Settings {
  theme: keyof typeof THEMES;
  accent: keyof typeof ACCENTS;
  language: keyof typeof LANGUAGE_CHOICES;
  search: keyof typeof ENGINES;
  showRecent: boolean;
  /** Whether the pages visited are kept in the history. */
  recordHistory: boolean;
  /** Opened instead of the start screen when the app starts; empty for none. */
  startPage: string;
}

export const DEFAULTS: Settings = {
  theme: 'dark',
  accent: 'violet',
  language: 'auto',
  search: 'google',
  showRecent: true,
  recordHistory: true,
  startPage: '',
};

/** Accepts only values we know; everything else becomes the default. */
export function parseSettings(value: unknown): Settings {
  const given = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const pick = <K extends string>(key: keyof Settings, choices: Record<K, unknown>): K =>
    typeof given[key] === 'string' && Object.hasOwn(choices, given[key] as string) ? (given[key] as K) : (DEFAULTS[key] as K);
  const startPage = given.startPage;
  return {
    theme: pick('theme', THEMES),
    accent: pick('accent', ACCENTS),
    language: pick('language', LANGUAGE_CHOICES),
    search: pick('search', ENGINES),
    showRecent: typeof given.showRecent === 'boolean' ? given.showRecent : DEFAULTS.showRecent,
    recordHistory: typeof given.recordHistory === 'boolean' ? given.recordHistory : DEFAULTS.recordHistory,
    startPage: typeof startPage === 'string' && /^https?:\/\//.test(startPage) && startPage.length <= 2000 ? startPage : '',
  };
}
