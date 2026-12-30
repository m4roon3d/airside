// Airport boards: departures, arrivals, how late things are running, and the weather right now.
import { BY_IATA } from './airports.js';
import { airlineByIata } from './airlines.js';
import { tzOffsetMin, zonedToDate } from './geo.js';
import { cacheGet, cacheSet } from './storage.js';
import { countCall } from './watchstore.js';
import { isNative } from './platform.js';
import { MIN, HOUR } from './watchcore.js';

const TTL = 10 * MIN;
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

/* ---------------- Demo board ---------------- */
const IN_DOM = ['DEL', 'BOM', 'MAA', 'HYD', 'CCU', 'COK', 'GOX', 'PNQ', 'AMD', 'JAI', 'LKO', 'GAU', 'TRV', 'IXC', 'PAT', 'BBI', 'IXE', 'CJB', 'NAG', 'VNS', 'BLR', 'IXB', 'SXR', 'ATQ'];
const IN_INTL = { DXB: 'EK', DOH: 'QR', AUH: 'EY', SIN: 'SQ', KUL: 'MH', BKK: 'TG', CMB: 'UL', MLE: 'AI', SHJ: 'G9', MCT: 'WY', LHR: 'BA', FRA: 'LH', CDG: 'AF', AMS: 'KL', HKG: 'CX', SFO: 'AI', JED: 'SV' };
const WORLD = ['LHR', 'CDG', 'FRA', 'AMS', 'IST', 'DXB', 'DOH', 'SIN', 'HKG', 'NRT', 'ICN', 'JFK', 'LAX', 'BKK', 'KUL', 'DEL', 'BOM', 'BLR', 'SYD', 'ZRH', 'MAD', 'FCO', 'ORD', 'YYZ'];
const HUB_AL = { LHR: 'BA', CDG: 'AF', FRA: 'LH', AMS: 'KL', IST: 'TK', DXB: 'EK', DOH: 'QR', SIN: 'SQ', HKG: 'CX', NRT: 'JL', ICN: 'KE', JFK: 'DL', LAX: 'UA', BKK: 'TG', KUL: 'MH', DEL: 'AI', BOM: 'AI', BLR: 'AI', SYD: 'QF', ZRH: 'LX', MAD: 'IB', FCO: 'AZ', ORD: 'AA', YYZ: 'AC', AUH: 'EY' };
const DOM_AL = ['6E', '6E', '6E', '6E', '6E', 'AI', 'AI', 'AI', 'QP', 'QP', 'IX', 'SG'];
const BUSY = { DEL: 0.85, BOM: 0.8, BLR: 0.78, DXB: 0.85, LHR: 0.85, SIN: 0.75, HYD: 0.6, MAA: 0.6, CCU: 0.5, DOH: 0.65, FRA: 0.7, CDG: 0.7, AMS: 0.65, IST: 0.7, JFK: 0.7, HKG: 0.6 };

