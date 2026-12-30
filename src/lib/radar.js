import { AIRPORTS, BY_IATA } from './airports.js';
import { AIRLINES } from './airlines.js';
import { bearing, distanceKm, interpolate } from './geo.js';

const M_TO_FT = 3.28084, MS_TO_KT = 1.943844, MS_TO_FPM = 196.8504;

/* ---------------- Demo traffic: a deterministic, smoothly moving sky ---------------- */
function rng(seed) { return () => { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return seed / 4294967296; }; }
const IN = AIRPORTS.filter((a) => a.country === 'IN').map((a) => a.iata);
const BUSY_IN = ['BLR', 'DEL', 'BOM', 'MAA', 'HYD', 'CCU', 'COK', 'GOX', 'PNQ', 'AMD', 'JAI', 'LKO', 'GAU', 'TRV', 'IXC', 'PAT', 'BBI', 'IXB', 'SXR'];
const INTL_FROM_IN = ['DXB', 'DOH', 'AUH', 'SIN', 'KUL', 'BKK', 'CMB', 'MLE', 'KTM', 'DAC', 'MCT', 'SHJ', 'LHR', 'FRA', 'HKG', 'JED', 'RUH', 'BAH', 'KWI'];
const DOM_AL = ['6E', '6E', '6E', '6E', 'AI', 'AI', 'QP', 'IX', 'SG', '9I'];
const icaoOf = Object.fromEntries(AIRLINES.map((a) => [a.iata, a.icao]));
const intlCarrier = (a, b) => ({ DXB: 'EK', DOH: 'QR', AUH: 'EY', SIN: 'SQ', KUL: 'MH', BKK: 'TG', CMB: 'UL', MLE: 'AI', KTM: 'RA', DAC: 'BG', MCT: 'WY', SHJ: 'G9', LHR: 'BA', FRA: 'LH', HKG: 'CX', JED: 'SV', RUH: 'SV', BAH: 'GF', KWI: 'KU' }[a] || { DXB: 'EK' }[b] || 'AI');
const TYPES = { '6E': ['A20N', 'A21N', 'AT76'], AI: ['A20N', 'A21N', 'B788', 'A359'], QP: ['B38M'], IX: ['B38M', 'B738'], SG: ['B738', 'DH8D'], '9I': ['AT76'] };

let FLEET = null;
function buildFleet() {
  const r = rng(20261229);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const fleet = [];
  const add = (from, to, al) => {
    const a = BY_IATA[from], b = BY_IATA[to];
    if (!a || !b || a === b) return;
    const km = distanceKm(a, b);
    const durS = (28 + (km / 820) * 60) * 60;
    const num = al === '6E' ? 100 + Math.floor(r() * 6900) : al === 'AI' ? 100 + Math.floor(r() * 2900) : 1 + Math.floor(r() * 990);
    fleet.push({
      id: (0xa00000 + fleet.length * 37).toString(16), from, to, al, callsign: `${icaoOf[al] || 'XXX'}${num}`, flight: `${al} ${num}`,
      a, b, km, durS, cycle: durS + 2400 + r() * 5400, phase: r(), cruiseFt: 31000 + Math.round(r() * 8) * 1000, gsCruise: 430 + Math.round(r() * 60),
      type: pick(TYPES[al] || ['B77W', 'A359', 'B789', 'A388']), reg: `VT-${String.fromCharCode(65 + Math.floor(r() * 26), 65 + Math.floor(r() * 26), 65 + Math.floor(r() * 26))}`, squawk: String(1000 + Math.floor(r() * 6777)).replace(/[89]/g, '7'),
    });
  };
  for (let i = 0; i < 190; i++) { const f = pick(BUSY_IN); let t = pick(BUSY_IN); if (t === f) t = 'DEL'; add(f, t, pick(DOM_AL)); }
  for (let i = 0; i < 90; i++) { const f = pick(BUSY_IN.slice(0, 7)); const t = pick(INTL_FROM_IN); r() < 0.5 ? add(f, t, intlCarrier(t, f)) : add(t, f, intlCarrier(t, f)); }
  const world = ['LHR', 'CDG', 'FRA', 'AMS', 'IST', 'DXB', 'DOH', 'SIN', 'HKG', 'NRT', 'ICN', 'SYD', 'JFK', 'LAX', 'ORD', 'YYZ', 'GRU', 'JNB', 'NBO', 'PVG', 'PEK', 'BKK', 'KUL', 'MAD', 'FCO', 'ZRH', 'SFO', 'SEA', 'ATL', 'MEX', 'AKL', 'TPE', 'MNL', 'CGK', 'CAI', 'ADD'];
  const wAl = { LHR: 'BA', CDG: 'AF', FRA: 'LH', AMS: 'KL', IST: 'TK', DXB: 'EK', DOH: 'QR', SIN: 'SQ', HKG: 'CX', NRT: 'JL', ICN: 'KE', SYD: 'QF', JFK: 'DL', LAX: 'UA', ORD: 'AA', YYZ: 'AC', PVG: 'MU', PEK: 'CA', BKK: 'TG', KUL: 'MH', ZRH: 'LX', SFO: 'UA', ATL: 'DL', ADD: 'ET', NBO: 'KQ' };
  for (let i = 0; i < 300; i++) { const f = pick(world); let t = pick(world); if (t === f) t = 'DXB'; add(f, t, wAl[f] || wAl[t] || 'EK'); }
  return fleet;
}

