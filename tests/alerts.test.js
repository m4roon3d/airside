import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { snapFromAdb, diffSnaps, nextCheckAt, estimateLookups, fareDrop, cheapestFromSerp, inr, autoAllowed, bumpUsage, mergeUsage, boardingAt, serpUrl, HOUR, MIN } from '../src/lib/watchcore.js';
import { skyPosition, demoLocal, offBy } from '../src/lib/overhead.js';
import { demoBoard, boardStats } from '../src/lib/boards.js';
import { assessInbound, minTurnMin } from '../src/lib/inbound.js';

const T0 = Date.parse('2026-12-30T04:00:00Z');
const adb = (o = {}) => ({
  number: 'AI 505', status: o.status || 'Expected',
  departure: { airport: { iata: 'BLR' }, scheduledTime: { utc: '2026-12-30 05:00Z', local: '2026-12-30 10:30+05:30' }, revisedTime: o.rev ? { utc: o.rev[0], local: o.rev[1] } : undefined, terminal: o.term || 'T2', gate: o.gate || '' },
  arrival: { airport: { iata: 'DEL', municipalityName: 'Delhi' }, scheduledTime: { utc: '2026-12-30 07:50Z', local: '2026-12-30 13:20+05:30' }, baggageBelt: o.belt || '' },
  aircraft: { model: 'Airbus A320neo', reg: 'VT-EXH' },
});

test('flight alerts: gate, delay, boarding, landing', () => {
  const a = snapFromAdb(adb({ gate: '14' }));
  assert.equal(a.depSchedL, '10:30'); assert.equal(a.depGate, '14'); assert.equal(a.reg, 'VT-EXH');
  const b = snapFromAdb(adb({ gate: '17', rev: ['2026-12-30 05:45Z', '2026-12-30 11:15+05:30'] }));
  const ev = diffSnaps(a, b, 'AI 505');
  assert.deepEqual(ev.map((e) => e.kind).sort(), ['delay', 'gate']);
  assert.match(ev.find((e) => e.kind === 'gate').title, /14 → 17/);
  assert.match(ev.find((e) => e.kind === 'delay').title, /11:15/);
  const c = snapFromAdb(adb({ gate: '17', status: 'Boarding', rev: ['2026-12-30 05:45Z', '2026-12-30 11:15+05:30'] }));
  assert.deepEqual(diffSnaps(b, c, 'AI 505').map((e) => e.kind), ['boarding']);
  const d = snapFromAdb(adb({ status: 'Arrived', belt: '7' }));
  assert.ok(diffSnaps(c, d, 'AI 505').some((e) => e.kind === 'landed' && /belt 7/.test(e.body)));
  assert.deepEqual(diffSnaps(a, a, 'AI 505'), []);
  const x = snapFromAdb(adb({ status: 'Canceled' }));
  assert.equal(diffSnaps(a, x, 'AI 505')[0].kind, 'cancelled');
});

test('check spacing stays inside a free tier', () => {
  const s = snapFromAdb(adb());
  assert.equal(nextCheckAt(s, s.depSched - 48 * HOUR), s.depSched - 36 * HOUR);
  assert.equal(nextCheckAt(s, s.depSched - 10 * HOUR), s.depSched - 7 * HOUR);
  assert.equal(nextCheckAt(s, s.depSched - 30 * MIN), s.depSched - 15 * MIN);
  assert.equal(nextCheckAt({ ...s, status: 'Landed' }, s.depSched), null);
  const n = estimateLookups(s, s.depSched - 30 * HOUR);
  assert.ok(n > 5 && n <= 30, `lookups ${n}`);
  assert.equal(boardingAt(s), s.depSched - 40 * MIN);
});

test('budgets and usage', () => {
  let u = null;
  for (let i = 0; i < 200; i++) u = bumpUsage(u, 'serpapi', T0);
  assert.equal(autoAllowed(u, 'serpapi', null, T0), false); // 50 kept back
  assert.equal(autoAllowed(u, 'aerodatabox', null, T0), true);
  assert.equal(autoAllowed(u, 'serpapi', null, Date.parse('2027-01-02T00:00:00Z')), true); // new month
  assert.deepEqual(mergeUsage({ month: '2026-12', counts: { serpapi: 4 } }, { month: '2026-12', counts: { serpapi: 6, aerodatabox: 2 } }).counts, { serpapi: 6, aerodatabox: 2 });
});

