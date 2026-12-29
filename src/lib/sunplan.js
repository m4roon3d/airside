import { bearing, distanceKm, interpolate, norm180, sunPosition } from './geo.js';

// Typical block time: taxi + climb/descent allowance plus cruise at ~830 km/h.
export function estimateDurationMin(a, b) {
  const km = distanceKm(a, b);
  return Math.round(35 + (km / 800) * 60);
}

/**
 * Walk the great-circle route minute by minute and work out where the sun is
 * relative to the aircraft's nose. Relative bearing < 0 means the sun is on the
 * LEFT (seat A), > 0 on the RIGHT (seat F / K).
 */
export function planSun(origin, dest, departure, durationMin, stepMin = 2) {
  const samples = [];
  const total = Math.max(10, durationMin);
  for (let t = 0; t <= total; t += stepMin) {
    const f = t / total;
    const p = interpolate(origin, dest, f);
    const ahead = interpolate(origin, dest, Math.min(1, f + 0.002));
    const hdg = f >= 0.998 ? bearing(interpolate(origin, dest, 0.996), dest) : bearing(p, ahead);
    const when = new Date(departure.getTime() + t * 60000);
    const sun = sunPosition(when, p.lat, p.lon);
    const rel = norm180(sun.azimuth - hdg);
    samples.push({ t, f, lat: p.lat, lon: p.lon, heading: hdg, when, az: sun.azimuth, el: sun.elevation, rel, side: rel < 0 ? 'L' : 'R' });
  }

  // Events: sunrise / sunset seen from the aircraft (elevation crosses ~ -0.8°, a bit lower at altitude).
  const events = [];
  const H = -1.5; // cruise altitude makes the horizon dip a little.
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    if ((a.el - H) * (b.el - H) < 0) {
      const k = (H - a.el) / (b.el - a.el);
      const s = k < 0.5 ? a : b;
      events.push({ type: b.el > a.el ? 'sunrise' : 'sunset', t: a.t + k * (b.t - a.t), when: new Date(a.when.getTime() + k * (b.when - a.when)), side: s.side, rel: s.rel, az: s.az });
    }
  }

  // Glare: minutes the sun is up (0–55° elevation) and abeam-ish (30°–150° off the nose) on each side.
  let glareL = 0, glareR = 0, dayMin = 0;
  for (const s of samples) {
    if (s.el > H) dayMin += stepMin;
    if (s.el > 0 && s.el < 55) {
      const off = Math.abs(s.rel);
      if (off > 25 && off < 155) {
        const w = 1 - s.el / 70;
        if (s.rel < 0) glareL += stepMin * w; else glareR += stepMin * w;
      }
    }
  }

  let headline, scenicSide = null, shadeSide = null, reason;
  const ev = events[0];
  if (ev) {
    scenicSide = ev.side;
    shadeSide = glareL + glareR > 15 ? (glareL > glareR ? 'R' : 'L') : null;
    headline = ev.side === 'L' ? 'LEFT · A' : 'RIGHT · F';
    reason = `${ev.type === 'sunset' ? 'The sun sets' : 'The sun rises'} on your ${ev.side === 'L' ? 'left' : 'right'}`;
  } else if (dayMin === 0) {
    headline = 'EITHER SIDE';
    reason = 'The sun stays below the horizon for the whole flight';
  } else if (glareL + glareR < 10) {
    headline = 'EITHER SIDE';
    reason = 'The sun is mostly ahead, behind or high overhead, so neither side gets much glare';
  } else {
    shadeSide = glareL > glareR ? 'R' : 'L';
    scenicSide = shadeSide === 'L' ? 'R' : 'L';
    headline = shadeSide === 'L' ? 'LEFT · A' : 'RIGHT · F';
    reason = `The sun shines in on the ${shadeSide === 'L' ? 'right' : 'left'} for about ${Math.round(Math.max(glareL, glareR))} min`;
  }

  return { samples, events, glareL: Math.round(glareL), glareR: Math.round(glareR), dayMin, headline, scenicSide, shadeSide, reason, km: distanceKm(origin, dest), initialHeading: bearing(origin, dest) };
}
