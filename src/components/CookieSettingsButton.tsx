"use client";

import { OPEN_COOKIE_SETTINGS_EVENT } from "@/lib/analytics";

export default function CookieSettingsButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS_EVENT))}
      className="uppercase tracking-[0.2em] font-bold hover:text-primary transition-colors"
    >
      Nastavení cookies
    </button>
  );
}
