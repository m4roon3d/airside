// Keys and settings live only in this browser's localStorage.
const KEY = 'airside.settings.v1';
const CACHE = 'airside.cache.';

export const DEFAULTS = {
  openskyId: '', openskySecret: '', radarSource: 'auto', // auto | opensky | adsblol | demo
  statusProvider: 'aerodatabox', aerodataboxKey: '', aviationstackKey: '',
  serpapiKey: '', proxyUrl: '',
  geminiKey: '', geminiModel: 'gemini-flash-latest',
  autoRefresh: true, units: 'aviation', adbBudget: 150,
};

export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
}
export function clearKeys(s) {
  const out = { ...s, openskyId: '', openskySecret: '', aerodataboxKey: '', aviationstackKey: '', serpapiKey: '', geminiKey: '', proxyUrl: '' };
  saveSettings(out);
  return out;
}

export function cacheGet(key) {
  try {
    const raw = localStorage.getItem(CACHE + key);
    if (!raw) return null;
    const { exp, at, v } = JSON.parse(raw);
    if (Date.now() > exp) { localStorage.removeItem(CACHE + key); return null; }
    return { value: v, at };
  } catch { return null; }
}
export function cacheSet(key, value, ttlMs) {
  try { localStorage.setItem(CACHE + key, JSON.stringify({ exp: Date.now() + ttlMs, at: Date.now(), v: value })); } catch { /* full */ }
}
export function cacheClear() {
  try { Object.keys(localStorage).filter((k) => k.startsWith(CACHE)).forEach((k) => localStorage.removeItem(k)); } catch { /* */ }
}

export function getRecent(name) { try { return JSON.parse(localStorage.getItem('airside.recent.' + name) || '[]'); } catch { return []; } }
export function pushRecent(name, item, max = 6) {
  const list = [item, ...getRecent(name).filter((x) => x !== item)].slice(0, max);
  try { localStorage.setItem('airside.recent.' + name, JSON.stringify(list)); } catch { /* */ }
  return list;
}