test('fare drops', () => {
  const q = { origin: { code: 'BLR', airports: ['BLR'] }, dest: { code: 'LON', airports: ['LHR', 'LGW'] }, date: '2027-02-14', maxStops: 1, cabin: 'economy', adults: 1 };
  const w = { q, baseline: 42000 };
  assert.equal(fareDrop(w, 41000), null);
  const d = fareDrop(w, 38500);
  assert.equal(d.kind, 'drop'); assert.match(d.title, /₹38,500/); assert.match(d.body, /8%/);
  assert.equal(fareDrop({ ...w, notifiedPrice: 38500 }, 38000), null);
  assert.equal(fareDrop({ ...w, target: 40000 }, 39900).kind, 'target');
  assert.equal(fareDrop({ ...w, target: 45000 }, 41500), null); // already under the target when you started watching
  assert.equal(inr(1234567), '₹12,34,567');
  const data = { best_flights: [{ price: 50000, flights: [{}, {}, {}] }, { price: 61000, flights: [{ airline: 'BA' }] }], other_flights: [{ price: 52000, flights: [{ airline: 'EK' }, {}], layovers: [{ overnight: true }] }] };
  assert.equal(cheapestFromSerp(data, q).price, 52000);
  assert.equal(cheapestFromSerp(data, { ...q, noOvernight: true }).price, 61000);
  assert.match(serpUrl(q, 'k'), /arrival_id=LHR%2CLGW/);
});

test('what\'s overhead geometry', () => {
  const me = { lat: 12.97, lon: 77.59 };
  const up = skyPosition(me, { lat: 12.97, lon: 77.59, altFt: 10000 });
  assert.ok(up.elev > 85);
  const far = skyPosition(me, { lat: 12.97 + 50 / 111, lon: 77.59, altFt: 35000 });
  assert.ok(Math.abs(far.elev - 11.8) < 1.2, `elev ${far.elev}`);
  assert.ok(far.brg < 1 || far.brg > 359);
  assert.equal(offBy(350, 10), 20);
  const demo = demoLocal(me, T0);
  assert.equal(demo.length, 9);
  assert.ok(demo.filter((a) => skyPosition(me, a).elev > 3).length >= 3);
});

test('airport boards', () => {
  const b = demoBoard('BLR', T0);
  assert.ok(b.departures.length > 60 && b.arrivals.length > 60);
  assert.deepEqual(demoBoard('BLR', T0), b);
  const s = boardStats(b.departures, T0);
  assert.ok(s.onTimePct > 40 && s.onTimePct <= 100);
  assert.ok(b.departures.some((r) => r.status === 'Boarding'));
  assert.ok(b.departures.every((r) => r.other.iata !== 'BLR'));
});

test('where\'s my plane', () => {
  const f = { flightLabel: 'AI 505', aircraft: 'A320neo · VT-EXH', status: 'Scheduled', depDelayMin: 0, dep: { iata: 'BLR', lat: 13.2, lon: 77.7, sched: new Date(T0 + 3 * HOUR), est: new Date(T0 + 3 * HOUR), tz: 'Asia/Kolkata' }, arr: { iata: 'DEL' } };
  assert.equal(minTurnMin('A320neo'), 35); assert.equal(minTurnMin('B787-9'), 70);
  const late = assessInbound(f, { arrSched: T0 + 2 * HOUR, arrEst: T0 + 3 * HOUR }, null, T0);
  assert.equal(late.likely, 35); assert.equal(late.tone, 'warn');
  const ok = assessInbound(f, { arrSched: T0 + HOUR, arrEst: T0 + HOUR }, null, T0);
  assert.equal(ok.likely, 0); assert.equal(ok.tone, 'ok');
  const here = assessInbound(f, null, { lat: 13.2, lon: 77.7, altFt: 0, onGround: true, gsKts: 0, hdg: 0 }, T0);
  assert.match(here.text, /already at BLR/);
});

test('background runner checks a followed flight and alerts on a gate change', async () => {
  const file = new URL('../dist/runners/background.js', import.meta.url);
  if (!existsSync(file)) return; // built by `npm run build`
  const handlers = {}, kv = {}, sent = [], urls = [];
  const ctx = { console, addEventListener: (n, f) => { handlers[n] = f; }, CapacitorKV: { get: (k) => ({ value: kv[k] }), set: (k, v) => { kv[k] = v; } }, CapacitorNotifications: { schedule: (a) => sent.push(...a) },
    fetch: async (url) => { urls.push(url); return { status: 200, json: async () => [adb({ gate: '17' })] }; } };
  vm.createContext(ctx); vm.runInContext(readFileSync(file, 'utf8'), ctx);
  const snap = snapFromAdb(adb({ gate: '14' }));
  const now = Date.now();
  const follow = { id: 'AI505|2026-12-30', label: 'AI 505', date: '2026-12-30', snap: { ...snap, depSched: now + 5 * HOUR, depEst: now + 5 * HOUR, arrSched: now + 8 * HOUR, arrEst: now + 8 * HOUR }, nextCheck: now - 1000, lastCheck: now - HOUR, sent: {} };
  await new Promise((r) => handlers.sync(r, r, { state: JSON.stringify({ keys: { aerodataboxKey: 'k' }, follows: [follow], watches: [], usage: null }) }));
  await new Promise((r) => handlers.check(r, r, {}));
  assert.match(urls[0], /flights\/number\/AI505\/2026-12-30/);
  assert.equal(sent.length, 1); assert.match(sent[0].title, /14 → 17/);
  const pulled = await new Promise((r) => handlers.pull(r, r, {}));
  const st = JSON.parse(pulled.state);
  assert.equal(st.follows[0].snap.depGate, '17'); assert.equal(st.usage.counts.aerodatabox, 1); assert.equal(st.feed.length, 1);
});
