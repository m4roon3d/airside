import { AIRPORTS, BY_IATA, CITY_CODES, findAirport } from './airports.js';
import { distanceKm, tzOffsetMin } from './geo.js';
import { gemini } from './gemini.js';
import { isNative } from './platform.js';
import { serpUrl } from './watchcore.js';
import { cacheGet, cacheSet } from './storage.js';
import { countCall } from './watchstore.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WORDNUM = { zero: 0, no: 0, one: 1, two: 2, three: 3, a: 1, single: 1 };
export const FX = { INR: 1, USD: 88, EUR: 102, GBP: 117, AED: 24, SGD: 68 }; // rough rupee rates, estimates only

function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const rnd = (seed) => () => { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return seed / 4294967296; };

export function resolvePlace(raw) {
  if (!raw) return null;
  const s = raw.trim().replace(/[.,]+$/, '');
  const low = s.toLowerCase();
  if (CITY_CODES[low]) { const g = CITY_CODES[low]; return { code: g.code, sky: g.sky, airports: g.airports, label: g.city }; }
  if (/^[A-Za-z]{3}$/.test(s)) {
    const up = s.toUpperCase();
    const grp = Object.values(CITY_CODES).find((g) => g.code === up);
    if (grp) return { code: grp.code, sky: grp.sky, airports: grp.airports, label: grp.city };
    if (BY_IATA[up]) return { code: up, sky: up.toLowerCase(), airports: [up], label: BY_IATA[up].city };
  }
  const a = findAirport(s);
  if (a) {
    const grp = Object.values(CITY_CODES).find((g) => g.airports.includes(a.iata) && g.city === a.city);
    if (grp) return { code: grp.code, sky: grp.sky, airports: grp.airports, label: grp.city };
    return { code: a.iata, sky: a.iata.toLowerCase(), airports: [a.iata], label: a.city };
  }
  return null;
}

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Local, offline parser. Handles the common shapes; Gemini handles the rest.
export function parseLocal(text, now = new Date()) {
  const t = ` ${text} `.replace(/\s+/g, ' ');
  const low = t.toLowerCase();
  const out = { origin: null, dest: null, date: null, month: null, maxStops: null, budget: null, noOvernight: false, cabin: 'economy', adults: 1, by: 'local' };

  const STOP = '(?=\\s+(?:in|on|for|around|during|next|this|under|below|max|maximum|with|no|non-?stop|direct|between|by|before|after|leaving|departing|returning|from|\\d)\\b|[,;.!?]|\\s*$)';
  let m = t.match(new RegExp(`(?:from\\s+)?([A-Za-z][A-Za-z .'-]*?)\\s+(?:to|→|->|-)\\s+([A-Za-z][A-Za-z .'-]*?)${STOP}`, 'i'));
  if (m) {
    const o = m[1].replace(/^(?:fly|flights?|cheap|find|search|show me|from)\s+/i, '').trim();
    out.origin = resolvePlace(o) || resolvePlace(o.split(' ').slice(-1)[0]);
    out.dest = resolvePlace(m[2].trim()) || resolvePlace(m[2].trim().split(' ')[0]);
  }

  const mi = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  let d = low.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:\s+(\d{4}))?/) ||
    null;
  let dm = null;
  if (!d) { const d2 = low.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?/); if (d2) dm = [d2[0], d2[2], d2[1], d2[3]]; }
  else dm = d;
  if (dm) {
    const month = mi(dm[2]); const day = +dm[1];
    let year = dm[3] ? +dm[3] : now.getFullYear();
    if (!dm[3] && new Date(year, month, day) < new Date(now.getFullYear(), now.getMonth(), now.getDate())) year++;
    out.date = iso(new Date(year, month, day));
  } else if (/\btomorrow\b/.test(low)) out.date = iso(new Date(now.getTime() + 864e5));
  else if (/\bnext week\b/.test(low)) out.date = iso(new Date(now.getTime() + 7 * 864e5));
  else if (/\bnext month\b/.test(low)) { const n = new Date(now.getFullYear(), now.getMonth() + 1, 1); out.month = `${n.getFullYear()}-${pad(n.getMonth() + 1)}`; }
  else {
    const mm = low.match(/\b(?:in|during|for|around|this|next)?\s*(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b(?:\s+(\d{4}))?/);
    if (mm && !(mm[1] === 'may' && !/\b(in|during|for|this|next)\s+may\b/.test(low))) {
      const month = mi(mm[1]);
      let year = mm[2] ? +mm[2] : now.getFullYear();
      if (!mm[2] && month < now.getMonth()) year++;
      out.month = `${year}-${pad(month + 1)}`;
    }
  }

  if (/\b(non-?stop|direct only|direct flights?|no stops?)\b/.test(low)) out.maxStops = 0;
  const st = low.match(/\b(?:max(?:imum)?|at most|up to|upto|<=?)\s*(\d|one|two|three|a)\s*(?:stops?|layovers?|connections?)/) || low.match(/\b(\d|one|two|three)\s*(?:stops?|layovers?|connections?)\s*(?:max(?:imum)?|or (?:less|fewer))/) || low.match(/\b(\d|one|two)\s*-?\s*stop\b/);
  if (st) out.maxStops = /\d/.test(st[1]) ? +st[1] : WORDNUM[st[1]];

  const lowB = low.replace(/\b(?:max(?:imum)?|at most|up to|upto)\s*(?:\d|one|two|three|a)\s*(?:stops?|layovers?|connections?|adults?|people|pax)\b/g, ' ');
  const b = lowB.match(/(?:under|below|less than|max(?:imum)?|upto|up to|within|budget(?: of)?|<)\s*(₹|rs\.?|inr|\$|usd|€|eur|£|gbp|aed|sgd)?\s*([\d][\d,]*(?:\.\d+)?)\s*(k|lakh|lakhs|l|thousand)?\s*(rupees|inr|usd|dollars|eur|euros|gbp|pounds)?/);
  if (b && (b[1] || b[3] || b[4] || parseFloat(b[2].replace(/,/g, '')) >= 100)) {
    let amt = parseFloat(b[2].replace(/,/g, ''));
    const mult = b[3]; if (mult === 'k' || mult === 'thousand') amt *= 1000; if (mult && mult.startsWith('l')) amt *= 100000;
    const sym = (b[1] || b[4] || '').replace('.', '');
    const cur = { '₹': 'INR', rs: 'INR', inr: 'INR', rupees: 'INR', $: 'USD', usd: 'USD', dollars: 'USD', '€': 'EUR', eur: 'EUR', euros: 'EUR', '£': 'GBP', gbp: 'GBP', pounds: 'GBP', aed: 'AED', sgd: 'SGD' }[sym] || 'INR';
    out.budget = { amount: Math.round(amt), currency: cur };
  }
  if (/\b(no|avoid|without|skip)\s+(overnight|red-?eye|night)\s*(layovers?|connections?|stops?)?/.test(low)) out.noOvernight = true;
  if (/\bbusiness\b/.test(low)) out.cabin = 'business'; else if (/premium economy/.test(low)) out.cabin = 'premium_economy'; else if (/\bfirst class\b/.test(low)) out.cabin = 'first';
  const px = low.match(/\b(\d+)\s*(?:adults?|people|persons|pax|passengers|of us)\b/); if (px) out.adults = Math.min(9, +px[1]);
  return out;
}

