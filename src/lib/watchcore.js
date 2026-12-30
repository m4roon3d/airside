// Pure helpers shared by the app and the Android background runner.
// No imports, no DOM, no Intl: scripts/build-runner.mjs copies this file into the runner,
// which runs in a small JavaScript engine outside the web view.

export const MIN = 60000;
export const HOUR = 60 * MIN;

/* ---------------- Budgets ---------------- */
// Free tiers: SerpApi 250 searches a month. AeroDataBox's Basic plan is counted in units, and a
// lookup uses a few, so airside counts lookups against a budget you can change in Settings.
export const LIMITS = { serpapi: 250, aerodatabox: 150, aviationstack: 100 };
export const SERP_RESERVE = 50; // searches kept back for your own Fare Scout searches

export function monthKey(now) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
export function usedThisMonth(usage, api, now) {
  if (!usage || usage.month !== monthKey(now)) return 0;
  return (usage.counts && usage.counts[api]) || 0;
}
export function bumpUsage(usage, api, now) {
  const m = monthKey(now);
  const u = usage && usage.month === m ? { month: m, counts: { ...usage.counts } } : { month: m, counts: {} };
  u.counts[api] = (u.counts[api] || 0) + 1;
  return u;
}
export function mergeUsage(a, b) {
  if (!a || !a.month) return b || null;
  if (!b || !b.month) return a;
  if (a.month !== b.month) return a.month > b.month ? a : b;
  const counts = { ...a.counts };
  for (const k of Object.keys(b.counts || {})) counts[k] = Math.max(counts[k] || 0, b.counts[k]);
  return { month: a.month, counts };
}
/** Can automatic checks spend one more call on this API? */
export function autoAllowed(usage, api, limits, now) {
  const lim = (limits && limits[api]) || LIMITS[api];
  const used = usedThisMonth(usage, api, now);
  return api === 'serpapi' ? used < lim - SERP_RESERVE : used < lim;
}

/* ---------------- Formatting without Intl ---------------- */
export function fmtDelay(min) {
  const m = Math.round(Math.abs(min));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}
