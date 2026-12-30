// "Where's my plane": the aircraft due to fly your flight is usually finishing another leg first.
// If that leg runs late, your flight will too, often before the airline says so.
import { BY_IATA } from './airports.js';
import { airlineByIata } from './airlines.js';
import { bearing, distanceKm, interpolate, norm180 } from './geo.js';
import { cacheGet, cacheSet } from './storage.js';
import { countCall } from './watchstore.js';
import { MIN } from './watchcore.js';
import { isNative } from './platform.js';

export const regOf = (f) => (f.aircraft || '').split('·').map((x) => x.trim()).find((x) => /^[A-Z0-9]{1,2}-?[A-Z0-9]{2,5}$/.test(x) && /\d|-/.test(x)) || '';
const modelOf = (f) => (f.aircraft || '').split('·')[0].trim();
/** Shortest realistic time on the ground between legs. */
export function minTurnMin(model) {
  if (/ATR|AT7|DH8|Q400|Dash/i.test(model || '')) return 25;
  if (/(A33|A34|A35|A38|330|340|350|380|747|767|777|787|B77|B78)/i.test(model || '')) return 70;
  return 35;
}
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const otherNumber = (label) => { const [al, num] = label.split(' '); const n = parseInt(num, 10); return Number.isFinite(n) ? `${al} ${n % 2 ? n - 1 || n + 1 : n + 1}` : `${al} ${num}`; };

/** Works out the verdict from the inbound leg and, when known, the aircraft's live position. */
export function assessInbound(f, leg, pos, now = Date.now()) {
  const depAp = BY_IATA[f.dep.iata] || { lat: f.dep.lat, lon: f.dep.lon };
  const turn = minTurnMin(modelOf(f));
  const sched = f.dep.sched?.getTime();
  const departed = !!f.dep.actual || /in air|landed|departed/i.test(f.status);
  let arrive = leg ? (leg.arrAct || leg.arrEst || leg.arrSched) : null, source = leg ? 'schedule' : null;
  let liveKm = null, liveEta = null, atAirport = false;
  if (pos && depAp?.lat != null) {
    liveKm = distanceKm(pos, depAp);
    if (pos.onGround || pos.altFt < 300) atAirport = liveKm < 8;
    else if (pos.gsKts > 80) {
      const toward = Math.abs(norm180(bearing(pos, depAp) - pos.hdg)) < 75;
      if (toward) { liveEta = now + ((liveKm / (pos.gsKts * 1.852)) * 60 + 8) * MIN; arrive = liveEta; source = 'live'; }
    }
  }
  if (atAirport) { arrive = Math.min(arrive || now, now); source = 'live'; }
  if (leg?.arrAct) { arrive = leg.arrAct; source = 'landed'; }
  const ready = arrive ? arrive + turn * MIN : null;
  const likely = ready && sched ? Math.max(0, Math.round((ready - sched) / MIN)) : null;
  const airline = f.depDelayMin || 0;
  let tone = 'ok', text;
  if (departed) { tone = 'muted'; text = 'Your flight has left, so this was its inbound plane.'; }
  else if (!leg && !pos) { tone = 'muted'; text = 'No inbound leg found for this aircraft yet.'; }
  else if (atAirport || (leg?.arrAct && arrive < now)) { text = `Your plane is already at ${f.dep.iata}.`; }
  else if (likely != null && likely >= 15) { tone = 'warn'; text = likely > airline + 10 ? `Likely about ${fmt(likely)} late, more than the airline shows.` : `Likely about ${fmt(likely)} late.`; }
  else if (ready && sched && airline >= 15) { text = `The inbound plane is on time, so it isn't what's behind the ${fmt(airline)} delay.`; }
  else if (ready && sched && sched - ready >= MIN) { text = `On track: the plane should be ready ${fmt(Math.round((sched - ready) / MIN))} before departure.`; }
  else if (ready && sched) { text = 'On track: the plane should be ready right around departure time.'; }
  else text = 'The inbound plane is on its way.';
  return { turn, arrive, ready, likely, tone, text, source, liveKm, liveEta, atAirport, departed };
}
const fmt = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m} min`);

/* ---------------- Demo ---------------- */
export function demoInbound(f, now = Date.now()) {
  const fromIata = f.arr.iata !== f.dep.iata ? f.arr.iata : 'DEL';
  const from = BY_IATA[fromIata], to = BY_IATA[f.dep.iata];
  if (!from || !to || !f.dep.sched) return null;
  const turn = minTurnMin(modelOf(f));
  const h = hash(f.flightLabel + f.dep.sched.toISOString());
  const extra = h % 3 === 0 ? 25 : 0; // sometimes the inbound runs later than the airline admits
  const dep = (f.dep.est || f.dep.sched).getTime();
  const arrEst = dep - (turn + 10 - extra) * MIN;
  const arrSched = f.dep.sched.getTime() - (turn + 25) * MIN;
  const block = Math.max(45, f.blockMin || 120);
  const depEst = arrEst - block * MIN;
  const leg = {
    label: otherNumber(f.flightLabel), from: fromIata, fromCity: from.city, to: f.dep.iata,
    depSched: arrSched - block * MIN, depEst, arrSched, arrEst, arrAct: arrEst < now ? arrEst : null, depAct: depEst < now ? depEst : null,
  };
  let pos = null;
  if (now >= depEst && now < arrEst) {
    const p = (now - depEst) / (arrEst - depEst);
    const at = interpolate(from, to, p);
    const ahead = interpolate(from, to, Math.min(1, p + 0.01));
    const alt = p < 0.1 ? 35000 * p / 0.1 : p > 0.85 ? 35000 * (1 - p) / 0.15 : 35000;
    // ground speed that brings it in on the leg's estimate (airside adds 8 min for approach and taxi)
    const remH = Math.max(5, (arrEst - now) / MIN - 8) / 60;
    const gs = Math.max(220, Math.min(520, Math.round(distanceKm(at, to) / remH / 1.852)));
    pos = { lat: at.lat, lon: at.lon, altFt: Math.round(alt / 100) * 100, gsKts: gs, hdg: Math.round(bearing(at, ahead)), onGround: false };
  } else if (now >= arrEst) pos = { lat: to.lat, lon: to.lon, altFt: 0, gsKts: 0, hdg: 0, onGround: true };
  else pos = { lat: from.lat, lon: from.lon, altFt: 0, gsKts: 0, hdg: 0, onGround: true };
  return { leg, pos, posSource: 'demo', reg: regOf(f) || 'VT-DMO' };
}

/* ---------------- Live ---------------- */
const utc = (s) => (s ? Date.parse(String(s).replace(' ', 'T').replace(/Z?$/, 'Z')) : null);
async function adbLegs(key, reg, date) {
  const url = `https://aerodatabox.p.rapidapi.com/flights/reg/${encodeURIComponent(reg)}/${date}?withAircraftImage=false&withLocation=false`;
  const res = await fetch(url, { headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com' } });
  countCall('aerodatabox');
  if (res.status === 204 || res.status === 404) return [];
  if (!res.ok) throw new Error(`AeroDataBox error ${res.status}`);
  const j = await res.json();
  return Array.isArray(j) ? j : [];
}
async function adsbPosition(reg) {
  const res = await fetch(`https://api.adsb.lol/v2/reg/${encodeURIComponent(reg)}`);
  if (!res.ok) throw new Error(`ADSB.lol error ${res.status}`);
  const a = (await res.json()).ac?.[0];
  if (!a || a.lat == null) return null;
  return { lat: a.lat, lon: a.lon, altFt: a.alt_baro === 'ground' ? 0 : Math.round(a.alt_baro || a.alt_geom || 0), onGround: a.alt_baro === 'ground', gsKts: Math.round(a.gs || 0), hdg: Math.round(a.track ?? 0), callsign: (a.flight || '').trim() };
}
const prevDate = (d) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };

/** Returns { leg, pos, posSource, reg, demo, cachedAt, note } or throws. */
export async function findInbound(settings, f, date) {
  const reg = regOf(f);
  const key = settings.statusProvider === 'aerodatabox' ? settings.aerodataboxKey : '';
  if (!key) return { ...demoInbound(f), demo: true };
  if (!reg) return { leg: null, pos: null, reg: '', note: 'The airline hasn\'t assigned an aircraft to this flight yet. That usually happens a few hours before departure.' };
  const ck = `inbound:${reg}:${f.flightLabel}:${date}`;
  const hit = cacheGet(ck);
  let leg = hit?.value?.leg ?? null, note = '';
  if (!hit) {
    const sched = f.dep.sched.getTime();
    const pickLeg = (arr) => arr.map((x) => ({
      label: x.number, from: x.departure?.airport?.iata, fromCity: x.departure?.airport?.municipalityName || x.departure?.airport?.shortName || x.departure?.airport?.name, to: x.arrival?.airport?.iata,
      depSched: utc(x.departure?.scheduledTime?.utc), depEst: utc(x.departure?.revisedTime?.utc), depAct: utc(x.departure?.runwayTime?.utc),
      arrSched: utc(x.arrival?.scheduledTime?.utc), arrEst: utc(x.arrival?.revisedTime?.utc) || utc(x.arrival?.scheduledTime?.utc), arrAct: utc(x.arrival?.runwayTime?.utc),
    })).filter((l) => l.to === f.dep.iata && l.arrSched && l.arrSched < sched + 30 * MIN && l.arrSched > sched - 20 * 3600e3).sort((a, b) => b.arrSched - a.arrSched)[0] || null;
    leg = pickLeg(await adbLegs(key, reg, date));
    if (!leg && new Intl.DateTimeFormat('en-GB', { timeZone: f.dep.tz, hour: 'numeric', hourCycle: 'h23' }).format(f.dep.sched) < 10) leg = pickLeg(await adbLegs(key, reg, prevDate(date)));
    cacheSet(ck, { leg }, 10 * MIN);
  }
  let pos = null;
  try { pos = await adsbPosition(reg); } catch { note = isNative() ? 'Live position unavailable right now (ADSB.lol).' : 'The live position shows in the Android app: ADSB.lol doesn\'t answer web pages.'; }
  return { leg, pos, posSource: pos ? 'ADSB.lol' : null, reg, cachedAt: hit?.at || Date.now(), note };
}
export const airlineColor = (label) => airlineByIata((label || '').split(' ')[0])?.color;
