"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import {
  OPEN_COOKIE_SETTINGS_EVENT,
  clearMeasurementCookies,
  hasAnalyticsConsent,
  readCookieChoice,
  saveCookieChoice,
  stampCookieChoice,
} from "@/lib/analytics";
import { clearAttribution } from "@/lib/attribution";

export default function CookieConsent() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const open = () => setShow(true);
    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, open);
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (readCookieChoice() === null) timer = setTimeout(open, 1000);
    else stampCookieChoice();
    return () => {
      window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, open);
      clearTimeout(timer);
    };
  }, []);

  const updateConsent = (isAccepted: boolean) => {
    const withdrawn = !isAccepted && hasAnalyticsConsent();
    saveCookieChoice(isAccepted);
    // DeferredAnalytics podle volby měření načte, nebo zastaví.
    window.dispatchEvent(new Event('cookie-consent-change'));
    setShow(false);
    if (!isAccepted) {
      clearMeasurementCookies();
      clearAttribution();
    }
    // Načtený skript Googlu z paměti stránky odstraní jen její obnovení.
    if (withdrawn) window.location.reload();
  };

  if (!show) return null;

  return (
    <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-4xl">
      <div className="bg-neutral-dark/95 backdrop-blur-xl border border-white/10 p-6 md:p-8 rounded-[2rem] shadow-2xl flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="space-y-2 text-center md:text-left">
          <h4 className="text-white font-black uppercase tracking-widest text-xs italic">Soukromí a cookies</h4>
          <p className="text-sm text-white/60 font-medium leading-relaxed max-w-xl">
            Smíme měřit návštěvnost a účinnost reklamy pomocí cookies? Bez souhlasu web funguje stejně. Volbu můžete kdykoli změnit v patičce přes „Nastavení cookies“.{" "}
            <Link href="/cookies" className="underline hover:text-white">Zásady cookies</Link>
          </p>
        </div>
        <div className="flex gap-3 shrink-0">
          <button
            onClick={() => updateConsent(false)}
            className="btn-primary text-xs uppercase tracking-widest py-4 px-6"
          >
            Odmítnout
          </button>
          <button
            onClick={() => updateConsent(true)}
            className="btn-primary text-xs uppercase tracking-widest py-4 px-6"
          >
            Povolit vše
          </button>
        </div>
      </div>
    </div>
  );
}