export async function parseQuery(settings, text) {
  const local = parseLocal(text);
  if (!settings.geminiKey) return local;
  const prompt = `You turn a flight search request into JSON. Today is ${iso(new Date())}.
Return only JSON with keys: origin (IATA airport or metro code, e.g. "BLR", "TYO", "LON"), destination (same), date ("YYYY-MM-DD" or null), month ("YYYY-MM" or null, use when only a month is given; pick the next future occurrence), maxStops (0,1,2 or null), budget ({"amount": number, "currency": "INR"|"USD"|"EUR"|"GBP"} or null), noOvernight (boolean), cabin ("economy"|"premium_economy"|"business"|"first"), adults (number).
Request: """${text.slice(0, 500)}"""`;
  try {
    const g = await gemini(settings, prompt, { json: true, temperature: 0 });
    const origin = resolvePlace(String(g.origin || '')) || local.origin;
    const dest = resolvePlace(String(g.destination || '')) || local.dest;
    return {
      origin, dest,
      date: /^\d{4}-\d{2}-\d{2}$/.test(g.date || '') ? g.date : local.date,
      month: /^\d{4}-\d{2}$/.test(g.month || '') ? g.month : (g.date ? null : local.month),
      maxStops: Number.isInteger(g.maxStops) ? g.maxStops : local.maxStops,
      budget: g.budget && g.budget.amount ? { amount: Math.round(g.budget.amount), currency: g.budget.currency || 'INR' } : local.budget,
      noOvernight: typeof g.noOvernight === 'boolean' ? g.noOvernight : local.noOvernight,
      cabin: g.cabin || local.cabin, adults: g.adults || local.adults, by: 'gemini',
    };
  } catch (e) {
    return { ...local, geminiError: e.message };
  }
}

