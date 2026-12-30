// Flight alerts and fare drop alerts: what to check, when, and what to tell you.
import { getStatus } from './status.js';
import { serpRaw, estimate, applyFilters, canLiveFares } from './fares.js';
import { getState, setState, updateFollow, updateWatch, addFeed, limitsFor } from './watchstore.js';
import { diffSnaps, nextCheckAt, boardingAt, boardingLeadMin, autoAllowed, notifId, fareNextCheck, fareDrop, cheapestFromSerp, mergeUsage, estimateLookups, addMinHHMM, MIN, HOUR } from './watchcore.js';
import { notify, scheduleAt, cancelScheduled, runnerSync, runnerPull } from './notify.js';
import { fmtTime } from './geo.js';
import { isNative } from './platform.js';

const DEMO_GAP = 2 * MIN; // demo items move on every 2 minutes so you can see what alerts look like
const t = (d, tz) => (d ? fmtTime(d, tz) : '');
const statusApi = (settings) => (settings.statusProvider === 'aviationstack' ? 'aviationstack' : 'aerodatabox');
export const statusLive = (settings) => !!(settings.statusProvider === 'aviationstack' ? settings.aviationstackKey : settings.aerodataboxKey);

/** Normalised flight (status.js) -> compact snapshot (watchcore.js). */
export function snapOf(f) {
  const ms = (d) => (d ? d.getTime() : null);
  const reg = (f.aircraft || '').split('·').map((x) => x.trim()).find((x) => /^[A-Z0-9]{1,2}-?[A-Z0-9]{2,5}$/.test(x) && /\d|-/.test(x)) || '';
  return {
    status: f.status, depIata: f.dep.iata, arrIata: f.arr.iata, arrCity: f.arr.city,
    depSched: ms(f.dep.sched), depEst: ms(f.dep.est || f.dep.sched), depAct: ms(f.dep.actual),
    arrSched: ms(f.arr.sched), arrEst: ms(f.arr.est || f.arr.sched), arrAct: ms(f.arr.actual),
    depSchedL: t(f.dep.sched, f.dep.tz), depEstL: t(f.dep.est || f.dep.sched, f.dep.tz), depActL: t(f.dep.actual, f.dep.tz),
    arrEstL: t(f.arr.est || f.arr.sched, f.arr.tz), arrActL: t(f.arr.actual, f.arr.tz),
    depGate: f.dep.gate || '', depTerm: f.dep.terminal || '', arrTerm: f.arr.terminal || '', arrBelt: f.arr.belt || '',
    model: (f.aircraft || '').split('·')[0].trim(), reg,
  };
}

// Demo flights stand still, so demo follows play out a short script: gate change, longer delay, boarding.
function demoTwist(s, n) {
  const x = { ...s };
  if (n >= 1 && x.depGate) x.depGate = /^\d+$/.test(x.depGate) ? String(+x.depGate + 3) : x.depGate.replace(/\d+$/, (d) => String(+d + 2));
  if (n >= 2 && !x.depAct && x.depEst) { x.depEst += 20 * MIN; x.depEstL = addMinHHMM(x.depEstL, 20); x.arrEst += 20 * MIN; x.arrEstL = addMinHHMM(x.arrEstL, 20); }
  if (n >= 3 && !/cancel|landed|in air/i.test(x.status)) x.status = 'Boarding';
  return x;
}

export const followId = (label, date) => `${label.replace(/\s+/g, '')}|${date}`;
export const isFollowed = (label, date) => getState().follows.some((f) => f.id === followId(label, date) && !f.done);

export function follow(settings, flight, date, demo) {
  const id = followId(flight.flightLabel, date);
  const snap = snapOf(flight);
  const now = Date.now();
  const item = {
    id, label: flight.flightLabel, date, demo: !!demo, provider: demo ? 'demo' : statusApi(settings),
    route: `${flight.dep.iata} → ${flight.arr.iata}`, airlineIata: flight.airlineIata, depTz: flight.dep.tz,
    snap, checks: 0, lastCheck: now, nextCheck: demo ? now + DEMO_GAP : nextCheckAt(snap, now), addedAt: now, sent: {}, events: [], done: false,
    cost: demo ? 0 : estimateLookups(snap, now),
  };
  setState((s) => ({ ...s, follows: [item, ...s.follows.filter((f) => f.id !== id)] }));
  addFeed([{ at: now, title: `Following ${item.label}`, body: `${item.route}. airside will tell you about delays, gate changes and boarding.`, ref: id }]);
  planBoarding(item, snap);
  return item;
}
export function unfollow(id) {
  const f = getState().follows.find((x) => x.id === id);
  if (f) cancelScheduled(notifId(`${id}|boarding`));
  setState((s) => ({ ...s, follows: s.follows.filter((x) => x.id !== id) }));
}

