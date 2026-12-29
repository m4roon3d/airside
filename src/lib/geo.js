// Great-circle and solar math. Pure functions, no network.
const R_KM = 6371.0088;
export const toRad = (d) => (d * Math.PI) / 180;
export const toDeg = (r) => (r * 180) / Math.PI;
export const norm360 = (d) => ((d % 360) + 360) % 360;
export const norm180 = (d) => { const x = norm360(d); return x > 180 ? x - 360 : x; };

export function distanceKm(a, b) {
  const [φ1, φ2] = [toRad(a.lat), toRad(b.lat)];
  const dφ = φ2 - φ1, dλ = toRad(b.lon - a.lon);
  const h = Math.sin(dφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearing(a, b) {
  const [φ1, φ2] = [toRad(a.lat), toRad(b.lat)];
  const dλ = toRad(b.lon - a.lon);
  const y = Math.sin(dλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dλ);
  return norm360(toDeg(Math.atan2(y, x)));
}

// Point at fraction f (0..1) along the great circle from a to b.
export function interpolate(a, b, f) {
  const φ1 = toRad(a.lat), λ1 = toRad(a.lon), φ2 = toRad(b.lat), λ2 = toRad(b.lon);
  const d = distanceKm(a, b) / R_KM;
  if (d === 0) return { lat: a.lat, lon: a.lon };
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
  const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
  const z = A * Math.sin(φ1) + B * Math.sin(φ2);
  return { lat: toDeg(Math.atan2(z, Math.hypot(x, y))), lon: toDeg(Math.atan2(y, x)) };
}

export function greatCircle(a, b, n = 64) {
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(interpolate(a, b, i / n));
  return pts;
}

// Move a point along a heading by km (used by the demo radar).
export function destination(p, headingDeg, km) {
  const δ = km / R_KM, θ = toRad(headingDeg), φ1 = toRad(p.lat), λ1 = toRad(p.lon);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return { lat: toDeg(φ2), lon: norm180(toDeg(λ2)) };
}

// Solar position (NOAA algorithm). date: JS Date. Returns azimuth (deg from true north, clockwise) and elevation (deg).
export function sunPosition(date, lat, lon) {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const T = (jd - 2451545.0) / 36525;
  const L0 = norm360(280.46646 + T * (36000.76983 + T * 0.0003032));
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const Mr = toRad(M);
  const C = Math.sin(Mr) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * Mr) * (0.019993 - 0.000101 * T) + Math.sin(3 * Mr) * 0.000289;
  const trueLong = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(toRad(omega));
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(toRad(omega));
  const decl = Math.asin(Math.sin(toRad(eps)) * Math.sin(toRad(lambda)));
  const y = Math.tan(toRad(eps) / 2) ** 2;
  const L0r = toRad(L0);
  const eqTime = 4 * toDeg(y * Math.sin(2 * L0r) - 2 * e * Math.sin(Mr) + 4 * e * y * Math.sin(Mr) * Math.cos(2 * L0r) - 0.5 * y * y * Math.sin(4 * L0r) - 1.25 * e * e * Math.sin(2 * Mr));
  const utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  let tst = (utcMin + eqTime + 4 * lon) % 1440;
  if (tst < 0) tst += 1440;
  let ha = tst / 4 - 180;
  if (ha < -180) ha += 360;
  const φ = toRad(lat), H = toRad(ha);
  const cosZ = Math.sin(φ) * Math.sin(decl) + Math.cos(φ) * Math.cos(decl) * Math.cos(H);
  const zen = Math.acos(Math.max(-1, Math.min(1, cosZ)));
  const elevation = 90 - toDeg(zen);
  const az = toDeg(Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(φ) - Math.tan(decl) * Math.cos(φ))) + 180;
  return { azimuth: norm360(az), elevation };
}

// Offset (minutes) of an IANA zone from UTC at a given instant.
export function tzOffsetMin(tz, date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(date);
    const g = (t) => +parts.find((p) => p.type === t).value;
    const asUTC = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'));
    return Math.round((asUTC - date.getTime()) / 60000);
  } catch { return 0; }
}

// "2026-12-29T16:30" interpreted as local time in tz -> Date (UTC instant).
export function zonedToDate(localStr, tz) {
  const [d, t = '00:00'] = localStr.split('T');
  const [Y, Mo, D] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  const guess = Date.UTC(Y, Mo - 1, D, h, mi);
  let off = tzOffsetMin(tz, new Date(guess));
  let out = guess - off * 60000;
  const off2 = tzOffsetMin(tz, new Date(out));
  if (off2 !== off) out = guess - off2 * 60000;
  return new Date(out);
}

export function fmtTime(date, tz, opts = {}) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...opts }).format(date);
}
export function fmtDate(date, tz) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'short' }).format(date);
}
export function tzAbbr(tz, date = new Date()) {
  const known = { 'Asia/Kolkata': 'IST', 'Asia/Dubai': 'GST', 'Asia/Singapore': 'SGT', 'Europe/London': null, 'Asia/Tokyo': 'JST', 'Asia/Hong_Kong': 'HKT', 'Asia/Qatar': 'AST', 'Asia/Bangkok': 'ICT' };
  if (known[tz]) return known[tz];
  try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(date).find((x) => x.type === 'timeZoneName');
    return p ? p.value : tz;
  } catch { return tz; }
}
export function fmtDur(min) {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h}h ${String(r).padStart(2, '0')}m` : `${r}m`;
}
export const cardinal = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(norm360(deg) / 45) % 8];
