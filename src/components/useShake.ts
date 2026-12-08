'use client';

import { useCallback, useRef } from 'react';

/**
 * Replays the transitions.dev error shake (`.t-input.is-shaking`) on the element the ref points at.
 * Durations are read from the CSS custom properties so they stay in sync with globals.css.
 */
export function useShake<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const shake = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const cs = getComputedStyle(document.documentElement);
    const ms = (name: string, fallback: number) => {
      const v = parseFloat(cs.getPropertyValue(name));
      return Number.isFinite(v) ? v : fallback;
    };
    el.classList.remove('is-shaking');
    void el.offsetWidth; // force reflow so the animation replays
    el.classList.add('is-shaking');
    const total = ms('--shake-dur-a', 80) * 2 + ms('--shake-dur-b', 60) * 2;
    setTimeout(() => el.classList.remove('is-shaking'), total + 20);
  }, []);
  return { ref, shake };
}
