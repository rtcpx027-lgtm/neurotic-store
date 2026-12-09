import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  COUNTRY_TO_LOCALE,
  SUPPORTED_LOCALES,
  TRANSLATIONS,
  translateProductDescription,
  translateProductTitle,
  translateVariantLabel,
  type SupportedLocale,
  type TranslationPack,
} from './translations';

export type LanguagePreference = 'auto' | SupportedLocale;

const STORAGE_KEY = 'neurotic_lang_pref';
const GEO_CACHE_KEY = 'neurotic_geo_country';

export function mapLanguageTagToLocale(tag?: string | null): SupportedLocale | null {
  if (!tag) return null;
  const clean = tag.trim().toLowerCase();
  if (clean.startsWith('pt')) return 'pt';
  if (clean.startsWith('en')) return 'en';
  if (clean.startsWith('ru') || clean.startsWith('be') || clean.startsWith('kk') || clean.startsWith('uk')) return 'ru';
  if (clean.startsWith('fr')) return 'fr';
  if (clean.startsWith('es')) return 'es';
  if (clean.startsWith('de')) return 'de';
  if (clean.startsWith('it')) return 'it';
  return null;
}

function detectLocaleFromBrowserEnvironment(): SupportedLocale {
  try {
    const langs =
      typeof navigator !== 'undefined'
        ? [...(navigator.languages || []), navigator.language].filter(Boolean)
        : [];
    for (const l of langs) {
      const mapped = mapLanguageTagToLocale(l);
      if (mapped) return mapped;
    }
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.startsWith('America/Sao_Paulo') || tz.startsWith('America/Fortaleza') || tz.startsWith('America/Recife') || tz.startsWith('America/Bahia') || tz.startsWith('America/Manaus') || tz === 'Europe/Lisbon') {
      return 'pt';
    }
    if (tz.startsWith('Europe/Moscow') || tz.startsWith('Europe/Samara') || tz.startsWith('Asia/Yekaterinburg') || tz.startsWith('Asia/Novosibirsk') || tz.startsWith('Asia/Vladivostok') || tz.startsWith('Europe/Minsk')) {
      return 'ru';
    }
    if (tz === 'Europe/Paris' || tz === 'Europe/Luxembourg' || tz === 'Europe/Brussels') {
      return 'fr';
    }
    if (tz === 'Europe/Berlin' || tz === 'Europe/Vienna' || tz === 'Europe/Zurich') {
      return 'de';
    }
    if (tz === 'Europe/Madrid' || tz.startsWith('America/Mexico') || tz.startsWith('America/Argentina') || tz === 'America/Bogota' || tz === 'America/Santiago') {
      return 'es';
    }
    if (tz === 'Europe/Rome') {
      return 'it';
    }
    if (tz.startsWith('America/') || tz === 'Europe/London' || tz.startsWith('Australia/') || tz === 'Europe/Dublin') {
      return 'en';
    }
  } catch {
    // fallback
  }
  return 'pt';
}

function readInitialPreference(): LanguagePreference {
  try {
    const params = new URLSearchParams(window.location.search);
    const paramLang = params.get('lang');
    if (paramLang) {
      if (paramLang === 'auto') return 'auto';
      const mapped = mapLanguageTagToLocale(paramLang);
      if (mapped) return mapped;
    }
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'auto') return 'auto';
    const mapped = mapLanguageTagToLocale(saved);
    if (mapped) return mapped;
  } catch {
    // ignore
  }
  return 'auto';
}

interface I18nContextValue {
  locale: SupportedLocale;
  preference: LanguagePreference;
  countryCode: string | null;
  setLanguagePreference: (pref: LanguagePreference) => void;
  t: TranslationPack;
  tProduct: (name: string) => string;
  tProductDesc: (desc: string) => string;
  tVariant: (value: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

interface I18nProviderProps {
  children: React.ReactNode;
  serverGeo?: { country_code?: string | null; detected_locale?: SupportedLocale | null } | null;
}

export const I18nProvider: React.FC<I18nProviderProps> = ({ children, serverGeo }) => {
  const [preference, setPreference] = useState<LanguagePreference>(() => readInitialPreference());
  const [countryCode, setCountryCode] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(GEO_CACHE_KEY);
    } catch {
      return null;
    }
  });

  // Sync server Geo-IP detection if proxy provided country headers
  useEffect(() => {
    const cc = serverGeo?.country_code?.toUpperCase();
    if (cc && /^[A-Z]{2}$/.test(cc) && cc !== countryCode) {
      setCountryCode(cc);
      try {
        sessionStorage.setItem(GEO_CACHE_KEY, cc);
      } catch {
        // ignore
      }
    }
  }, [serverGeo?.country_code, countryCode]);

  // Lightweight client-side IP country lookup when in 'auto' mode and no server country header was present
  useEffect(() => {
    if (preference !== 'auto') return;
    if (serverGeo?.country_code || countryCode) return;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);

    fetch('https://api.country.is/', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { country?: string } | null) => {
        const cc = data?.country?.toUpperCase();
        if (cc && /^[A-Z]{2}$/.test(cc)) {
          setCountryCode(cc);
          try {
            sessionStorage.setItem(GEO_CACHE_KEY, cc);
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {
        // non-blocking: browser language & timezone detection remains active
      })
      .finally(() => {
        clearTimeout(timer);
      });

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [preference, serverGeo?.country_code, countryCode]);

  const locale = useMemo<SupportedLocale>(() => {
    if (preference !== 'auto') return preference;
    const cc = countryCode?.toUpperCase();
    if (cc && COUNTRY_TO_LOCALE[cc]) {
      return COUNTRY_TO_LOCALE[cc];
    }
    if (serverGeo?.detected_locale && COUNTRY_TO_LOCALE[serverGeo.country_code || '']) {
      return serverGeo.detected_locale;
    }
    return detectLocaleFromBrowserEnvironment();
  }, [preference, countryCode, serverGeo]);

  useEffect(() => {
    const meta = SUPPORTED_LOCALES.find((l) => l.code === locale);
    if (meta && typeof document !== 'undefined') {
      document.documentElement.lang = meta.htmlLang;
    }
  }, [locale]);

  const setLanguagePreference = useCallback((pref: LanguagePreference) => {
    setPreference(pref);
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      // ignore
    }
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      preference,
      countryCode,
      setLanguagePreference,
      t: TRANSLATIONS[locale],
      tProduct: (name: string) => translateProductTitle(name, locale),
      tProductDesc: (desc: string) => translateProductDescription(desc, locale),
      tVariant: (val: string) => translateVariantLabel(val, locale),
    }),
    [locale, preference, countryCode, setLanguagePreference]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      locale: 'pt',
      preference: 'auto',
      countryCode: null,
      setLanguagePreference: () => {},
      t: TRANSLATIONS.pt,
      tProduct: (name: string) => name,
      tProductDesc: (desc: string) => desc,
      tVariant: (val: string) => val,
    };
  }
  return ctx;
}

export { SUPPORTED_LOCALES };
export type { SupportedLocale, TranslationPack };

