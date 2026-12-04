import { useEffect, useSyncExternalStore } from 'react';

const KEY = 'sonoscope:settings';
export const DEFAULTS = {
  autoplay: true, // play a segment when its notebook entry is clicked
  cloudSync: false,
  motion: 'system', // 'system' | 'reduced' | 'full'
  contrast: false,
  language: 'en',
};

let state = (() => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
})();
const subs = new Set();

export function setSettings(patch) {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
  subs.forEach((f) => f());
}
export const getSettings = () => state;

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const useSettings = () => useSyncExternalStore(subscribe, getSettings);

const mq = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const subscribeMq = (f) => { mq?.addEventListener('change', f); return () => mq?.removeEventListener('change', f); };
export function useReducedMotion() {
  const s = useSettings();
  const os = useSyncExternalStore(subscribeMq, () => !!mq?.matches);
  return s.motion === 'reduced' || (s.motion === 'system' && os);
}

// Applies global classes for reduced motion and high contrast.
export function useGlobalModes() {
  const s = useSettings();
  const reduced = useReducedMotion();
  useEffect(() => {
    document.documentElement.classList.toggle('reduced', reduced);
    document.documentElement.classList.toggle('hc', !!s.contrast);
  }, [reduced, s.contrast]);
  return { reduced, contrast: !!s.contrast };
}

// In-memory handoff of a file or recording from the landing page to /analyze.
let pending = null;
export const setPending = (p) => { pending = p; };
export const takePending = () => { const p = pending; pending = null; return p; };
export const peekPending = () => pending;
