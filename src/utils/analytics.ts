// Lightweight, GDPR-conscious Google Analytics 4 (GA4) helper
// Reads GA_MEASUREMENT_ID from /api/public-config (Railway env var) or VITE_GA_MEASUREMENT_ID.

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let initialized = false;
let activeMeasurementId: string | null = null;

function injectGtag(measurementId: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (activeMeasurementId) return;
  activeMeasurementId = measurementId;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer!.push(args);
  };
  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    anonymize_ip: true,
    send_page_view: true,
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
}

export async function initAnalytics(): Promise<void> {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const envId = (import.meta.env?.VITE_GA_MEASUREMENT_ID as string | undefined)?.trim();
  if (envId && /^G-[A-Z0-9]+$/i.test(envId)) {
    injectGtag(envId);
    return;
  }

  try {
    const res = await fetch('/api/public-config');
    if (!res.ok) return;
    const data = await res.json();
    if (typeof data?.gaMeasurementId === 'string' && /^G-[A-Z0-9]+$/i.test(data.gaMeasurementId)) {
      injectGtag(data.gaMeasurementId);
    }
  } catch {
    // Analytics is strictly non-blocking
  }
}

export function trackEvent(eventName: string, params?: Record<string, string | number | boolean>): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  try {
    window.gtag('event', eventName, params ?? {});
  } catch {
    // ignore
  }
}