export function demoBoard(iata, now = Date.now()) {
  const ap = BY_IATA[iata];
  const indian = ap?.country === 'IN';
  const p = BUSY[iata] ?? (indian ? 0.35 : 0.4);
  const out = { departures: [], arrivals: [] };
  const slot0 = Math.floor((now - 2 * HOUR) / (5 * MIN)), slot1 = Math.floor((now + 11 * HOUR) / (5 * MIN));
  for (let s = slot0; s <= slot1; s++) {
    for (const dir of ['D', 'A']) {
      const h = hash(`${iata}${s}${dir}`);
      if ((h % 1000) / 1000 > p) continue;
      let other, al;
      if (indian) {
        if (h % 100 < 74) { other = IN_DOM[(h >>> 7) % IN_DOM.length]; al = DOM_AL[(h >>> 11) % DOM_AL.length]; }
        else { const ks = Object.keys(IN_INTL); other = ks[(h >>> 7) % ks.length]; al = (h >>> 13) % 3 === 0 ? (other === 'DXB' || other === 'SIN' ? '6E' : 'AI') : IN_INTL[other]; }
      } else { other = WORLD[(h >>> 7) % WORLD.length]; al = (h >>> 13) % 2 ? HUB_AL[iata] || HUB_AL[other] || 'EK' : HUB_AL[other] || HUB_AL[iata] || 'EK'; }
      if (other === iata) other = indian ? 'DEL' : 'DXB';
      if (other === iata) other = 'BOM';
      const num = al === '6E' ? 100 + ((h >>> 5) % 6800) : al === 'AI' ? 100 + ((h >>> 5) % 2800) : 1 + ((h >>> 5) % 980);
      const sched = s * 5 * MIN;
      const r = (h >>> 17) % 100;
      const cancelled = r < 2;
      const delay = r < 64 ? (h >>> 3) % 10 : r < 67 ? 10 + ((h >>> 4) % 5) : r < 90 ? 15 + ((h >>> 5) % 45) : 60 + ((h >>> 6) % 130);
      const est = sched + delay * MIN;
      const intl = BY_IATA[other]?.country !== ap?.country;
      const term = !ap ? '' : iata === 'BLR' ? (intl || ['AI', 'IX'].includes(al) ? 'T2' : 'T1') : indian && ['DEL', 'BOM', 'HYD', 'MAA', 'CCU'].includes(iata) ? `T${intl ? (iata === 'DEL' ? 3 : 2) : 1 + ((h >>> 9) % 2)}` : !indian ? `T${1 + ((h >>> 9) % 3)}` : '';
      const row = { flight: `${al} ${num}`, airlineIata: al, other: { iata: other, city: BY_IATA[other]?.city || other }, sched, est: cancelled ? null : est, actual: null, terminal: term, gate: '', belt: '', status: '', delayMin: cancelled ? 0 : delay, cancelled };
      if (dir === 'D') {
        row.gate = String(1 + ((h >>> 21) % (indian ? 32 : 60)));
        row.status = cancelled ? 'Cancelled' : now >= est + 2 * MIN ? 'Departed' : now >= est - 15 * MIN ? 'Gate closed' : now >= est - 45 * MIN ? 'Boarding' : delay >= 15 ? 'Delayed' : now >= sched - 150 * MIN ? 'Check-in' : 'Scheduled';
        if (row.status === 'Departed') row.actual = est + ((h >>> 23) % 6) * MIN;
        out.departures.push(row);
      } else {
        row.status = cancelled ? 'Cancelled' : now >= est + 15 * MIN ? 'Arrived' : now >= est ? 'Landed' : now >= est - 25 * MIN ? 'Approaching' : delay >= 15 ? 'Delayed' : 'Expected';
        if (/Landed|Arrived/.test(row.status)) { row.actual = est; row.belt = String(1 + ((h >>> 21) % 12)); }
        out.arrivals.push(row);
      }
    }
  }
  return out;
}

/* ---------------- Live boards ---------------- */
const BOARD_STATUS = { Expected: 'Expected', CheckIn: 'Check-in', Boarding: 'Boarding', GateClosed: 'Gate closed', Departed: 'Departed', EnRoute: 'En route', Approaching: 'Approaching', Arrived: 'Arrived', Landed: 'Landed', Delayed: 'Delayed', Canceled: 'Cancelled', CanceledUncertain: 'Cancelled', Diverted: 'Diverted', Unknown: '' };
const utc = (s) => (s ? Date.parse(String(s).replace(' ', 'T').replace(/Z?$/, 'Z')) : null);
const localStr = (ms, tz) => new Date(ms + tzOffsetMin(tz, new Date(ms)) * MIN).toISOString().slice(0, 16);

