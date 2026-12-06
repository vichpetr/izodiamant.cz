'use client';

import { useEffect } from 'react';
import { captureAttribution } from '@/lib/attribution';

/** Zapamatuje si kampaň, ze které návštěvník přišel (jen se souhlasem s cookies). */
export default function AttributionCapture() {
  useEffect(() => {
    captureAttribution();
    window.addEventListener('cookie-consent-change', captureAttribution);
    return () => window.removeEventListener('cookie-consent-change', captureAttribution);
  }, []);
  return null;
}
