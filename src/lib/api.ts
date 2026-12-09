export function formatBRL(cents: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format((cents || 0) / 100);
}

function getCookie(name: string): string {
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : '';
}

let memoryCsrfToken = '';
let memoryCartToken = '';

function getStoredCartToken(): string {
  if (memoryCartToken) return memoryCartToken;
  try {
    return sessionStorage.getItem('neurotic_cart_token') || '';
  } catch {
    return '';
  }
}

function setStoredCartToken(token: string): void {
  if (!token) return;
  memoryCartToken = token;
  try {
    sessionStorage.setItem('neurotic_cart_token', token);
  } catch {
    // ignore storage errors
  }
}

async function ensureCsrfTokenReady(): Promise<string> {
  const fromCookie = getCookie('neurotic_csrf');
  if (fromCookie) {
    memoryCsrfToken = fromCookie;
    return fromCookie;
  }
  if (memoryCsrfToken) return memoryCsrfToken;
  try {
    const res = await fetch('/api/bootstrap', { credentials: 'include' });
    const json = (await res.json().catch(() => null)) as { csrf_token?: string; cart_token?: string } | null;
    if (json?.csrf_token) memoryCsrfToken = json.csrf_token;
    if (json?.cart_token) setStoredCartToken(json.cart_token);
  } catch {
    // ignore
  }
  return getCookie('neurotic_csrf') || memoryCsrfToken;
}

export async function apiFetch<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && method !== 'GET') {
    headers.set('Content-Type', 'application/json');
  }

  if (method !== 'GET' && method !== 'HEAD') {
    const csrf = getCookie('neurotic_csrf') || memoryCsrfToken || (await ensureCsrfTokenReady());
    if (csrf) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  const storedCart = getStoredCartToken();
  if (storedCart && !headers.has('X-Cart-Token')) {
    headers.set('X-Cart-Token', storedCart);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (typeof data === 'object' && data !== null) {
    const obj = data as { csrf_token?: unknown; cart_token?: unknown };
    if (typeof obj.csrf_token === 'string' && obj.csrf_token) {
      memoryCsrfToken = obj.csrf_token;
    }
    if (typeof obj.cart_token === 'string' && obj.cart_token) {
      setStoredCartToken(obj.cart_token);
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Erro na requisição (${res.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

// Consent-aware Analytics & Conversion Tracking (GA4 / GTM / Meta Pixel)
const CONSENT_STORAGE_KEY = 'neurotic_cookie_consent';

export interface CookieConsent {
  necessary: true;
  analytics: boolean;
  marketing: boolean;
  updated_at: string;
}

export function getCookieConsent(): CookieConsent | null {
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as CookieConsent;
  } catch {
    return null;
  }
}

export function saveCookieConsent(consent: Omit<CookieConsent, 'necessary' | 'updated_at'>): CookieConsent {
  const full: CookieConsent = {
    necessary: true,
    analytics: consent.analytics,
    marketing: consent.marketing,
    updated_at: new Date().toISOString(),
  };
  localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(full));
  return full;
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
  }
}

export function trackEcommerceEvent(
  eventName: 'view_item' | 'add_to_cart' | 'begin_checkout' | 'purchase',
  payload: Record<string, unknown>
): void {
  const consent = getCookieConsent();
  if (!consent || (!consent.analytics && !consent.marketing)) return;

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: eventName, ecommerce: payload });

  if (consent.analytics && typeof window.gtag === 'function') {
    window.gtag('event', eventName, payload);
  }

  if (consent.marketing && typeof window.fbq === 'function') {
    const fbMap: Record<string, string> = {
      view_item: 'ViewContent',
      add_to_cart: 'AddToCart',
      begin_checkout: 'InitiateCheckout',
      purchase: 'Purchase',
    };
    window.fbq('track', fbMap[eventName], payload);
  }
}