// Position of one demo flight at time `now` (ms). Returns null when it's on the ground between legs.
function demoState(p, now) {
  const tt = (now / 1000 + p.phase * p.cycle) % p.cycle;
  if (tt > p.durS) return null;
  const f = tt / p.durS;
  const pos = interpolate(p.a, p.b, f);
  const ahead = interpolate(p.a, p.b, Math.min(1, f + 0.003));
  const hdg = f > 0.997 ? bearing(interpolate(p.a, p.b, 0.995), p.b) : bearing(pos, ahead);
  const climbF = Math.min(0.12, 1500 / p.km * 0.12 * 2), descF = Math.min(0.16, 2000 / p.km * 0.16 * 2);
  let alt, vs, gs;
  if (f < climbF) { const k = f / climbF; alt = p.cruiseFt * Math.sqrt(k); vs = Math.round(2600 * (1 - k * 0.6) / 50) * 50; gs = 180 + (p.gsCruise - 180) * k; }
  else if (f > 1 - descF) { const k = (1 - f) / descF; alt = p.cruiseFt * k; vs = -Math.round((1200 + 600 * k) / 50) * 50; gs = 150 + (p.gsCruise - 150) * k; }
  else { alt = p.cruiseFt; vs = 0; gs = p.gsCruise + Math.sin(f * 40) * 6; }
  return { id: p.id, callsign: p.callsign, flight: p.flight, lat: pos.lat, lon: pos.lon, altFt: Math.round(alt / 25) * 25, gsKts: Math.round(gs), hdg: Math.round(hdg), vsFpm: vs, onGround: false, squawk: p.squawk, type: p.type, reg: p.reg, from: p.from, to: p.to, progress: f, demo: true };
}

export function demoTraffic(bbox, now = Date.now()) {
  FLEET ||= buildFleet();
  const out = [];
  for (const p of FLEET) { const s = demoState(p, now); if (s && inBox(s, bbox)) out.push(s); }
  return out;
}

export function inBox(s, b) {
  if (!b) return true;
  if (s.lat < b.lamin || s.lat > b.lamax) return false;
  if (b.lomin <= b.lomax) return s.lon >= b.lomin && s.lon <= b.lomax;
  return s.lon >= b.lomin || s.lon <= b.lomax; // box crosses the antimeridian
}

/* ---------------- Live sources ---------------- */
let openskyToken = null;
async function openskyAuth(settings) {
  if (!settings.openskyId || !settings.openskySecret) return null;
  if (openskyToken && openskyToken.exp > Date.now() + 30000) return openskyToken.v;
  const res = await fetch('https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: settings.openskyId, client_secret: settings.openskySecret }).toString(),
  });
  if (!res.ok) throw new Error(`OpenSky sign-in failed (${res.status})`);
  const j = await res.json();
  openskyToken = { v: j.access_token, exp: Date.now() + (j.expires_in || 1800) * 1000 };
  return openskyToken.v;
}

