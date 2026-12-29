import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLocal, estimate, applyFilters, deepLinks } from '../src/lib/fares.js';
import { planSun } from '../src/lib/sunplan.js';
import { BY_IATA } from '../src/lib/airports.js';
import { zonedToDate, sunPosition, distanceKm } from '../src/lib/geo.js';
import { assess } from '../src/lib/rules.js';
import { callsignToFlight, parseFlightNo } from '../src/lib/airlines.js';

const NOW = new Date('2026-12-29T12:00:00Z');
test('parses the Tokyo example', () => {
  const q = parseLocal('BLR to Tokyo in October, max 1 stop, under ₹65,000, no overnight layovers', NOW);
  assert.equal(q.origin.code, 'BLR'); assert.equal(q.dest.code, 'TYO');
  assert.deepEqual(q.dest.airports, ['NRT', 'HND']);
  assert.equal(q.month, '2027-10'); assert.equal(q.maxStops, 1);
  assert.deepEqual(q.budget, { amount: 65000, currency: 'INR' }); assert.equal(q.noOvernight, true);
});
test('parses other shapes', () => {
  const a = parseLocal('Bangalore to Delhi on 14 Feb nonstop', NOW);
  assert.equal(a.origin.code, 'BLR'); assert.equal(a.dest.code, 'DEL'); assert.equal(a.date, '2027-02-14'); assert.equal(a.maxStops, 0);
  const b = parseLocal('cheap flights from Mumbai to London in March under $900 2 adults business', NOW);
  assert.equal(b.origin.code, 'BOM'); assert.equal(b.dest.code, 'LON'); assert.equal(b.month, '2027-03');
  assert.deepEqual(b.budget, { amount: 900, currency: 'USD' }); assert.equal(b.adults, 2); assert.equal(b.cabin, 'business');
  const c = parseLocal('DEL to SIN Jan 5, max 1 stop, budget 40k', NOW);
  assert.equal(c.date, '2027-01-05'); assert.equal(c.budget.amount, 40000);
});
test('estimates and filters', () => {
  const q = parseLocal('BLR to Tokyo in October, max 1 stop, under ₹65,000, no overnight layovers', NOW);
  const o = applyFilters(q, estimate(q));
  assert.ok(o.length >= 3); assert.ok(o.every((x) => x.stops <= 1));
  const l = deepLinks(q); assert.match(l.skyscanner, /blr\/tyoa\/2710/); assert.match(l.google, /BLR/);
});
test('sun planner: BLR-DXB late afternoon sunset on the left', () => {
  const dep = zonedToDate('2026-12-29T16:30', 'Asia/Kolkata');
  assert.equal(dep.toISOString(), '2026-12-29T11:00:00.000Z');
  const p = planSun(BY_IATA.BLR, BY_IATA.DXB, dep, 260);
  assert.equal(p.events[0]?.type, 'sunset'); assert.equal(p.events[0].side, 'L');
});
test('sun position sanity: Bengaluru noon sun is high and south', () => {
  const s = sunPosition(new Date('2026-12-29T06:50:00Z'), 12.97, 77.59);
  assert.ok(s.elevation > 50 && s.elevation < 60, String(s.elevation)); assert.ok(s.azimuth > 160 && s.azimuth < 200);
});
test('rules', () => {
  const base = { flightLabel: 'AI 505', airlineIata: 'AI', dep: { country: 'IN' }, arr: { country: 'IN' }, distanceKm: 1700, blockMin: 170 };
  const a = assess({ ...base, depDelayMin: 200, arrDelayMin: 200 });
  assert.deepEqual(a.applies, ['DGCA']); assert.equal(a.items[0].ok, true); assert.equal(a.items[1].ok, false);
  const b = assess({ flightLabel: 'BA 118', airlineIata: 'BA', dep: { country: 'GB' }, arr: { country: 'IN' }, distanceKm: 8000, blockMin: 600, depDelayMin: 250, arrDelayMin: 240 });
  assert.ok(b.applies.includes('UK261')); assert.ok(b.items.find((x) => x.title.includes('£520')).ok);
  assert.ok(distanceKm(BY_IATA.LHR, BY_IATA.BLR) > 7900);
});
test('callsigns', () => {
  assert.equal(callsignToFlight('IGO2134').label, '6E 2134');
  assert.equal(parseFlightNo('6e 2134').label, '6E 2134'); assert.equal(parseFlightNo('AIC505').label, 'AI 505'); assert.equal(parseFlightNo('BA0118').label, 'BA 118');
});
