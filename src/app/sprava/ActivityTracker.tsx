'use client';

import { useEffect } from 'react';
import { onSavedChange } from './toast';

const TICK_MS = 15_000;
const REPORT_SECONDS = 60;
const IDLE_MS = 5 * 60_000;
const INPUTS = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'] as const;

// Stav je na úrovni modulu: hlavička se při přechodu mezi stránkami správy vytvoří znovu,
// ale rozpočítaná minuta se tím ztratit nesmí.
let opened = false;
let seconds = 0;
let edits = 0;
let lastInput = 0;
let lastTick = 0;

function report() {
  const body = JSON.stringify({ seconds: Math.round(seconds), edits });
  seconds = 0;
  edits = 0;
  // sendBeacon doručí hlášení i při zavření okna.
  navigator.sendBeacon('/sprava/aktivita', new Blob([body], { type: 'application/json' }));
}

function tick() {
  const now = Date.now();
  const elapsed = now - lastTick;
  lastTick = now;
  if (document.visibilityState === 'visible' && now - lastInput < IDLE_MS) seconds += Math.min(elapsed, TICK_MS * 2) / 1000;
  if (seconds >= REPORT_SECONDS) report();
}

/** Měří čas práce ve správě: jen viditelné okno, ve kterém se za posledních 5 minut něco dělo. */
export default function ActivityTracker() {
  useEffect(() => {
    const input = () => {
      lastInput = Date.now();
    };
    const leave = () => {
      if (document.visibilityState === 'visible') {
        lastTick = Date.now();
        input();
        return;
      }
      const elapsed = Date.now() - lastTick;
      lastTick = Date.now();
      if (Date.now() - lastInput < IDLE_MS) seconds += Math.min(elapsed, TICK_MS * 2) / 1000;
      if (seconds >= 1 || edits) report();
    };
    input();
    lastTick = Date.now();
    if (!opened) {
      opened = true;
      report();
    }
    const timer = setInterval(tick, TICK_MS);
    const unsubscribe = onSavedChange(() => {
      edits++;
    });
    for (const name of INPUTS) window.addEventListener(name, input, { passive: true });
    document.addEventListener('visibilitychange', leave);
    return () => {
      tick();
      clearInterval(timer);
      unsubscribe();
      for (const name of INPUTS) window.removeEventListener(name, input);
      document.removeEventListener('visibilitychange', leave);
    };
  }, []);
  return null;
}
