// Google Analytics 4 (GA4) helper. Nothing is loaded from Google until the visitor agrees.
// Reads GA_MEASUREMENT_ID from /api/public-config (server env var) or VITE_GA_MEASUREMENT_ID.

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const CONSENT_KEY = 'parkshare_analytics_consent_v1';

export type AnalyticsConsent = 'granted' | 'denied' | null;

function readConsent(): AnalyticsConsent {
  try {
    const value = localStorage.getItem(CONSENT_KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch {
    return null;
  }
}

let availableMeasurementId: string | null = null;
let initialized = false;
let activeMeasurementId: string | null = null;

function injectGtag(measurementId: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (activeMeasurementId) return;
  activeMeasurementId = measurementId;

  window.dataLayer = window.dataLayer || [];
  // gtag.js only accepts the real `arguments` object, not an array.
  window.gtag = function gtag() {
    window.dataLayer!.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    anonymize_ip: true,
    send_page_view: true,
    // Leave out the query string: it can hold a building invite code.
    page_location: window.location.origin + window.location.pathname,
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
}

async function findMeasurementId(): Promise<string | null> {
  const envId = (import.meta.env?.VITE_GA_MEASUREMENT_ID as string | undefined)?.trim();
  if (envId && /^G-[A-Z0-9]+$/i.test(envId)) return envId;
  try {
    const res = await fetch('/api/public-config');
    if (!res.ok) return null;
    const data = await res.json();
    const id = data?.gaMeasurementId;
    return typeof id === 'string' && /^G-[A-Z0-9]+$/i.test(id) ? id : null;
  } catch {
    return null; // Analytics is strictly non-blocking
  }
}

/** Returns true when analytics is set up on this server and the visitor still has to choose. */
export async function initAnalytics(): Promise<boolean> {
  if (initialized || typeof window === 'undefined') return false;
  initialized = true;
  availableMeasurementId = await findMeasurementId();
  if (!availableMeasurementId) return false;
  const consent = readConsent();
  if (consent === 'granted') injectGtag(availableMeasurementId);
  return consent === null;
}

export function setAnalyticsConsent(consent: 'granted' | 'denied'): void {
  try {
    localStorage.setItem(CONSENT_KEY, consent);
  } catch {
    // The choice then only lasts for this visit
  }
  if (consent === 'granted' && availableMeasurementId) injectGtag(availableMeasurementId);
}

export function trackEvent(eventName: string, params?: Record<string, string | number | boolean>): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  try {
    window.gtag('event', eventName, params ?? {});
  } catch {
    // ignore
  }
}