async function fetchOpenSky(settings, b) {
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const q = `lamin=${clamp(b.lamin, -90, 90).toFixed(2)}&lomin=${clamp(b.lomin, -180, 180).toFixed(2)}&lamax=${clamp(b.lamax, -90, 90).toFixed(2)}&lomax=${clamp(b.lomax, -180, 180).toFixed(2)}`;
  let token = null, authNote = null;
  try { token = await openskyAuth(settings); } catch (e) { authNote = `${e.message === 'Failed to fetch' ? 'OpenSky sign-in is blocked from web pages (CORS)' : e.message}, so airside used anonymous access`; }
  const res = await fetch(`https://opensky-network.org/api/states/all?${q}`, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  if (res.status === 429) throw new Error('OpenSky daily limit reached');
  if (!res.ok) throw new Error(`OpenSky error ${res.status}`);
  const j = await res.json();
  const list = (j.states || []).filter((s) => s[5] != null && s[6] != null).map((s) => ({
    id: s[0], callsign: (s[1] || '').trim() || s[0].toUpperCase(), country: s[2], lon: s[5], lat: s[6],
    altFt: s[7] != null ? Math.round(s[7] * M_TO_FT) : s[13] != null ? Math.round(s[13] * M_TO_FT) : 0, onGround: s[8],
    gsKts: s[9] != null ? Math.round(s[9] * MS_TO_KT) : 0, hdg: s[10] != null ? Math.round(s[10]) : 0,
    vsFpm: s[11] != null ? Math.round((s[11] * MS_TO_FPM) / 10) * 10 : 0, squawk: s[14] || '',
  }));
  return { source: token ? 'OpenSky (signed in)' : 'OpenSky (anonymous)', aircraft: list, note: authNote };
}

async function fetchAdsbLol(b) {
  const lat = (b.lamin + b.lamax) / 2;
  let lon = (b.lomin + b.lomax) / 2; if (b.lomin > b.lomax) lon = ((b.lomin + b.lomax + 360) / 2) % 360 - 180;
  const corner = { lat: b.lamax, lon: b.lomax };
  const nm = Math.min(250, Math.max(25, Math.round(distanceKm({ lat, lon }, corner) / 1.852)));
  const res = await fetch(`https://api.adsb.lol/v2/lat/${lat.toFixed(3)}/lon/${lon.toFixed(3)}/dist/${nm}`);
  if (!res.ok) throw new Error(`ADSB.lol error ${res.status}`);
  const j = await res.json();
  const list = (j.ac || []).filter((a) => a.lat != null && a.lon != null).map((a) => ({
    id: a.hex, callsign: (a.flight || '').trim() || (a.r || a.hex || '').toUpperCase(), lat: a.lat, lon: a.lon,
    altFt: a.alt_baro === 'ground' ? 0 : Math.round(a.alt_baro || a.alt_geom || 0), onGround: a.alt_baro === 'ground',
    gsKts: Math.round(a.gs || 0), hdg: Math.round(a.track ?? a.true_heading ?? 0), vsFpm: Math.round(a.baro_rate ?? a.geom_rate ?? 0),
    squawk: a.squawk || '', type: a.t, reg: a.r,
  })).filter((a) => inBox(a, b));
  return { source: `ADSB.lol (${nm} nm around the map centre)`, aircraft: list };
}

/** Pick a live source, falling back to the next, and finally to demo traffic. */
export async function fetchRadar(settings, bbox) {
  const pref = settings.radarSource || 'auto';
  const errors = [];
  if (pref === 'demo') return { source: 'Demo', aircraft: demoTraffic(bbox), demo: true };
  const chain = pref === 'opensky' ? ['opensky'] : pref === 'adsblol' ? ['adsblol'] : ['opensky', 'adsblol'];
  for (const s of chain) {
    try {
      const r = s === 'opensky' ? await fetchOpenSky(settings, bbox) : await fetchAdsbLol(bbox);
      return { ...r, errors };
    } catch (e) {
      errors.push(`${s === 'opensky' ? 'OpenSky' : 'ADSB.lol'}: ${e.message === 'Failed to fetch' ? 'blocked or unreachable from this page' : e.message}`);
    }
  }
  return { source: 'Demo (live sources unavailable)', aircraft: demoTraffic(bbox), demo: true, errors };
}

// Dead-reckon a live aircraft forward so it glides between polls.
export function project(a, seconds) {
  if (!a.gsKts || a.onGround) return a;
  const km = (a.gsKts * 1.852 * seconds) / 3600;
  const R = 6371, d = km / R, h = (a.hdg * Math.PI) / 180, φ1 = (a.lat * Math.PI) / 180, λ1 = (a.lon * Math.PI) / 180;
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(h));
  const λ2 = λ1 + Math.atan2(Math.sin(h) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
  return { ...a, lat: (φ2 * 180) / Math.PI, lon: ((((λ2 * 180) / Math.PI) + 540) % 360) - 180, altFt: Math.max(0, Math.round(a.altFt + (a.vsFpm * seconds) / 60)) };
}

export const altColor = (ft) => (ft < 1000 ? '#94A3B8' : ft < 10000 ? '#34D399' : ft < 20000 ? '#22D3EE' : ft < 30000 ? '#818CF8' : '#F59E0B');
export { IN };