export const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MONTH_NAMES[m - 1]} ${y}`; };
export function whenLabel(q) {
  if (q.date) return new Date(q.date + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  if (q.month) return monthLabel(q.month);
  return 'Any date';
}
// A concrete date to search when only a month was given (the 15th) or nothing at all (3 weeks out).
export function searchDate(q) {
  if (q.date) return q.date;
  if (q.month) return `${q.month}-15`;
  return iso(new Date(Date.now() + 21 * 864e5));
}

export function deepLinks(q) {
  const o = q.origin, d = q.dest;
  if (!o || !d) return null;
  const date = searchDate(q);
  const stopTxt = q.maxStops === 0 ? ' nonstop' : q.maxStops === 1 ? ' with at most 1 stop' : '';
  const when = q.date ? `on ${q.date}` : q.month ? `in ${monthLabel(q.month)}` : '';
  const cabin = q.cabin && q.cabin !== 'economy' ? ` ${q.cabin.replace('_', ' ')}` : '';
  const gq = `Flights from ${o.code} to ${d.code} ${when} one way${stopTxt}${cabin} for ${q.adults || 1} adult${(q.adults || 1) > 1 ? 's' : ''}`;
  const google = `https://www.google.com/travel/flights?q=${encodeURIComponent(gq)}&curr=INR&hl=en-IN&gl=IN`;
  const ymd = q.date ? date.slice(2).replace(/-/g, '') : (q.month ? q.month.slice(2).replace('-', '') : date.slice(2).replace(/-/g, ''));
  const stopsParam = q.maxStops === 0 ? '&stops=!oneStop,!twoPlusStops' : q.maxStops === 1 ? '&stops=!twoPlusStops' : '';
  const cabinParam = { economy: 'economy', premium_economy: 'premiumeconomy', business: 'business', first: 'first' }[q.cabin || 'economy'];
  const sky = `https://www.skyscanner.co.in/transport/flights/${o.sky}/${d.sky}/${ymd}/?adultsv2=${q.adults || 1}&cabinclass=${cabinParam}&rtn=0${stopsParam}`;
  return { google, skyscanner: sky };
}

const HUBS = [['SIN', 'SQ'], ['HKG', 'CX'], ['BKK', 'TG'], ['KUL', 'MH'], ['DXB', 'EK'], ['DOH', 'QR'], ['AUH', 'EY'], ['IST', 'TK'], ['FRA', 'LH'], ['MUC', 'LH'], ['LHR', 'BA'], ['CDG', 'AF'], ['AMS', 'KL'], ['ZRH', 'LX'], ['ICN', 'KE'], ['DEL', 'AI'], ['BOM', 'AI'], ['MCT', 'WY'], ['CMB', 'UL'], ['PVG', 'MU'], ['HEL', 'AY']];
const DOMESTIC = ['6E', 'AI', 'QP', 'IX', 'SG'];
const SEASON = [1.0, 0.92, 0.95, 1.02, 1.12, 1.08, 0.98, 0.95, 0.93, 1.0, 1.06, 1.24];

