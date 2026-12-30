// Followed flights, fare watches, the alert feed and this month's API usage.
// Kept in localStorage, and copied to the Android background runner when it changes.
import { useSyncExternalStore } from 'react';
import { bumpUsage, LIMITS } from './watchcore.js';

const KEY = 'airside.watch.v1';
const EMPTY = { follows: [], watches: [], feed: [], usage: null };
let state = load();
const subs = new Set();

function load() {
  try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...EMPTY }; }
}
export const getState = () => state;
export function setState(fn) {
  state = typeof fn === 'function' ? fn(state) : { ...state, ...fn };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* full or private mode */ }
  subs.forEach((f) => f());
}
export function subscribe(f) { subs.add(f); return () => subs.delete(f); }
export const useWatchState = () => useSyncExternalStore(subscribe, getState);

export function countCall(api) { setState((s) => ({ ...s, usage: bumpUsage(s.usage, api, Date.now()) })); }
export const limitsFor = (settings) => ({ ...LIMITS, aerodatabox: Math.max(10, +settings?.adbBudget || LIMITS.aerodatabox) });

export function updateFollow(id, patch) {
  setState((s) => ({ ...s, follows: s.follows.map((f) => (f.id === id ? { ...f, ...(typeof patch === 'function' ? patch(f) : patch) } : f)) }));
}
export function updateWatch(id, patch) {
  setState((s) => ({ ...s, watches: s.watches.map((w) => (w.id === id ? { ...w, ...(typeof patch === 'function' ? patch(w) : patch) } : w)) }));
}
export function addFeed(items) {
  if (!items.length) return;
  setState((s) => ({ ...s, feed: [...items, ...s.feed].slice(0, 40) }));
}
