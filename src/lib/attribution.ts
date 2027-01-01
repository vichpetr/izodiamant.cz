// Původ návštěvy pro poptávky z webu (crm/web-poptavky): UTM parametry, gclid a vstupní
// stránka. Do sessionStorage se ukládají jen se souhlasem s cookies; bez něj se při
// odeslání bere jen to, co je v adrese právě otevřené stránky.

import { hasAnalyticsConsent } from './analytics';

const KEY = 'izd-attribution';
const PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'gclid'] as const;

export type ClientAttribution = Partial<Record<(typeof PARAMS)[number] | 'landing_page', string>>;

function fromLocation(): ClientAttribution | null {
  const url = new URL(window.location.href);
  const out: ClientAttribution = {};
  for (const p of PARAMS) {
    const v = url.searchParams.get(p);
    if (v) out[p] = v.slice(0, 200);
  }
  if (!Object.keys(out).length) return null;
  out.landing_page = url.pathname;
  return out;
}

/** Gclid z cookie Google Ads (_gcl_aw = GCL.<čas>.<gclid>); ta existuje jen po souhlasu. */
function gclidFromCookie(): string | null {
  const m = document.cookie.match(/(?:^|;\s*)_gcl_aw=([^;]+)/);
  return m ? decodeURIComponent(m[1]).split('.').slice(2).join('.') || null : null;
}

/** Při vstupu na web: s odkliknutým souhlasem si zapamatuje první kampaň v relaci. */
export function captureAttribution(): void {
  if (typeof window === 'undefined' || !hasAnalyticsConsent()) return;
  try {
    if (sessionStorage.getItem(KEY)) return;
    const current = fromLocation();
    if (current) sessionStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // sessionStorage nedostupná (soukromý režim) – nevadí.
  }
}

/** Po odvolání souhlasu zapomene zapamatovanou kampaň. */
export function clearAttribution(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // sessionStorage nedostupná – není co mazat.
  }
}

/** Původ návštěvy k odeslání s formulářem, nebo null. */
export function getAttribution(): ClientAttribution | null {
  if (typeof window === 'undefined') return null;
  let stored: ClientAttribution | null = null;
  try {
    const raw = sessionStorage.getItem(KEY);
    stored = raw ? (JSON.parse(raw) as ClientAttribution) : null;
  } catch {
    stored = null;
  }
  const result: ClientAttribution = { ...(fromLocation() ?? {}), ...(stored ?? {}) };
  if (!result.gclid && hasAnalyticsConsent()) {
    const gclid = gclidFromCookie();
    if (gclid) result.gclid = gclid;
  }
  return Object.keys(result).length ? result : null;
}