/** Offline estimates: plausible routings with clearly-labelled estimated fares and times. */
export function estimate(q) {
  const o = BY_IATA[q.origin.airports[0]], dAll = q.dest.airports.map((x) => BY_IATA[x]).filter(Boolean);
  const d = dAll[0];
  if (!o || !d) return [];
  const D = distanceKm(o, d);
  const dateStr = searchDate(q);
  const mon = +dateStr.slice(5, 7) - 1;
  const r = rnd(hash(`${o.iata}${d.iata}${dateStr}`));
  const cabinX = { economy: 1, premium_economy: 1.7, business: 3.4, first: 5.5 }[q.cabin || 'economy'];
  const domestic = o.country === 'IN' && d.country === 'IN';
  const opts = [];
  const mk = (legs, carrier, layovers, depHourIn) => {
    const flyMin = legs.reduce((s, [a, b]) => s + 28 + (distanceKm(a, b) / 830) * 60, 0);
    const lay = layovers.reduce((s, x) => s + x, 0);
    const km = legs.reduce((s, [a, b]) => s + distanceKm(a, b), 0);
    const base = domestic ? 1600 + 3.9 * km : 4200 + 5.0 * km * (1 + 0.12 * (legs.length - 1));
    const price = Math.round(base * SEASON[mon] * cabinX * (0.86 + r() * 0.3) / 100) * 100;
    const depHour = depHourIn ?? [1.2, 6.2, 7.4, 8.7, 9.9, 11.5, 13.4, 14.8, 16.3, 19.1, 21.8][Math.floor(r() * 11)];
    // An overnight layover: long, or sitting in the hub between 1 AM and 5 AM origin time.
    // Overnight layover: 6h+ on the ground, or any time between 1 AM and 5 AM at the hub (hub local time).
    let overnight = false; let tcur = depHour * 60;
    const oOff = tzOffsetMin(o.tz);
    legs.forEach(([a, b], i) => {
      tcur += 28 + (distanceKm(a, b) / 830) * 60;
      if (!layovers[i]) return;
      const L = layovers[i], hubT = (((tcur - oOff + tzOffsetMin(b.tz)) % 1440) + 1440) % 1440;
      if (L >= 360 || [0, 1440].some((k) => hubT < 300 + k && hubT + L > 60 + k)) overnight = true;
      tcur += L;
    });
    const o2 = { carrier, path: [legs[0][0].iata, ...legs.map(([, b]) => b.iata)], stops: legs.length - 1, minutes: Math.round(flyMin + lay), layovers, overnight, price, depHour, estimated: true };
    opts.push(o2);
    return o2;
  };
  if (D < 3200 || domestic) {
    const cs = domestic ? DOMESTIC : ['EK', 'SQ', 'AI', '6E'];
    cs.slice(0, 3).forEach((c) => mk([[o, d]], c, []));
  }
  const hubs = HUBS.map(([h, c]) => [BY_IATA[h], c]).filter(([h]) => h && h.iata !== o.iata && !dAll.some((x) => x.iata === h.iata))
    .map(([h, c]) => [h, c, (distanceKm(o, h) + distanceKm(h, d)) / D]).filter(([, , k]) => k < (D < 2000 ? 1.15 : 1.32)).sort((a, b) => a[2] - b[2]).slice(0, 5);
  hubs.forEach(([h, c], i) => {
    const dest = dAll[i % dAll.length];
    const lay = Math.round(70 + r() * (r() < 0.2 ? 560 : 170));
    const first = mk([[o, h], [h, dest]], c, [lay]);
    // A carrier usually runs more than one bank of connections a day; offer a second timing when the first sits overnight.
    if (first.overnight && i < 3) {
      const alt = mk([[o, h], [h, dest]], c, [Math.round(75 + r() * 110)], (first.depHour + 9 + Math.floor(r() * 4)) % 24);
      if (alt.overnight) opts.pop();
    }
  });
  return opts;
}

