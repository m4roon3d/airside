import { BY_IATA, AIRPORTS } from './airports.js';
import { airlineByIata, parseFlightNo } from './airlines.js';
import { distanceKm, zonedToDate } from './geo.js';
import { cacheGet, cacheSet } from './storage.js';
import { isNative } from './platform.js';

const TTL = 10 * 60 * 1000;

function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

const apInfo = (iata, extra = {}) => {
  const a = BY_IATA[iata];
  return { iata, name: a?.name || extra.name || iata, city: a?.city || extra.city || iata, country: a?.country || extra.country || '', tz: a?.tz || extra.tz || 'UTC', lat: a?.lat ?? extra.lat, lon: a?.lon ?? extra.lon };
};

// Demo flights chosen to show each rule set. [flight, from, to, sched local HH:MM, block min, dep delay, arr delay, dep T, gate, arr T, belt, aircraft, status override]
const DEMO = {
  'AI 505': ['BLR', 'DEL', '06:10', 170, 200, 201, 'T2', '14', 'T3', '7', 'A320neo · VT-EXH'],
  '6E 2134': ['BLR', 'DEL', '19:05', 165, 25, 18, 'T1', '22', 'T1', '3', 'A320neo · VT-IZK'],
  'BA 118': ['LHR', 'BLR', '21:40', 600, 250, 238, 'T5', 'B41', 'T2', '11', 'B787-9 · G-ZBKC'],
  'LH 754': ['FRA', 'BLR', '13:25', 590, 195, 190, 'T1', 'Z25', 'T2', '9', 'A350-900 · D-AIXP'],
  'AI 101': ['DEL', 'JFK', '02:00', 970, 425, 410, 'T3', '12', 'T4', '5', 'B777-300ER · VT-ALW'],
  'EK 565': ['DXB', 'BLR', '03:05', 245, 0, -6, 'T3', 'A6', 'T2', '6', 'A380 · A6-EVN'],
  'QP 1123': ['BOM', 'BLR', '11:35', 100, 0, 0, 'T1', '8', 'T1', '', 'B737-8 · VT-YAH', 'Cancelled'],
};
export const DEMO_SUGGESTIONS = ['AI 505', '6E 2134', 'BA 118', 'LH 754', 'AI 101', 'QP 1123'];

const DOM = ['BLR', 'DEL', 'BOM', 'MAA', 'HYD', 'CCU', 'COK', 'GOX', 'PNQ', 'AMD', 'JAI', 'LKO', 'GAU'];

