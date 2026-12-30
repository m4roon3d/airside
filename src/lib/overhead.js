// "What's overhead": where each aircraft sits in your sky, and a little demo sky for anywhere.
import { AIRPORTS } from './airports.js';
import { bearing, destination, distanceKm, toDeg } from './geo.js';

/** Ground distance (km), bearing from you, angle above the horizon and straight-line distance. */
export function skyPosition(user, ac) {
  const d = distanceKm(user, ac);
  const brg = bearing(user, ac);
  const hKm = (ac.onGround ? 0 : ac.altFt || 0) * 0.0003048;
  const drop = (d * d) / (2 * 6371); // the horizon falls away with distance
  const elev = toDeg(Math.atan2(hKm - drop, Math.max(d, 0.05)));
  return { d, brg, elev, slant: Math.sqrt(d * d + hKm * hKm) };
}
export const nearestAirport = (p) => AIRPORTS.reduce((best, a) => { const d = distanceKm(p, a); return !best || d < best.d ? { a, d } : best; }, null);

/** Angle (0..180) between where you face and a bearing. */
export const offBy = (heading, brg) => { const x = Math.abs(((brg - heading) % 360 + 540) % 360 - 180); return x; };

function rng(seed) { return () => { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return seed / 4294967296; }; }
const AL = [['IGO', '6E'], ['IGO', '6E'], ['AIC', 'AI'], ['AKJ', 'QP'], ['AXB', 'IX'], ['UAE', 'EK'], ['SIA', 'SQ'], ['QTR', 'QR'], ['BAW', 'BA']];
const TYPES = ['A20N', 'A21N', 'B38M', 'A20N', 'B788', 'A359', 'B77W', 'AT76'];

/** A handful of demo aircraft crossing the sky near you, moving in real time. */
export function demoLocal(user, now = Date.now()) {
  const near = nearestAirport(user);
  const others = ['DEL', 'BOM', 'MAA', 'HYD', 'CCU', 'COK', 'DXB', 'SIN', 'DOH', 'LHR', 'GOX', 'PNQ'];
  const r = rng(Math.round(user.lat * 100) * 7919 + Math.round(user.lon * 100));
  const out = [];
  for (let i = 0; i < 9; i++) {
    const low = i < 4;
    const hdg = Math.floor(r() * 360);
    const off = (r() - 0.5) * (low ? 16 : 40);
    const kts = low ? 170 + r() * 90 : 430 + r() * 60;
    const L = 220; // km of track before it loops
    const s = (((now / 1000) * kts * 1.852) / 3600 + r() * L) % L - L / 2;
    const centre = destination(user, hdg + 90, off);
    const pos = destination(centre, hdg, s);
    const [icao, iata] = AL[Math.floor(r() * AL.length)];
    const num = iata === '6E' ? 100 + Math.floor(r() * 6800) : 100 + Math.floor(r() * 900);
    const other = others[Math.floor(r() * others.length)];
    const nearCode = near && near.d < 150 ? near.a.iata : 'BLR';
    const climbing = low && r() < 0.5;
    const alt = low ? Math.max(1500, Math.round((3000 + r() * 7000 + (climbing ? 1 : -1) * s * 25) / 100) * 100) : 31000 + Math.floor(r() * 8) * 1000;
    out.push({
      id: `dl${i}`, callsign: `${icao}${num}`, flight: `${iata} ${num}`, lat: pos.lat, lon: pos.lon, altFt: alt, gsKts: Math.round(kts), hdg,
      vsFpm: low ? (climbing ? 1800 : -900) : 0, onGround: false, type: TYPES[Math.floor(r() * TYPES.length)],
      from: low ? (climbing ? nearCode : other) : other, to: low ? (climbing ? other : nearCode) : others[(others.indexOf(other) + 3) % others.length], demo: true,
    });
  }
  return out;
}