async function planBoarding(item, snap) {
  if (!isNative() || item.sent?.boarding) return;
  const at = boardingAt(snap);
  if (!at || (item.boardingAlarm && Math.abs(item.boardingAlarm - at) < 2 * MIN)) return;
  const ok = await scheduleAt({ id: notifId(`${item.id}|boarding`), title: `Boarding for ${item.label} starts about now`, body: boardingBody(item, snap), at });
  if (ok) updateFollow(item.id, { boardingAlarm: at });
}
const boardingBody = (item, s) => `Airlines usually start boarding ${boardingLeadMin(s)} min before the ${s.depEstL || s.depSchedL} departure${s.depGate ? `. Gate ${s.depGate}` : ''}${s.depTerm ? `, terminal ${s.depTerm}` : ''}.`;

export async function checkFollow(settings, item, { force = false } = {}) {
  const now = Date.now();
  const st = getState();
  if (!item.demo && !force && statusLive(settings) && !autoAllowed(st.usage, statusApi(settings), limitsFor(settings), now)) {
    updateFollow(item.id, { note: 'Automatic checks paused: this month\'s lookup budget is used up. You can still check by hand.', nextCheck: now + 6 * HOUR });
    return [];
  }
  let r;
  try { r = await getStatus(settings, item.label, item.date, null); } catch (e) {
    updateFollow(item.id, { note: `Last check failed: ${e.message}`, nextCheck: now + 30 * MIN, lastCheck: now });
    return [];
  }
  const n = (item.checks || 0) + 1;
  let snap = snapOf(r.flight);
  if (r.demo) snap = demoTwist(snap, n);
  const events = diffSnaps(item.snap, snap, item.label);
  const next = r.demo ? (n < 4 ? now + DEMO_GAP : null) : Math.max(nextCheckAt(snap, now) ?? 0, now + 10 * MIN);
  const ended = r.demo ? false : nextCheckAt(snap, now) == null;
  const feed = events.map((e) => ({ at: now, title: e.title, body: e.body, ref: item.id, demo: r.demo }));
  updateFollow(item.id, (f) => ({
    snap, checks: n, lastCheck: now, nextCheck: ended ? null : next, done: ended, note: r.demo && n >= 3 ? 'Demo follow finished. Add a flight status key in Settings for real alerts.' : '',
    sent: /boarding/i.test(snap.status) ? { ...f.sent, boarding: true } : f.sent,
    events: [...feed, ...(f.events || [])].slice(0, 12),
  }));
  addFeed(feed);
  for (const e of events) await notify({ id: notifId(`${item.id}|${e.kind}|${now}`), title: e.title, body: e.body, tag: `${item.id}|${e.kind}` });
  if (events.some((e) => e.kind === 'delay') || !item.boardingAlarm) planBoarding({ ...item, sent: item.sent || {} }, snap);
  return events;
}

