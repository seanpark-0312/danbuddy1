// Google Analytics 4. The measurement ID is public, so a default is fine;
// NEXT_PUBLIC_GA_ID can override it (or set it to "off" to disable).
const envId = process.env.NEXT_PUBLIC_GA_ID;
export const GA_ID = envId === "off" ? "" : envId || "G-7R87J43NRK";

type Params = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

/** Send a GA4 custom event. Safe to call anywhere; does nothing without gtag. */
export function track(event: string, params: Params = {}) {
  if (typeof window === "undefined" || !GA_ID) return;
  try {
    window.gtag?.("event", event, params);
  } catch {
    /* analytics must never break the app */
  }
}

