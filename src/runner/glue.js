// Android background runner: runs about every 15 minutes with airside closed (Android decides the timing).
// Loaded after watchcore.js by scripts/build-runner.mjs. Only CapacitorKV, CapacitorNotifications and fetch are available here.
var STATE_KEY = 'airside.runner.state';
var MAX_CALLS = 6; // per run, to stay well inside the runner's time limit

function kvGet() {
  try { var r = CapacitorKV.get(STATE_KEY); var v = r && typeof r === 'object' ? r.value : r; return v ? JSON.parse(v) : {}; } catch (e) { return {}; }
}
function kvSet(s) { CapacitorKV.set(STATE_KEY, JSON.stringify(s)); }
function alertNow(id, title, body) {
  CapacitorNotifications.schedule([{ id: id, title: title, body: body || '', largeBody: body || '', smallIcon: 'ic_stat_airside', autoCancel: true }]);
}
async function getJson(url, headers) {
  var res = await fetch(url, { method: 'GET', headers: headers || {} });
  var status = res.status;
  if (status === 204) return { status: status, json: null };
  var json = null;
  try { json = typeof res.json === 'function' ? await res.json() : JSON.parse(await res.text()); } catch (e) { json = null; }
  return { status: status, json: json };
}
function feedPush(s, now, title, body, ref) {
  s.feed = [{ at: now, title: title, body: body || '', ref: ref }].concat(s.feed || []).slice(0, 40);
}

async function runChecks(s, now) {
  var calls = 0;
  var keys = s.keys || {};
  var follows = s.follows || [];
  for (var i = 0; i < follows.length; i++) {
    var f = follows[i];
    if (f.done || !f.snap) continue;
    // Boarding reminder needs no lookup.
    var bAt = boardingAt(f.snap), dep = f.snap.depEst || f.snap.depSched;
    if (bAt && !(f.sent && f.sent.boarding) && now >= bAt - 2 * MIN && now <= dep && !/cancel/i.test(f.snap.status)) {
      f.sent = Object.assign({}, f.sent, { boarding: true });
      if (!(f.boardingAlarm && Math.abs(f.boardingAlarm - bAt) < 5 * MIN)) {
        var bt = 'Boarding for ' + f.label + ' starts about now';
        var bb = 'Airlines usually start boarding ' + boardingLeadMin(f.snap) + ' min before the ' + (f.snap.depEstL || f.snap.depSchedL) + ' departure' + (f.snap.depGate ? '. Gate ' + f.snap.depGate : '') + '.';
        alertNow(notifId(f.id + '|boarding'), bt, bb); feedPush(s, now, bt, bb, f.id);
      }
    }
    if (!f.nextCheck || f.nextCheck > now || calls >= MAX_CALLS) continue;
    if (!keys.aerodataboxKey) continue;
    if (!autoAllowed(s.usage, 'aerodatabox', s.limits, now)) { f.note = 'Automatic checks paused: this month\'s lookup budget is used up.'; f.nextCheck = now + 6 * HOUR; continue; }
    var num = f.label.replace(/\s+/g, '');
    var r;
    try {
      calls++;
      r = await getJson('https://aerodatabox.p.rapidapi.com/flights/number/' + encodeURIComponent(num) + '/' + f.date + '?withAircraftImage=false&withLocation=false&dateLocalRole=Departure',
        { 'X-RapidAPI-Key': keys.aerodataboxKey, 'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com' });
      s.usage = bumpUsage(s.usage, 'aerodatabox', now);
    } catch (e) { f.note = 'Last background check failed (no connection).'; f.nextCheck = now + 30 * MIN; continue; }
    var x = r.json && (r.json.length !== undefined ? r.json[0] : r.json);
    if (r.status !== 200 || !x) { f.note = 'Last background check failed (' + r.status + ').'; f.nextCheck = now + 30 * MIN; f.lastCheck = now; continue; }
    var snap = snapFromAdb(x);
    var events = diffSnaps(f.snap, snap, f.label);
    for (var k = 0; k < events.length; k++) {
      alertNow(notifId(f.id + '|' + events[k].kind + '|' + now), events[k].title, events[k].body);
      feedPush(s, now, events[k].title, events[k].body, f.id);
    }
    f.events = events.map(function (e) { return { at: now, title: e.title, body: e.body, ref: f.id }; }).concat(f.events || []).slice(0, 12);
    if (/boarding/i.test(snap.status)) f.sent = Object.assign({}, f.sent, { boarding: true });
    var nx = nextCheckAt(snap, now);
    f.snap = snap; f.lastCheck = now; f.checks = (f.checks || 0) + 1; f.note = '';
    if (nx == null) { f.done = true; f.nextCheck = null; } else f.nextCheck = Math.max(nx, now + 10 * MIN);
  }

  var watches = s.watches || [];
  for (var j = 0; j < watches.length; j++) {
    var w = watches[j];
    if (w.done) continue;
    var due = fareNextCheck(w, now);
    if (due == null) { w.done = true; w.nextCheck = null; continue; }
    if (due > now || calls >= MAX_CALLS || !keys.serpapiKey) continue;
    if (!autoAllowed(s.usage, 'serpapi', s.limits, now)) { w.note = 'Automatic checks paused to keep 50 SerpApi searches a month for your own searches.'; continue; }
    var sr;
    try { calls++; sr = await getJson(serpUrl(w.q, keys.serpapiKey)); s.usage = bumpUsage(s.usage, 'serpapi', now); } catch (e) { w.note = 'Last background check failed (no connection).'; continue; }
    var best = sr.json && !sr.json.error ? cheapestFromSerp(sr.json, w.q) : null;
    w.lastCheck = now; w.checks = (w.checks || 0) + 1;
    if (!best) { w.note = 'Last background check found no fares.'; w.nextCheck = fareNextCheck(w, now); continue; }
    var ev = fareDrop(w, best.price);
    w.last = best.price; w.lowest = Math.min(w.lowest || best.price, best.price);
    w.history = (w.history || []).concat([{ at: now, price: best.price }]).slice(-60);
    w.note = ''; w.nextCheck = fareNextCheck(w, now);
    if (ev) { w.notifiedPrice = best.price; alertNow(notifId(w.id + '|' + now), ev.title, ev.body); feedPush(s, now, ev.title, ev.body, w.id); }
  }
  return calls;
}