function rowFromAdb(x, dir) {
  const mv = x.movement || (dir === 'D' ? x.departure : x.arrival) || {};
  const otherAp = x.movement?.airport || (dir === 'D' ? x.arrival?.airport : x.departure?.airport) || {};
  const sched = utc(mv.scheduledTime?.utc), est = utc(mv.revisedTime?.utc) || sched, actual = utc(mv.runwayTime?.utc);
  const al = x.airline?.iata || (x.number || '').split(' ')[0];
  const status = BOARD_STATUS[x.status] ?? x.status ?? '';
  const best = actual || est;
  return {
    flight: x.number || '', airlineIata: al, airlineName: x.airline?.name, other: { iata: otherAp.iata || otherAp.icao || '', city: otherAp.municipalityName || otherAp.shortName || otherAp.name || otherAp.iata || '' },
    sched, est, actual, terminal: mv.terminal || '', gate: mv.gate || '', belt: mv.baggageBelt || '', status, cancelled: /cancel/i.test(status),
    delayMin: best && sched ? Math.round((best - sched) / MIN) : 0, aircraft: x.aircraft?.model || '',
  };
}
async function adbBoard(key, iata, tz, now) {
  const from = localStr(now - HOUR, tz), to = localStr(now + 11 * HOUR, tz);
  const url = `https://aerodatabox.p.rapidapi.com/flights/airports/iata/${iata}/${from}/${to}?withLeg=false&direction=Both&withCancelled=true&withCodeshared=false&withCargo=false&withPrivate=false&withLocation=false`;
  const res = await fetch(url, { headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com' } });
  countCall('aerodatabox');
  if (res.status === 401 || res.status === 403) throw new Error('AeroDataBox refused the key. Check it in Settings.');
  if (res.status === 429) throw new Error('AeroDataBox rate limit reached. Try again in a minute.');
  if (res.status === 204) return { departures: [], arrivals: [] };
  if (!res.ok) throw new Error(`AeroDataBox error ${res.status}`);
  const j = await res.json();
  return { departures: (j.departures || []).map((x) => rowFromAdb(x, 'D')), arrivals: (j.arrivals || []).map((x) => rowFromAdb(x, 'A')) };
}
async function avsBoard(key, iata, tz, now) {
  const base = `${isNative() ? 'http' : 'https'}://api.aviationstack.com/v1/flights?access_key=${encodeURIComponent(key)}&limit=100`;
  const loc = (s, z) => (s ? zonedToDate(s.slice(0, 16), z).getTime() : null);
  const map = { scheduled: 'Scheduled', active: 'En route', landed: 'Landed', cancelled: 'Cancelled', incident: 'Incident', diverted: 'Diverted' };
  const get = async (param, dir) => {
    let res;
    try { res = await fetch(`${base}&${param}=${iata}`); countCall('aviationstack'); } catch { throw new Error('AviationStack could not be reached. Its free plan is http-only, which browsers block here.'); }
    const d = await res.json();
    if (d.error) throw new Error(d.error.message || 'AviationStack error');
    return (d.data || []).map((x) => {
      const mv = dir === 'D' ? x.departure : x.arrival, ot = dir === 'D' ? x.arrival : x.departure;
      const sched = loc(mv.scheduled, mv.timezone || tz), est = loc(mv.estimated, mv.timezone || tz) || sched, actual = loc(mv.actual, mv.timezone || tz);
      return { flight: `${x.airline?.iata || ''} ${x.flight?.number || ''}`.trim(), airlineIata: x.airline?.iata, airlineName: x.airline?.name, other: { iata: ot.iata, city: BY_IATA[ot.iata]?.city || ot.airport || ot.iata },
        sched, est, actual, terminal: mv.terminal || '', gate: mv.gate || '', belt: mv.baggage || '', status: map[x.flight_status] || '', cancelled: x.flight_status === 'cancelled',
        delayMin: (actual || est) && sched ? Math.round(((actual || est) - sched) / MIN) : 0 };
    }).filter((r) => r.sched && r.sched > now - 2 * HOUR && r.sched < now + 12 * HOUR);
  };
  const [departures, arrivals] = await Promise.all([get('dep_iata', 'D'), get('arr_iata', 'A')]);
  return { departures, arrivals };
}

const revive = (b) => b; // rows already store numbers
export async function getBoard(settings, iata, { force = false } = {}) {
  const ap = BY_IATA[iata];
  const tz = ap?.tz || 'UTC';
  const provider = settings.statusProvider === 'aviationstack' ? 'aviationstack' : 'aerodatabox';
  const key = provider === 'aviationstack' ? settings.aviationstackKey : settings.aerodataboxKey;
  const now = Date.now();
  if (!key) return { ...demoBoard(iata, now), demo: true, provider: 'Demo', at: now };
  const ck = `board:${provider}:${iata}`;
  const hit = !force && cacheGet(ck);
  if (hit) return { ...revive(hit.value), at: hit.at, provider: provider === 'aviationstack' ? 'AviationStack' : 'AeroDataBox' };
  try {
    const b = provider === 'aviationstack' ? await avsBoard(key, iata, tz, now) : await adbBoard(key, iata, tz, now);
    b.departures.sort((a, c) => a.sched - c.sched); b.arrivals.sort((a, c) => a.sched - c.sched);
    cacheSet(ck, b, TTL);
    return { ...b, at: now, provider: provider === 'aviationstack' ? 'AviationStack' : 'AeroDataBox' };
  } catch (e) {
    if (e.name === 'TypeError') e.message = 'The board could not be reached from this page (network or CORS).';
    throw e;
  }
}

/** How late things are running: rows from 2 hours ago to 1 hour ahead. */
export function boardStats(rows, now = Date.now()) {
  const win = rows.filter((r) => r.sched >= now - 2 * HOUR && r.sched <= now + HOUR);
  const flying = win.filter((r) => !r.cancelled);
  const delays = flying.map((r) => Math.max(0, r.delayMin || 0));
  const onTime = delays.filter((d) => d < 15).length;
  const avg = delays.length ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length) : 0;
  const level = !flying.length ? 'No data' : avg < 10 ? 'Low' : avg < 30 ? 'Moderate' : 'High';
  return { total: win.length, onTimePct: flying.length ? Math.round((onTime / flying.length) * 100) : null, avgDelay: avg, cancelled: win.length - flying.length, delayed: flying.length - onTime, level };
}

/* ---------------- Weather ---------------- */
const WMO = [[0, 'Clear'], [1, 'Mostly clear'], [2, 'Partly cloudy'], [3, 'Overcast'], [45, 'Fog'], [48, 'Freezing fog'], [51, 'Light drizzle'], [53, 'Drizzle'], [55, 'Heavy drizzle'], [61, 'Light rain'], [63, 'Rain'], [65, 'Heavy rain'], [66, 'Freezing rain'], [71, 'Light snow'], [73, 'Snow'], [75, 'Heavy snow'], [80, 'Rain showers'], [81, 'Rain showers'], [82, 'Heavy showers'], [85, 'Snow showers'], [95, 'Thunderstorm'], [96, 'Thunderstorm with hail'], [99, 'Thunderstorm with hail']];
export const wmoText = (c) => (WMO.find(([k]) => k === c) || WMO.filter(([k]) => k <= c).pop() || [0, 'Unknown'])[1];
export const wmoKind = (c) => (c == null ? 'cloud' : c >= 95 ? 'storm' : c >= 71 && c <= 86 && ![80, 81, 82].includes(c) ? 'snow' : c >= 51 ? 'rain' : c >= 45 ? 'fog' : c >= 2 ? 'cloud' : 'sun');

function demoWeather(ap, now) {
  const h = hash(`${ap.iata}${Math.floor(now / (3 * HOUR))}`);
  const code = [0, 1, 2, 3, 2, 61, 1, 45][h % 8];
  const base = ap.lat == null ? 22 : 30 - Math.abs(ap.lat) * 0.35;
  return { tempC: Math.round(base + ((h >>> 5) % 7) - 3), code, text: wmoText(code), windKts: 4 + ((h >>> 9) % 14), windDir: ((h >>> 12) % 36) * 10, visKm: code === 45 ? 2 : 8 + ((h >>> 3) % 3), humidity: 50 + ((h >>> 15) % 40), demo: true, source: 'Demo weather' };
}
export async function getWeather(ap) {
  if (!ap || ap.lat == null) return null;
  const ck = `wx:${ap.iata}`;
  const hit = cacheGet(ck);
  if (hit) return hit.value;
  const now = Date.now();
  const om = fetch(`https://api.open-meteo.com/v1/forecast?latitude=${ap.lat}&longitude=${ap.lon}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility&wind_speed_unit=kn&timezone=GMT`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
  const metar = ap.icao ? fetch(`https://aviationweather.gov/api/data/metar?ids=${ap.icao}&format=json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null);
  let wx;
  try {
    const c = (await om).current;
    wx = { tempC: Math.round(c.temperature_2m), code: c.weather_code, text: wmoText(c.weather_code), windKts: Math.round(c.wind_speed_10m), gustKts: Math.round(c.wind_gusts_10m || 0), windDir: c.wind_direction_10m, visKm: c.visibility != null ? Math.round(c.visibility / 100) / 10 : null, humidity: c.relative_humidity_2m, source: 'Open-Meteo' };
  } catch {
    wx = demoWeather(ap, now);
  }
  const m = await metar;
  if (Array.isArray(m) && m[0]?.rawOb) wx.metar = m[0].rawOb;
  cacheSet(ck, wx, wx.demo ? 5 * MIN : 15 * MIN);
  return wx;
}
export const airlineColor = (al) => airlineByIata(al)?.color || '#334155';