export function applyFilters(q, opts) {
  const lim = q.budget ? q.budget.amount * (FX[q.budget.currency] || 1) : null;
  const out = opts.map((x) => {
    const why = [];
    if (q.maxStops != null && x.stops > q.maxStops) why.push(`${x.stops} stop${x.stops > 1 ? 's' : ''}`);
    if (lim && x.price > lim) why.push('over budget');
    if (q.noOvernight && x.overnight) why.push('overnight layover');
    return { ...x, tag: undefined, filteredOut: why.length ? why.join(', ') : null };
  });
  const ok = out.filter((x) => !x.filteredOut);
  if (ok.length) {
    const cheapest = ok.reduce((a, b) => (b.price < a.price ? b : a));
    const fastest = ok.reduce((a, b) => (b.minutes < a.minutes ? b : a));
    const score = (x) => x.price + x.minutes * 10 + (x.overnight ? 6000 : 0);
    const best = ok.reduce((a, b) => (score(b) < score(a) ? b : a));
    best.tag = 'Best balance'; if (!fastest.tag) fastest.tag = 'Fastest'; if (!cheapest.tag) cheapest.tag = 'Cheapest';
  }
  return out.sort((a, b) => (!!a.filteredOut - !!b.filteredOut) || (a.tag === 'Best balance' ? -1 : b.tag === 'Best balance' ? 1 : a.price - b.price));
}

// Live fares through SerpApi's Google Flights engine. SerpApi blocks browser calls (no CORS), so the website needs a proxy.
// Each search uses one of the free plan's 250 a month, so answers are kept for 6 hours.
export const canLiveFares = (settings) => !!settings.serpapiKey && (isNative() || !!(settings.proxyUrl || '').trim());
export async function serpRaw(settings, q, { useCache = true } = {}) {
  const target = serpUrl(q, settings.serpapiKey);
  const ck = `serp:${target.replace(/&api_key=[^&]*/, '')}`;
  const hit = useCache ? cacheGet(ck) : null;
  if (hit) return hit.value;
  const p = isNative() ? '' : (settings.proxyUrl || '').trim(); // the Android app calls SerpApi directly
  const url = p ? (p.includes('{url}') ? p.replace('{url}', encodeURIComponent(target)) : p + encodeURIComponent(target)) : target;
  let res;
  try { res = await fetch(url); } catch { throw new Error(isNative() ? 'SerpApi could not be reached. Check your connection.' : p ? 'The proxy could not be reached.' : 'SerpApi blocks requests from web pages (no CORS). Add a proxy URL in Settings, or use the Android app.'); }
  countCall('serpapi');
  if (!res.ok) throw new Error(`SerpApi error ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  const slim = { best_flights: data.best_flights || [], other_flights: data.other_flights || [] };
  cacheSet(ck, slim, 6 * 3600e3);
  return slim;
}
export async function serpFares(settings, q) {
  const data = await serpRaw(settings, q);
  const all = [...(data.best_flights || []), ...(data.other_flights || [])];
  return all.slice(0, 12).map((it) => ({
    carrier: it.flights?.[0]?.flight_number?.split(' ')[0] || '', carrierName: it.flights?.[0]?.airline,
    path: [it.flights?.[0]?.departure_airport?.id, ...(it.flights || []).map((f) => f.arrival_airport?.id)],
    stops: (it.flights?.length || 1) - 1, minutes: it.total_duration, layovers: (it.layovers || []).map((l) => l.duration),
    overnight: (it.layovers || []).some((l) => l.overnight), price: it.price, depText: it.flights?.[0]?.departure_airport?.time, estimated: false,
  })).filter((x) => x.price);
}

export const fmtMoney = (inr, cur = 'INR') => {
  const v = inr / (FX[cur] || 1);
  return new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(v);
};
export { AIRPORTS };
