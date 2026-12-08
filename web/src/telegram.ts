export type TelegramColorScheme = 'light' | 'dark';

export interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  language_code?: string;
}

export interface TelegramThemeParams {
  bg_color?: string;
  secondary_bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  destructive_text_color?: string;
  header_bg_color?: string;
  section_bg_color?: string;
  section_separator_color?: string;
  accent_text_color?: string;
  subtitle_text_color?: string;
}

interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: { user?: TelegramUser };
  colorScheme?: TelegramColorScheme;
  themeParams?: TelegramThemeParams;
  ready?: () => void;
  expand?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
}

interface TelegramNamespace {
  WebApp?: TelegramWebApp;
}

declare global {
  interface Window {
    Telegram?: TelegramNamespace;
  }
}

export interface TelegramContext {
  initData: string;
  colorScheme: TelegramColorScheme;
  user: TelegramUser | null;
}

const LIGHT_PALETTE: Required<TelegramThemeParams> = {
  bg_color: '#ffffff',
  secondary_bg_color: '#f1f1f1',
  text_color: '#000000',
  hint_color: '#707579',
  link_color: '#2678b6',
  button_color: '#3390ec',
  button_text_color: '#ffffff',
  destructive_text_color: '#df3f40',
  header_bg_color: '#ffffff',
  section_bg_color: '#ffffff',
  section_separator_color: '#e4e4e5',
  accent_text_color: '#2678b6',
  subtitle_text_color: '#707579',
};

const DARK_PALETTE: Required<TelegramThemeParams> = {
  bg_color: '#17212b',
  secondary_bg_color: '#232e3c',
  text_color: '#f5f5f5',
  hint_color: '#7d8b99',
  link_color: '#5ca9e5',
  button_color: '#5288c1',
  button_text_color: '#ffffff',
  destructive_text_color: '#ff5c5c',
  header_bg_color: '#17212b',
  section_bg_color: '#17212b',
  section_separator_color: '#2b3a4a',
  accent_text_color: '#5ca9e5',
  subtitle_text_color: '#7d8b99',
};

const THEME_VARIABLES: ReadonlyArray<readonly [keyof TelegramThemeParams, string]> = [
  ['bg_color', '--tg-theme-bg-color'],
  ['secondary_bg_color', '--tg-theme-secondary-bg-color'],
  ['text_color', '--tg-theme-text-color'],
  ['hint_color', '--tg-theme-hint-color'],
  ['link_color', '--tg-theme-link-color'],
  ['button_color', '--tg-theme-button-color'],
  ['button_text_color', '--tg-theme-button-text-color'],
  ['destructive_text_color', '--tg-theme-destructive-text-color'],
  ['header_bg_color', '--tg-theme-header-bg-color'],
  ['section_bg_color', '--tg-theme-section-bg-color'],
  ['section_separator_color', '--tg-theme-section-separator-color'],
  ['accent_text_color', '--tg-theme-accent-text-color'],
  ['subtitle_text_color', '--tg-theme-subtitle-text-color'],
];

let initDataCache = '';

function prefersDarkScheme(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function setThemeColorMeta(color: string): void {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta !== null) {
    meta.setAttribute('content', color);
  }
}

function applyTheme(themeParams: TelegramThemeParams, scheme: TelegramColorScheme): void {
  const palette = scheme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
  const style = document.documentElement.style;
  for (const [key, cssVariable] of THEME_VARIABLES) {
    style.setProperty(cssVariable, themeParams[key] ?? palette[key]);
  }
  document.documentElement.dataset.tgScheme = scheme;
  setThemeColorMeta(themeParams.bg_color ?? palette.bg_color);
}

/**
 * Boots the Telegram WebApp: applies theme variables, expands the viewport and
 * remembers initData for authenticated API calls. Safe to call outside Telegram.
 */
export function initTelegram(): TelegramContext {
  const webApp = window.Telegram?.WebApp;
  if (webApp === undefined) {
    const scheme: TelegramColorScheme = prefersDarkScheme() ? 'dark' : 'light';
    document.documentElement.dataset.tgScheme = scheme;
    return { initData: '', colorScheme: scheme, user: null };
  }

  const scheme: TelegramColorScheme = webApp.colorScheme === 'dark' ? 'dark' : 'light';
  const themeParams = webApp.themeParams ?? {};
  applyTheme(themeParams, scheme);

  const background = themeParams.bg_color ?? (scheme === 'dark' ? DARK_PALETTE.bg_color : LIGHT_PALETTE.bg_color);
  try {
    webApp.ready?.();
    webApp.expand?.();
    webApp.setHeaderColor?.(background);
    webApp.setBackgroundColor?.(background);
  } catch {
    // Старые версии клиента поддерживают не все методы — приложение работает и без них.
  }

  initDataCache = typeof webApp.initData === 'string' ? webApp.initData : '';

  return {
    initData: initDataCache,
    colorScheme: scheme,
    user: webApp.initDataUnsafe?.user ?? null,
  };
}

export function getInitData(): string {
  return initDataCache;
}