/* ---------------- Fare watches ---------------- */
const qLabel = (q) => {
  const when = q.date ? new Date(q.date + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : q.month ? new Date(q.month + '-01T00:00').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : 'any date';
  return `${q.origin.code} → ${q.dest.code} · ${when}`;
};
export const watchKey = (q) => [q.origin.code, q.dest.code, q.date || q.month || '', q.maxStops ?? '', q.cabin, q.adults, q.noOvernight ? 1 : 0].join('|');
const plainQ = (q) => ({ origin: q.origin, dest: q.dest, date: q.date, month: q.month, maxStops: q.maxStops, budget: q.budget, noOvernight: q.noOvernight, cabin: q.cabin, adults: q.adults });

export function watchRoute(settings, q, options, live) {
  const ok = options.filter((o) => !o.filteredOut);
  const cheapest = ok.length ? Math.min(...ok.map((o) => o.price)) : null;
  const now = Date.now();
  const demo = !(live && canLiveFares(settings));
  const target = q.budget ? Math.round(q.budget.amount * ({ INR: 1, USD: 88, EUR: 102, GBP: 117, AED: 24, SGD: 68 }[q.budget.currency] || 1)) : null;
  const w = {
    id: watchKey(q), q: plainQ(q), label: qLabel(q), freq: 'daily', demo, baseline: cheapest, last: cheapest, lowest: cheapest, target,
    history: cheapest ? [{ at: now, price: cheapest }] : [], checks: 0, lastCheck: now, nextCheck: demo ? now + DEMO_GAP : now + 24 * HOUR, createdAt: now, done: false,
  };
  setState((s) => ({ ...s, watches: [w, ...s.watches.filter((x) => x.id !== w.id)] }));
  addFeed([{ at: now, title: `Watching ${w.label}`, body: cheapest ? `Lowest now ${Math.round(cheapest).toLocaleString('en-IN')} rupees. airside tells you when it drops.` : 'airside tells you when fares drop.', ref: w.id }]);
  return w;
}
export const unwatch = (id) => setState((s) => ({ ...s, watches: s.watches.filter((w) => w.id !== id) }));
export const isWatched = (q) => !!q?.origin && !!q?.dest && getState().watches.some((w) => w.id === watchKey(q));
export function setWatchFreq(id, freq) { updateWatch(id, (w) => ({ freq, nextCheck: w.demo ? w.nextCheck : fareNextCheck({ ...w, freq }, Date.now()) })); }

const DEMO_STEPS = [1, 0.98, 0.9, 0.93, 0.86];
export async function checkWatch(settings, w, { force = false } = {}) {
  const now = Date.now();
  let price = null, liveNote = '';
  const n = (w.checks || 0) + 1;
  if (w.demo || !canLiveFares(settings)) {
    const base = w.baseline || Math.min(...applyFilters(w.q, estimate(w.q)).filter((o) => !o.filteredOut).map((o) => o.price));
    price = Math.round((base * DEMO_STEPS[Math.min(n, DEMO_STEPS.length - 1)]) / 100) * 100;
    if (!w.demo) liveNote = 'No live fares here (needs a SerpApi key, and a proxy on the website), so this is an estimate.';
  } else {
    if (!force && !autoAllowed(getState().usage, 'serpapi', limitsFor(settings), now)) {
      updateWatch(w.id, { note: 'Automatic checks paused to keep 50 SerpApi searches a month for your own searches.', nextCheck: now + 24 * HOUR });
      return null;
    }
    try { price = cheapestFromSerp(await serpRaw(settings, w.q), w.q)?.price || null; } catch (e) {
      updateWatch(w.id, { note: `Last check failed: ${e.message}`, lastCheck: now, nextCheck: now + 6 * HOUR });
      return null;
    }
  }
  const ev = fareDrop(w, price);
  const next = w.demo ? (n < 4 ? now + DEMO_GAP : null) : fareNextCheck({ ...w, lastCheck: now }, now);
  updateWatch(w.id, (x) => ({
    checks: n, lastCheck: now, nextCheck: next, done: !w.demo && next == null, last: price ?? x.last, lowest: price ? Math.min(x.lowest || price, price) : x.lowest,
    history: price ? [...(x.history || []), { at: now, price }].slice(-60) : x.history, notifiedPrice: ev ? price : x.notifiedPrice,
    note: liveNote || (w.demo && n >= 3 ? 'Demo watch finished. Add a SerpApi key in Settings to watch real fares.' : ''),
  }));
  if (ev) {
    addFeed([{ at: now, title: ev.title, body: ev.body, ref: w.id, demo: w.demo }]);
    await notify({ id: notifId(`${w.id}|${now}`), title: ev.title, body: ev.body, tag: w.id });
  }
  return ev;
}

/* ---------------- The loop ---------------- */
let running = false;
export async function runDue(settings) {
  if (running) return;
  running = true;
  try {
    const now = Date.now();
    for (const f of getState().follows) {
      if (f.done) continue;
      if (f.nextCheck && f.nextCheck <= now) await checkFollow(settings, f);
      const cur = getState().follows.find((x) => x.id === f.id);
      if (cur) await boardingTick(cur, now);
    }
    for (const w of getState().watches) if (!w.done && w.nextCheck && w.nextCheck <= now) await checkWatch(settings, w);
  } finally { running = false; }
}
async function boardingTick(f, now) {
  const s = f.snap; if (!s || f.sent?.boarding || f.done) return;
  const at = boardingAt(s), dep = s.depEst || s.depSched;
  if (!at || now < at - 2 * MIN || now > dep || /cancel/i.test(s.status)) return;
  updateFollow(f.id, (x) => ({ sent: { ...x.sent, boarding: true } }));
  if (f.boardingAlarm && Math.abs(f.boardingAlarm - at) < 5 * MIN) return; // the phone's own reminder covers it
  const title = `Boarding for ${f.label} starts about now`, body = boardingBody(f, s);
  addFeed([{ at: now, title, body, ref: f.id }]);
  await notify({ id: notifId(`${f.id}|boarding`), title, body });
}

/* ---------------- Android background runner ---------------- */
export function runnerPayload(settings) {
  const st = getState();
  return {
    keys: { aerodataboxKey: settings.statusProvider === 'aerodatabox' ? settings.aerodataboxKey : '', serpapiKey: settings.serpapiKey },
    limits: limitsFor(settings), usage: st.usage,
    follows: st.follows.filter((f) => !f.demo && !f.done && f.provider === 'aerodatabox'),
    watches: st.watches.filter((w) => !w.demo && !w.done),
    feedSince: Date.now(),
  };
}
export async function pullFromRunner() {
  const r = await runnerPull();
  if (!r || typeof r !== 'object') return false;
  setState((s) => {
    const pick = (mine, theirs) => (theirs && (theirs.lastCheck || 0) > (mine.lastCheck || 0) ? { ...mine, ...theirs } : mine);
    const follows = s.follows.map((f) => pick(f, (r.follows || []).find((x) => x.id === f.id)));
    const watches = s.watches.map((w) => pick(w, (r.watches || []).find((x) => x.id === w.id)));
    const seen = new Set(s.feed.map((x) => `${x.at}|${x.title}`));
    const feed = [...(r.feed || []).filter((x) => !seen.has(`${x.at}|${x.title}`)), ...s.feed].sort((a, b) => b.at - a.at).slice(0, 40);
    return { ...s, follows, watches, feed, usage: mergeUsage(s.usage, r.usage) };
  });
  return true;
}
export const pushToRunner = (settings) => runnerSync(runnerPayload(settings));