export function addMinHHMM(hhmm, add) {
  if (!hhmm || !/^\d\d:\d\d$/.test(hhmm)) return '';
  const t = ((+hhmm.slice(0, 2) * 60 + +hhmm.slice(3) + add) % 1440 + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
export function inr(n) {
  const s = String(Math.round(n));
  if (s.length <= 3) return `₹${s}`;
  const last = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `₹${rest},${last}`;
}
const hhmmOf = (local) => (local ? (String(local).match(/[T ](\d\d:\d\d)/) || [])[1] || '' : '');
const utcMs = (s) => (s ? Date.parse(String(s).replace(' ', 'T').replace(/Z?$/, 'Z')) || null : null);

/* ---------------- Flight snapshots ---------------- */
export const STATUS_MAP = { Expected: 'Scheduled', EnRoute: 'In air', Departed: 'In air', Approaching: 'In air', Landed: 'Landed', Arrived: 'Landed', Canceled: 'Cancelled', CanceledUncertain: 'Cancelled', Delayed: 'Delayed', Boarding: 'Boarding', GateClosed: 'Gate closed', CheckIn: 'Check-in', Diverted: 'Diverted', Unknown: 'Unknown' };

/** A compact, serialisable picture of a flight that alerts compare between checks. */
export function snapFromAdb(x) {
  const d = x.departure || {}, a = x.arrival || {};
  return {
    status: STATUS_MAP[x.status] || x.status || 'Unknown',
    depIata: (d.airport && d.airport.iata) || '', arrIata: (a.airport && a.airport.iata) || '',
    arrCity: (a.airport && (a.airport.municipalityName || a.airport.shortName || a.airport.name)) || '',
    depSched: utcMs(d.scheduledTime && d.scheduledTime.utc), depEst: utcMs((d.revisedTime && d.revisedTime.utc) || (d.scheduledTime && d.scheduledTime.utc)), depAct: utcMs(d.runwayTime && d.runwayTime.utc),
    arrSched: utcMs(a.scheduledTime && a.scheduledTime.utc), arrEst: utcMs((a.revisedTime && a.revisedTime.utc) || (a.scheduledTime && a.scheduledTime.utc)), arrAct: utcMs(a.runwayTime && a.runwayTime.utc),
    depSchedL: hhmmOf(d.scheduledTime && d.scheduledTime.local), depEstL: hhmmOf((d.revisedTime && d.revisedTime.local) || (d.scheduledTime && d.scheduledTime.local)),
    depActL: hhmmOf(d.runwayTime && d.runwayTime.local), arrEstL: hhmmOf((a.revisedTime && a.revisedTime.local) || (a.scheduledTime && a.scheduledTime.local)), arrActL: hhmmOf(a.runwayTime && a.runwayTime.local),
    depGate: d.gate || '', depTerm: d.terminal || '', arrTerm: a.terminal || '', arrBelt: a.baggageBelt || '',
    model: (x.aircraft && x.aircraft.model) || '', reg: (x.aircraft && x.aircraft.reg) || '',
  };
}

export const depDelayOf = (s) => (s && s.depSched ? Math.round(((s.depAct || s.depEst || s.depSched) - s.depSched) / MIN) : 0);
const isWide = (model) => /(A33|A34|A35|A38|330|340|350|380|747|767|777|787|B74|B76|B77|B78)/i.test(model || '');
export const boardingLeadMin = (s) => (isWide(s.model) ? 50 : 40);
export function boardingAt(s) {
  const dep = s.depEst || s.depSched;
  return dep ? dep - boardingLeadMin(s) * MIN : null;
}
const isDone = (st) => /cancel|landed|arrived|divert/i.test(st || '');
const inAir = (st) => /in air|departed|en ?route|approach/i.test(st || '');

/** Alerts worth sending when a flight moves from `prev` to `cur`. Each is { kind, title, body }. */
export function diffSnaps(prev, cur, label) {
  if (!prev || !cur) return [];
  const out = [];
  const push = (kind, title, body) => out.push({ kind, title, body });
  if (/cancel/i.test(cur.status) && !/cancel/i.test(prev.status)) push('cancelled', `${label} is cancelled`, 'Check the airline\'s app or email for rebooking or a refund.');
  else if (/divert/i.test(cur.status) && !/divert/i.test(prev.status)) push('diverted', `${label} has been diverted`, 'The airline will share the new arrival plan.');
  if (/cancel/i.test(cur.status)) return out;

  const pd = depDelayOf(prev), cd = depDelayOf(cur);
  if (!cur.depAct && Math.abs(cd - pd) >= 15) {
    if (cd >= 15) push('delay', `${label} now leaves at ${cur.depEstL || 'a later time'}`, `${fmtDelay(cd)} late${cur.depSchedL ? `, scheduled ${cur.depSchedL}` : ''}.${cd > pd ? '' : ' The delay got shorter.'}`);
    else if (pd >= 15) push('delay', `${label} is back on time`, `Now leaving at ${cur.depEstL || cur.depSchedL}.`);
  }
  if (cur.depGate && cur.depGate !== prev.depGate) push('gate', prev.depGate ? `Gate change for ${label}: ${prev.depGate} → ${cur.depGate}` : `${label} leaves from gate ${cur.depGate}`, cur.depTerm ? `Terminal ${cur.depTerm}.` : '');
  if (cur.depTerm && prev.depTerm && cur.depTerm !== prev.depTerm) push('terminal', `Terminal change for ${label}: ${prev.depTerm} → ${cur.depTerm}`, '');
  if (/boarding/i.test(cur.status) && !/boarding/i.test(prev.status)) push('boarding', `${label} is boarding`, cur.depGate ? `Gate ${cur.depGate}${cur.depTerm ? `, terminal ${cur.depTerm}` : ''}.` : '');
  if (/gate closed/i.test(cur.status) && !/gate closed/i.test(prev.status)) push('gateclosed', `Gate closed for ${label}`, '');
  if (inAir(cur.status) && !inAir(prev.status) && !isDone(prev.status)) push('departed', `${label} took off`, cur.depActL ? `Off the ground at ${cur.depActL}${cur.arrEstL ? `, landing about ${cur.arrEstL}` : ''}.` : (cur.arrEstL ? `Landing about ${cur.arrEstL}.` : ''));
  if (/landed|arrived/i.test(cur.status) && !/landed|arrived/i.test(prev.status)) push('landed', `${label} landed${cur.arrCity ? ` in ${cur.arrCity}` : ''}`, [cur.arrActL && `At ${cur.arrActL}.`, cur.arrBelt && `Bags on belt ${cur.arrBelt}.`].filter(Boolean).join(' '));
  else if (cur.arrBelt && cur.arrBelt !== prev.arrBelt && /landed|arrived/i.test(cur.status)) push('belt', `Bags for ${label} on belt ${cur.arrBelt}`, '');
  return out;
}

/** When to look again. Fewer lookups far from departure, more around boarding; null means stop. */
export function nextCheckAt(s, now) {
  if (!s) return now;
  if (isDone(s.status)) return null;
  const dep = s.depAct || s.depEst || s.depSched, arr = s.arrAct || s.arrEst || s.arrSched;
  if (arr && now > arr + HOUR) return null;
  if (!dep) return now + 3 * HOUR;
  const toDep = dep - now;
  if (toDep > 24 * HOUR) return Math.min(dep - 24 * HOUR, now + 12 * HOUR);
  if (toDep > 6 * HOUR) return now + 3 * HOUR;
  if (toDep > HOUR) return now + 30 * MIN;
  if (toDep > -15 * MIN) return now + 15 * MIN;
  if (arr && arr - now > HOUR) return now + 30 * MIN;
  return now + 15 * MIN;
}
/** Rough count of lookups one followed flight costs from now until it lands. */
export function estimateLookups(s, now) {
  let n = 0, t = now;
  for (let i = 0; i < 200; i++) {
    const nx = nextCheckAt(s, t);
    if (nx == null) break;
    n++; t = Math.max(nx, t + 10 * MIN);
    const arr = s.arrEst || s.arrSched;
    if (arr && t > arr + 20 * MIN) break;
  }
  return n;
}

/* ---------------- Fares ---------------- */
export function serpUrl(q, key) {
  const date = q.date || (q.month ? `${q.month}-15` : null);
  const p = [
    ['engine', 'google_flights'], ['departure_id', q.origin.airports.join(',')], ['arrival_id', q.dest.airports.join(',')],
    ['outbound_date', date], ['type', '2'], ['currency', 'INR'], ['hl', 'en'], ['gl', 'in'], ['adults', String(q.adults || 1)],
    ['travel_class', String({ economy: 1, premium_economy: 2, business: 3, first: 4 }[q.cabin || 'economy'])],
    ['stops', String(q.maxStops === 0 ? 1 : q.maxStops === 1 ? 2 : q.maxStops === 2 ? 3 : 0)], ['api_key', key],
  ];
  return `https://serpapi.com/search.json?${p.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}
/** Cheapest option in a SerpApi Google Flights answer that fits the search's filters. */
export function cheapestFromSerp(data, q) {
  const all = [].concat(data.best_flights || [], data.other_flights || []);
  let best = null;
  for (const it of all) {
    const legs = it.flights || [];
    const stops = Math.max(0, legs.length - 1);
    if (!it.price) continue;
    if (q.maxStops != null && stops > q.maxStops) continue;
    if (q.noOvernight && (it.layovers || []).some((l) => l.overnight)) continue;
    if (!best || it.price < best.price) best = { price: it.price, carrier: (legs[0] && legs[0].airline) || '', stops, minutes: it.total_duration || 0 };
  }
  return best;
}
export const FARE_FREQ = { daily: 24 * HOUR, '2d': 48 * HOUR, weekly: 168 * HOUR };
/** The last day the watched trip can still be booked for; after it the watch stops. */
export function watchEndsAt(q) {
  if (q.date) return Date.parse(`${q.date}T00:00:00Z`);
  if (q.month) return Date.parse(`${q.month}-15T00:00:00Z`);
  return null;
}
export function fareNextCheck(w, now) {
  const end = watchEndsAt(w.q);
  if (end && now > end) return null;
  if (!w.lastCheck) return now;
  return w.lastCheck + (FARE_FREQ[w.freq] || FARE_FREQ.daily);
}
/** A price-drop alert, or null. Alerts on a 4% (and at least ₹300) fall from the last price you were told about, or on reaching your target. */
export function fareDrop(w, price) {
  if (!price) return null;
  const ref = w.notifiedPrice || w.baseline;
  const route = `${w.q.origin.code} → ${w.q.dest.code}`;
  if (w.target && price <= w.target && (!ref || ref > w.target)) { // only when the price crosses under your target
    return { kind: 'target', title: `${route} is down to ${inr(price)}`, body: `That's at or under your ${inr(w.target)} target${ref ? `, from ${inr(ref)}` : ''}.` };
  }
  if (ref && price <= ref * 0.96 && ref - price >= 300) {
    const pct = Math.round(((ref - price) / ref) * 100);
    return { kind: 'drop', title: `${route} fell to ${inr(price)}`, body: `Down ${inr(ref - price)} (${pct}%) since ${w.notifiedPrice ? 'the last alert' : 'you started watching'}.` };
  }
  return null;
}
export const notifId = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return Math.abs(h) % 2000000000; };
