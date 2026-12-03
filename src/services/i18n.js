import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { supabase } from './supabaseClient';

import en from '../locales/en.json';
import hi from '../locales/hi.json';
import mr from '../locales/mr.json';

export const LANGUAGE_STORAGE_KEY = '@alphacare_language';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', nativeName: 'English', flag: '🇬🇧' },
  { code: 'hi', label: 'Hindi', nativeName: 'हिन्दी', flag: '🇮🇳' },
  { code: 'mr', label: 'Marathi', nativeName: 'मराठी', flag: '🇮🇳' }
];

export const LOCALE_MAP = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
};

const resources = {
  en: { translation: en },
  hi: { translation: hi },
  mr: { translation: mr },
};

const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : (process.env.NODE_ENV !== 'production');

const warnedMissingKeys = new Set();

// Initialize i18next instance
i18n
  .use(initReactI18next)
  .init({
    compatibilityJSON: 'v3',
    resources,
    lng: 'en',
    fallbackLng: isDev ? false : 'en',
    missingKeyHandler: (lngs, ns, key) => {
      if (!warnedMissingKeys.has(key)) {
        warnedMissingKeys.add(key);
        console.warn(`[i18n Missing Key] Language: ${lngs}, Key: "${key}"`);
      }
    },
    parseMissingKeyHandler: (key) => {
      if (isDev) {
        if (!warnedMissingKeys.has(key)) {
          warnedMissingKeys.add(key);
          console.warn(`[i18n Missing Key] Rendering visible marker for: "${key}"`);
        }
        return `⚠ ${key}`;
      }
      return key;
    },
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
    },
  });

export const getIntlLocale = (lang) => LOCALE_MAP[lang || i18n.language] || 'en-IN';

export const formatWeekday = (date, lang, format = 'short') => {
  const d = date instanceof Date ? date : new Date(date);
  const locale = getIntlLocale(lang);
  return new Intl.DateTimeFormat(locale, { weekday: format }).format(d);
};

export const formatMonth = (date, lang, format = 'short') => {
  const d = date instanceof Date ? date : new Date(date);
  const locale = getIntlLocale(lang);
  return new Intl.DateTimeFormat(locale, { month: format }).format(d);
};

export const formatDate = (date, lang, options = {}) => {
  const d = date instanceof Date ? date : new Date(date);
  const locale = getIntlLocale(lang);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...options,
  }).format(d);
};

export const formatNumber = (num, lang) => {
  const locale = getIntlLocale(lang);
  return new Intl.NumberFormat(locale).format(num);
};

export const formatRelativeTime = (timestamp, lang, t) => {
  if (!timestamp) return '';
  const now = Date.now();
  const past = new Date(timestamp).getTime();
  const diffSec = Math.floor((now - past) / 1000);
  if (diffSec < 60) return t ? t('time.justNow', 'Just now') : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return t ? t('time.minutesAgo', { count: diffMin, defaultValue: `${diffMin} min ago` }) : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return t ? t('time.hoursAgo', { count: diffHr, defaultValue: `${diffHr} hr ago` }) : `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return t ? t('time.daysAgo', { count: diffDays, defaultValue: `${diffDays} days ago` }) : `${diffDays}d ago`;
};

/**
 * Load persisted language from storage & Supabase
 */
export const initPersistedLanguage = async () => {
  try {
    let savedLang = null;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      savedLang = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    }
    if (!savedLang) {
      savedLang = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
    }

    if (!savedLang) {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user?.user_metadata?.preferred_language) {
          savedLang = session.user.user_metadata.preferred_language;
        }
      } catch (e) { }
    }

    if (savedLang && (savedLang === 'en' || savedLang === 'hi' || savedLang === 'mr')) {
      await i18n.changeLanguage(savedLang);
    }
  } catch (err) {
    console.warn('[i18n] Error loading persisted language:', err);
  }
};

/**
 * Change language across entire app immediately and persist
 */
export const changeAppLanguage = async (langCode) => {
  if (!['en', 'hi', 'mr'].includes(langCode)) return;

  try {
    await i18n.changeLanguage(langCode);

    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, langCode);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, langCode);
    }

    // Best-effort sync to Supabase user metadata
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        await supabase.auth.updateUser({
          data: { preferred_language: langCode }
        });
      }
    } catch (sbErr) {
      // non-blocking
    }
  } catch (e) {
    console.warn('[i18n] Error changing language:', e);
  }
};

// Auto-run loader
initPersistedLanguage();

export default i18n;
