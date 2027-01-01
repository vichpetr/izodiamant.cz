type EventParams = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const CONSENT_KEY = 'cookie-consent';
const CONSENT_TIME_KEY = 'cookie-consent-time';
// ÚOOÚ: po odmítnutí se neptat znovu aspoň 6 měsíců (nejdelší pololetí má 184 dnů).
const CHOICE_MS = 184 * 24 * 60 * 60 * 1000;

export const OPEN_COOKIE_SETTINGS_EVENT = 'cookie-settings-open';

/** Platná volba návštěvníka; null = ještě nevolil nebo volba vypršela. */
export function readCookieChoice(): boolean | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(CONSENT_KEY);
    const time = Number(window.localStorage.getItem(CONSENT_TIME_KEY));
    if (time && Date.now() - time >= CHOICE_MS) return null;
    return value === 'true' ? true : value === 'false' ? false : null;
  } catch {
    return null;
  }
}

/** Starší volby nemají čas uložení; lhůta jim běží od první návštěvy po nasazení. */
export function stampCookieChoice(): void {
  try {
    if (!window.localStorage.getItem(CONSENT_TIME_KEY)) window.localStorage.setItem(CONSENT_TIME_KEY, String(Date.now()));
  } catch {
    // localStorage nedostupná – volba se stejně neuloží.
  }
}

export function saveCookieChoice(allowed: boolean): void {
  try {
    window.localStorage.setItem(CONSENT_KEY, String(allowed));
    window.localStorage.setItem(CONSENT_TIME_KEY, String(Date.now()));
  } catch {
    // localStorage nedostupná – měření zůstane vypnuté.
  }
}

/** Smaže cookies Google Analytics a Google Ads (_ga*, _gid, _gat*, _gcl*) na všech úrovních domény. */
export function clearMeasurementCookies(): void {
  const host = window.location.hostname.split('.');
  const domains = ['', ...host.map((_, i) => host.slice(i).join('.'))];
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.trim().split('=')[0];
    if (!/^(_ga|_gid|_gat|_gcl)/.test(name)) continue;
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; Path=/${domain ? `; Domain=${domain}` : ''}`;
    }
  }
}

export function hasAnalyticsConsent(): boolean {
  return readCookieChoice() === true;
}

export function trackEvent(name: string, params: EventParams = {}): void {
  if (!hasAnalyticsConsent()) return;
  const eventParams = { ...params, page_path: window.location.pathname };
  if (typeof window.gtag === 'function') {
    window.gtag('event', name, eventParams);
    return;
  }
  window.dataLayer = window.dataLayer ?? [];
  const queue = function (...args: unknown[]) {
    void args;
    // eslint-disable-next-line prefer-rest-params -- gtag consumes Arguments commands.
    window.dataLayer!.push(arguments);
  };
  queue('event', name, eventParams);
}

export function trackLead(
  source: 'kontaktni-formular' | 'kalkulacka',
  params: EventParams = {},
): void {
  trackEvent('generate_lead', { ...params, form_source: source });
}

export function trackPhoneClick(): void {
  trackEvent('click_to_call', { contact_method: 'phone' });
}

export function trackEmailClick(): void {
  trackEvent('click_to_email', { contact_method: 'email' });
}