function demoStatus(label, date, hint) {
  const fn = parseFlightNo(label);
  const key = fn?.label || label.toUpperCase();
  const h = hash(key + date);
  let row = DEMO[key];
  if (!row) {
    const al = fn?.iata || 'AI';
    let from = hint?.from, to = hint?.to;
    if (!from || !to || !BY_IATA[from] || !BY_IATA[to]) {
      const intlHubs = { EK: 'DXB', QR: 'DOH', EY: 'AUH', SQ: 'SIN', CX: 'HKG', BA: 'LHR', LH: 'FRA', AF: 'CDG', KL: 'AMS', TK: 'IST', TG: 'BKK', MH: 'KUL', UL: 'CMB' }[al];
      if (intlHubs) { const other = ['BLR', 'DEL', 'BOM', 'MAA', 'HYD'][h % 5]; [from, to] = h & 1 ? [intlHubs, other] : [other, intlHubs]; }
      else { from = DOM[h % DOM.length]; to = DOM[(h >>> 4) % DOM.length]; if (to === from) to = DOM[(DOM.indexOf(from) + 3) % DOM.length]; }
    }
    const km = distanceKm(BY_IATA[from], BY_IATA[to]);
    const block = Math.round(30 + (km / 800) * 60);
    const r = (h >>> 8) % 100;
    const delay = r < 55 ? (h >>> 3) % 12 : r < 82 ? 15 + ((h >>> 5) % 70) : 120 + ((h >>> 6) % 200);
    const hh = 5 + ((h >>> 10) % 18), mm = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55][(h >>> 2) % 12];
    row = [from, to, `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, block, delay, Math.max(-10, delay - 8 + ((h >>> 7) % 12)), `T${1 + (h % 2)}`, String(1 + ((h >>> 3) % 40)), `T${1 + ((h >>> 1) % 3)}`, String(1 + ((h >>> 4) % 12)), ['A320neo', 'A321neo', 'B737-8', 'ATR 72'][(h >>> 9) % 4]];
  }
  const [from, to, sched, block, dd, ad, dT, gate, aT, belt, ac, override] = row;
  const dep = apInfo(from), arr = apInfo(to);
  let sDep = zonedToDate(`${date}T${sched}`, dep.tz);
  // Opened from the radar: line the schedule up with where the aircraft is right now.
  if (!DEMO[key] && hint?.progress != null && Math.abs(Date.now() - sDep.getTime()) < 36 * 3600e3) {
    const actualDep = Date.now() - hint.progress * block * 60000;
    sDep = new Date(Math.round((actualDep - dd * 60000) / 300000) * 300000);
  }
  const sArr = new Date(sDep.getTime() + block * 60000);
  const eDep = new Date(sDep.getTime() + dd * 60000), eArr = new Date(sArr.getTime() + ad * 60000);
  const now = Date.now();
  let status = override || (now < eDep ? (dd >= 15 ? 'Delayed' : 'Scheduled') : now < eArr ? 'In air' : 'Landed');
  const al = airlineByIata(fn?.iata || key.split(' ')[0]);
  return norm({
    provider: 'demo', flightLabel: fn?.label || key, airlineIata: fn?.iata, airlineName: al?.name || fn?.iata || '', airlineColor: al?.color,
    aircraft: ac, status,
    dep: { ...dep, terminal: dT, gate, sched: sDep, est: status === 'Cancelled' ? null : eDep, actual: now >= eDep && status !== 'Cancelled' ? eDep : null },
    arr: { ...arr, terminal: aT, belt, sched: sArr, est: status === 'Cancelled' ? null : eArr, actual: now >= eArr && status !== 'Cancelled' ? eArr : null },
  });
}

function norm(f) {
  f.distanceKm = f.dep.lat != null && f.arr.lat != null ? distanceKm(f.dep, f.arr) : f.distanceKm || 0;
  f.blockMin = f.dep.sched && f.arr.sched ? Math.round((f.arr.sched - f.dep.sched) / 60000) : 0;
  const depBest = f.dep.actual || f.dep.est, arrBest = f.arr.actual || f.arr.est;
  f.depDelayMin = depBest && f.dep.sched ? Math.round((depBest - f.dep.sched) / 60000) : 0;
  f.arrDelayMin = arrBest && f.arr.sched ? Math.round((arrBest - f.arr.sched) / 60000) : f.depDelayMin;
  return f;
}

const toDate = (s) => (s ? new Date(String(s).replace(' ', 'T').replace(/Z?$/, 'Z')) : null);

async function aerodatabox(key, fn, date) {
  const url = `https://aerodatabox.p.rapidapi.com/flights/number/${encodeURIComponent(fn.iata + fn.number)}/${date}?withAircraftImage=false&withLocation=false&dateLocalRole=Departure`;
  const res = await fetch(url, { headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com' } });
  if (res.status === 204 || res.status === 404) throw new Error(`No flight ${fn.label} found on ${date}.`);
  if (res.status === 401 || res.status === 403) throw new Error('AeroDataBox refused the key. Check it in Settings, and that you subscribed to AeroDataBox on RapidAPI.');
  if (res.status === 429) throw new Error('AeroDataBox rate limit reached. Try again in a minute.');
  if (!res.ok) throw new Error(`AeroDataBox error ${res.status}`);
  const arr = await res.json();
  const x = Array.isArray(arr) ? arr[0] : arr;
  if (!x) throw new Error(`No flight ${fn.label} found on ${date}.`);
  const side = (s) => {
    const ap = s.airport || {};
    const base = apInfo(ap.iata || '', { name: ap.name, city: ap.municipalityName || ap.shortName, country: ap.countryCode, tz: ap.timeZone, lat: ap.location?.lat, lon: ap.location?.lon });
    const sched = toDate(s.scheduledTime?.utc), rev = toDate(s.revisedTime?.utc), runway = toDate(s.runwayTime?.utc);
    return { ...base, terminal: s.terminal || '', gate: s.gate || '', belt: s.baggageBelt || '', sched, est: rev || sched, actual: runway };
  };
  const statusMap = { Expected: 'Scheduled', EnRoute: 'In air', Departed: 'In air', Approaching: 'In air', Landed: 'Landed', Arrived: 'Landed', Canceled: 'Cancelled', CanceledUncertain: 'Cancelled', Delayed: 'Delayed', Boarding: 'Boarding', GateClosed: 'Gate closed', CheckIn: 'Check-in', Diverted: 'Diverted', Unknown: 'Unknown' };
  const al = airlineByIata(x.airline?.iata || fn.iata);
  return norm({
    provider: 'AeroDataBox', flightLabel: fn.label, airlineIata: x.airline?.iata || fn.iata, airlineName: x.airline?.name || al?.name, airlineColor: al?.color,
    aircraft: [x.aircraft?.model, x.aircraft?.reg].filter(Boolean).join(' · '), status: statusMap[x.status] || x.status || 'Unknown',
    dep: side(x.departure || {}), arr: side(x.arrival || {}), distanceKm: x.greatCircleDistance?.km,
  });
}

async function aviationstack(key, fn, date) {
  // The free plan is http-only, which browsers block on https pages. Try https and explain if it fails.
  // In the Android app plain http is allowed for this one host, so the free plan works there.
  const url = `${isNative() ? 'http' : 'https'}://api.aviationstack.com/v1/flights?access_key=${encodeURIComponent(key)}&flight_iata=${encodeURIComponent(fn.iata + fn.number)}`;
  let res;
  try { res = await fetch(url); } catch { throw new Error('AviationStack could not be reached over https. Its free plan only allows http, which browsers block here. Use AeroDataBox or a paid AviationStack plan.'); }
  const data = await res.json();
  if (data.error) throw new Error(data.error.code === 'https_access_restricted' ? 'Your AviationStack plan does not allow https, so browsers block it. Use AeroDataBox or upgrade the plan.' : data.error.message || 'AviationStack error');
  const list = data.data || [];
  const x = list.find((d) => d.flight_date === date) || list[0];
  if (!x) throw new Error(`No flight ${fn.label} found.`);
  // AviationStack labels local times with +00:00, so read them as local time at each airport.
  const loc = (s, tz) => (s ? zonedToDate(s.slice(0, 16), tz) : null);
  const side = (s, isArr) => {
    const base = apInfo(s.iata, { name: s.airport, city: s.airport, tz: s.timezone });
    return { ...base, terminal: s.terminal || '', gate: s.gate || '', belt: isArr ? s.baggage || '' : '', sched: loc(s.scheduled, base.tz), est: loc(s.estimated, base.tz) || loc(s.scheduled, base.tz), actual: loc(s.actual, base.tz) };
  };
  const statusMap = { scheduled: 'Scheduled', active: 'In air', landed: 'Landed', cancelled: 'Cancelled', incident: 'Incident', diverted: 'Diverted' };
  const al = airlineByIata(x.airline?.iata || fn.iata);
  return norm({
    provider: 'AviationStack', flightLabel: fn.label, airlineIata: x.airline?.iata || fn.iata, airlineName: x.airline?.name || al?.name, airlineColor: al?.color,
    aircraft: [x.aircraft?.iata, x.aircraft?.registration].filter(Boolean).join(' · '), status: statusMap[x.flight_status] || x.flight_status,
    dep: side(x.departure || {}), arr: side(x.arrival || {}, true),
  });
}

function revive(f) {
  for (const s of [f.dep, f.arr]) for (const k of ['sched', 'est', 'actual']) s[k] = s[k] ? new Date(s[k]) : null;
  return f;
}

/** Returns { flight, cachedAt, note } */
export async function getStatus(settings, query, date, hint) {
  const fn = parseFlightNo(query);
  if (!fn) throw new Error('Enter a flight number like AI 505, 6E 2134 or BA 118.');
  const provider = settings.statusProvider === 'aviationstack' ? 'aviationstack' : 'aerodatabox';
  const key = provider === 'aviationstack' ? settings.aviationstackKey : settings.aerodataboxKey;
  if (!key) return { flight: demoStatus(fn.label, date, hint), cachedAt: null, demo: true };
  const ck = `status:${provider}:${fn.iata}${fn.number}:${date}`;
  const hit = cacheGet(ck);
  if (hit) return { flight: revive(hit.value), cachedAt: hit.at };
  try {
    const flight = provider === 'aviationstack' ? await aviationstack(key, fn, date) : await aerodatabox(key, fn, date);
    cacheSet(ck, flight, TTL);
    return { flight, cachedAt: Date.now() };
  } catch (e) {
    if (e.name === 'TypeError') e.message = `${provider === 'aviationstack' ? 'AviationStack' : 'AeroDataBox'} could not be reached from this page (network or CORS).`;
    throw e;
  }
}
export { AIRPORTS };