addEventListener('check', async function (resolve, reject, args) {
  try {
    var s = kvGet();
    var now = Date.now();
    var calls = await runChecks(s, now);
    s.lastRun = now;
    kvSet(s);
    console.log('airside runner: checked, ' + calls + ' lookups');
    resolve();
  } catch (e) { console.error('airside runner failed: ' + e); resolve(); }
});

// The app hands over its list of followed flights and watches (and keys) whenever they change.
addEventListener('sync', function (resolve, reject, args) {
  try {
    var mine = kvGet();
    var inc = JSON.parse((args && args.state) || '{}');
    var newer = function (list, theirs) {
      return (theirs || []).map(function (it) {
        var m = (list || []).filter(function (x) { return x.id === it.id; })[0];
        return m && (m.lastCheck || 0) > (it.lastCheck || 0) ? m : it;
      });
    };
    var out = { keys: inc.keys || {}, limits: inc.limits || LIMITS, usage: mergeUsage(mine.usage, inc.usage), follows: newer(mine.follows, inc.follows), watches: newer(mine.watches, inc.watches), feed: mine.feed || [], lastRun: mine.lastRun };
    kvSet(out);
    resolve();
  } catch (e) { console.error('airside runner sync failed: ' + e); resolve(); }
});

// The app asks for what happened while it was closed.
addEventListener('pull', function (resolve, reject, args) {
  var s = kvGet();
  resolve({ state: JSON.stringify({ follows: s.follows || [], watches: s.watches || [], feed: s.feed || [], usage: s.usage || null, lastRun: s.lastRun || null }) });
});

addEventListener('test', function (resolve, reject, args) {
  try { alertNow(notifId('test' + Date.now()), 'airside test alert', 'Sent by the background checker, so alerts can reach you with airside closed.'); } catch (e) { console.error('airside runner test failed: ' + e); }
  resolve();
});
