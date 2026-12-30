import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, ExternalLink, Search, Info, Bell, BellRing, RefreshCw, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { useWatchState } from '../lib/watchstore.js';
import { watchRoute, unwatch, watchKey, checkWatch, setWatchFreq } from '../lib/alerts.js';
import { usedThisMonth, LIMITS, SERP_RESERVE, FARE_FREQ } from '../lib/watchcore.js';
import { notifPermission, requestNotif } from '../lib/notify.js';
import { Spinner } from '../components/ui.jsx';
import { parseQuery, estimate, applyFilters, deepLinks, serpFares, whenLabel, fmtMoney, canLiveFares } from '../lib/fares.js';
import { airlineByIata } from '../lib/airlines.js';
import { BY_IATA } from '../lib/airports.js';
import { fmtDur } from '../lib/geo.js';

const EXAMPLES = [
  'BLR to Tokyo in October, max 1 stop, under ₹65,000, no overnight layovers',
  'Bengaluru to Delhi on 14 Feb, nonstop',
  'Mumbai to London in May under £600, max 1 stop',
  'DEL to Singapore next month, budget 25k',
];
const SEG = [['Home → airport', '#64748B'], ['Airport buffer', '#F59E0B'], ['Flying + layovers', '#22D3EE'], ['Arrival formalities', '#A78BFA'], ['Airport → stay', '#34D399']];

export default function FareTab({ settings, onOpenSettings }) {
  const [text, setText] = useState(() => localStorage.getItem('airside.fareQuery') || EXAMPLES[0]);
  const [q, setQ] = useState(null);
  const [opts, setOpts] = useState([]);
  const [live, setLive] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = async (t = text) => {
    setBusy(true); setErr(''); setNote('');
    try { localStorage.setItem('airside.fareQuery', t); } catch { /* */ }
    const p = await parseQuery(settings, t);
    if (p.geminiError) setNote(`Gemini didn't answer (${p.geminiError}), so airside read the search itself.`);
    if (!p.origin || !p.dest) { setQ(p); setOpts([]); setErr('I couldn\'t find both a departure and a destination. Try "BLR to Tokyo in October".'); setBusy(false); return; }
    setQ(p);
    let list = null;
    if (canLiveFares(settings)) {
      try { list = await serpFares(settings, p); setLive(true); } catch (e) { setNote((n) => `${n ? n + ' ' : ''}Live fares failed: ${e.message} Showing estimates instead.`); }
    }
    if (!list) { list = estimate(p); setLive(false); }
    setOpts(applyFilters(p, list));
    setBusy(false);
  };
  useEffect(() => { run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const links = q && q.origin && q.dest ? deepLinks(q) : null;
  const cur = q?.budget?.currency || 'INR';
  const intl = q?.origin && q?.dest && BY_IATA[q.origin.airports[0]]?.country !== BY_IATA[q.dest.airports[0]]?.country;

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden">
      <div className="max-w-[1240px] mx-auto p-3.5 sm:p-5">
        <form onSubmit={(e) => { e.preventDefault(); run(); }} className="field !min-h-[54px] border-cyan/35 shadow-[0_0_0_4px_rgba(34,211,238,.06)]">
          <Sparkles size={18} className="text-cyan shrink-0" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Where to? e.g. BLR to Tokyo in October, max 1 stop" aria-label="Describe your trip" className="!text-[15px]" enterKeyHint="search" />
          <button className="btn btn-pri !min-h-[38px] shrink-0" disabled={busy}>{busy ? <Spinner /> : <Search size={15} />}<span className="hidden sm:inline">Scout</span></button>
        </form>
        <div className="flex flex-wrap gap-1.5 mt-2.5">
          {EXAMPLES.slice(1).map((x) => <button key={x} className="text-[12px] text-tx3 hover:text-cyan underline-offset-2 hover:underline" onClick={() => { setText(x); run(x); }}>{x}</button>)}
        </div>

        {q && (
          <div className="flex flex-wrap gap-1.5 my-3.5">
            {q.origin && <span className="chip chip-cy">From {q.origin.code}{q.origin.airports.length > 1 ? ` (${q.origin.airports.join(', ')})` : ''}</span>}
            {q.dest && <span className="chip chip-cy">To {q.dest.label} ({q.dest.airports.join(', ')})</span>}
            <span className="chip chip-cy">{whenLabel(q)}</span>
            {q.maxStops != null && <span className="chip chip-cy">{q.maxStops === 0 ? 'Nonstop' : `≤ ${q.maxStops} stop${q.maxStops > 1 ? 's' : ''}`}</span>}
            {q.budget && <span className="chip chip-cy">≤ {new Intl.NumberFormat(q.budget.currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: q.budget.currency, maximumFractionDigits: 0 }).format(q.budget.amount)}</span>}
            {q.noOvernight && <span className="chip chip-cy">No overnight layovers</span>}
            {q.cabin !== 'economy' && <span className="chip chip-cy">{q.cabin.replace('_', ' ')}</span>}
            {q.adults > 1 && <span className="chip chip-cy">{q.adults} adults</span>}
            <span className="chip">Read by {q.by === 'gemini' ? 'Gemini' : 'airside'}</span>
          </div>
        )}
        {q?.origin && q?.dest && <WatchBar q={q} opts={opts} live={live} settings={settings} busy={busy} />}
        {err && <div className="err my-3">{err}</div>}
        {note && <div className="note my-3">{note} {/proxy|CORS/i.test(note) && <button className="underline" onClick={onOpenSettings}>Settings</button>}</div>}

        {q?.origin && q?.dest && (
          <div className="grid grid-cols-1 gap-4 items-start lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <div className="card overflow-hidden">
              <div className="card-h">{live ? 'Live fares · SerpApi' : 'Estimated options'}<span className="flex-1" />{!live && <span className="badge !text-[9.5px]"><i />ESTIMATES</span>}</div>
              {opts.length === 0 && !busy && <p className="p-4 text-sm text-tx2">No routings to show. Try the links below.</p>}
              {opts.map((o, i) => <FareRow key={i} o={o} cur={cur} />)}
              {!live && <p className="px-4 py-3 text-[11.5px] text-tx3 border-t border-line flex gap-1.5 leading-relaxed"><Info size={13} className="shrink-0 mt-0.5" />Estimates from distance, season and typical routings, not real prices or schedules. Check the links for live fares{settings.serpapiKey ? '' : ', or add a SerpApi key and proxy in Settings'}.</p>}
              {links && (
                <div className="flex gap-2 p-3.5 border-t border-line flex-wrap">
                  <a className="btn btn-pri flex-1" href={links.google} target="_blank" rel="noreferrer"><ExternalLink size={15} />Google Flights</a>
                  <a className="btn flex-1" href={links.skyscanner} target="_blank" rel="noreferrer"><ExternalLink size={15} />Skyscanner</a>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-4 min-w-0">
              <WatchList settings={settings} />
              <DoorToDoor opts={opts.filter((o) => !o.filteredOut).slice(0, 3)} intl={intl} dest={q.dest.label} />
            </div>
          </div>
        )}
        {!(q?.origin && q?.dest) && <div className="mt-4 max-w-[520px]"><WatchList settings={settings} /></div>}
      </div>
    </div>
  );
}

function FareRow({ o, cur }) {
  const al = airlineByIata(o.carrier);
  const tagCls = { 'Best balance': 'text-mint', Fastest: 'text-cyan', Cheapest: 'text-amber' }[o.tag] || 'text-tx3';
  const lay = o.layovers?.length ? o.layovers.map((m, i) => `${fmtDur(m)} in ${BY_IATA[o.path[i + 1]]?.city || o.path[i + 1]}`).join(', ') : '';
  return (
    <div className={`grid grid-cols-[auto_1fr] sm:grid-cols-[auto_1fr_auto] gap-x-3.5 gap-y-1 items-center px-4 py-3.5 border-b border-line last:border-b-0 ${o.filteredOut ? 'opacity-45' : ''}`}>
      <div className="w-10 h-10 rounded-[10px] grid place-items-center font-mono font-bold text-[12px] text-white row-span-2 sm:row-span-1" style={{ background: al?.color || '#334155' }} title={al?.name || o.carrierName}>{o.carrier || '✈'}</div>
      <div className="min-w-0">
        <div className="font-mono font-semibold text-[15px]">{o.path.filter(Boolean).join(' → ')}</div>
        <div className="text-[12px] text-tx2 mt-0.5">{o.stops === 0 ? 'Nonstop' : `${o.stops} stop`}{lay ? ` · ${lay}` : ''} · {fmtDur(o.minutes)}{o.overnight ? ' · overnight layover' : ''}{o.depText ? ` · departs ${o.depText.slice(-5)}` : ''}</div>
      </div>
      <div className="sm:text-right flex sm:block items-baseline gap-2">
        <div className="font-mono font-bold text-[18px]">{o.estimated ? '~' : ''}{fmtMoney(o.price, cur)}</div>
        <div className={`text-[11px] ${o.filteredOut ? 'text-tx3' : tagCls}`}>{o.filteredOut ? `Filtered out: ${o.filteredOut}` : o.tag || (al?.name || o.carrierName || '')}</div>
      </div>
    </div>
  );
}

function MinField({ label, value, onChange, hint }) {
  return (
    <label className="flex flex-col gap-1.5 min-w-0">
      <span className="lbl truncate">{label}</span>
      <span className="field !min-h-[40px] !px-2.5">
        <input type="number" inputMode="numeric" min="0" max="900" step="5" value={value} onChange={(e) => onChange(Math.max(0, Math.min(900, +e.target.value || 0)))} className="font-mono !h-9 w-14 !flex-none" />
        <span className="text-tx3 text-xs font-mono truncate">{hint || 'min'}</span>
      </span>
    </label>
  );
}

function DoorToDoor({ opts, intl, dest }) {
  const [v, setV] = useState(() => { try { return JSON.parse(localStorage.getItem('airside.d2d')) || null; } catch { return null; } });
  const vals = v || { home: 75, buffer: intl ? 180 : 90, arrival: intl ? 60 : 20, stay: 60 };
  useEffect(() => { if (!v) return; try { localStorage.setItem('airside.d2d', JSON.stringify(v)); } catch { /* */ } }, [v]);
  useEffect(() => { if (!v) return; setV((x) => ({ ...x, buffer: intl ? Math.max(x.buffer, 150) : x.buffer })); }, [intl]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (n) => setV({ ...vals, [k]: n });
  const rows = useMemo(() => opts.map((o) => {
    const segs = [vals.home, vals.buffer, o.minutes, vals.arrival, vals.stay];
    return { o, segs, total: segs.reduce((a, b) => a + b, 0) };
  }), [opts, vals.home, vals.buffer, vals.arrival, vals.stay]);
  const maxT = Math.max(1, ...rows.map((r) => r.total));
  return (
    <div className="card">
      <div className="card-h">Door-to-door time</div>
      <div className="grid grid-cols-2 gap-2.5 p-3.5">
        <MinField label="Home → airport" value={vals.home} onChange={set('home')} />
        <MinField label="Security buffer" value={vals.buffer} onChange={set('buffer')} hint={intl ? 'min · intl' : 'min'} />
        <MinField label="Arrival formalities" value={vals.arrival} onChange={set('arrival')} hint={intl ? 'min · immigration' : 'min · bags'} />
        <MinField label={`Airport → stay`} value={vals.stay} onChange={set('stay')} />
      </div>
      <div className="px-3.5 pb-4 flex flex-col gap-3">
        {rows.length === 0 && <p className="text-sm text-tx2">No options match your filters yet.</p>}
        {rows.map(({ o, segs, total }, i) => (
          <div key={i}>
            <div className="flex justify-between font-mono font-semibold text-[12.5px] mb-1.5"><span className="truncate">{o.carrier} {o.stops ? `via ${o.path.slice(1, -1).join(', ')}` : 'nonstop'}</span><span className="text-cyan shrink-0 ml-2">{fmtDur(total)}</span></div>
            <div className="flex h-[26px] rounded-md overflow-hidden" style={{ width: `${(total / maxT) * 100}%` }}>
              {segs.map((s, j) => <span key={j} title={`${SEG[j][0]}: ${fmtDur(s)}`} className="flex items-center justify-center font-mono text-[10px] font-bold text-[#04121A] overflow-hidden whitespace-nowrap" style={{ width: `${(s / total) * 100}%`, background: SEG[j][1] }}>{j === 2 && s / total > 0.25 ? fmtDur(s) : ''}</span>)}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10.5px] text-tx2">{SEG.map(([n, c]) => <span key={n} className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-sm inline-block" style={{ background: c }} />{n}</span>)}</div>
        {rows.length > 1 && <p className="text-xs text-tx2">Door to door to {dest}, the quickest option saves {fmtDur(Math.max(...rows.map((r) => r.total)) - Math.min(...rows.map((r) => r.total)))} over the slowest.</p>}
      </div>
    </div>
  );
}

const MONTH = () => new Date().toLocaleDateString('en-GB', { month: 'long' });
function WatchBar({ q, opts, live, settings, busy }) {
  const st = useWatchState();
  const id = watchKey(q);
  const on = st.watches.some((w) => w.id === id);
  const used = usedThisMonth(st.usage, 'serpapi', Date.now());
  const [msg, setMsg] = useState('');
  const toggle = async () => {
    if (on) { unwatch(id); setMsg(''); return; }
    watchRoute(settings, q, opts, live);
    let p = await notifPermission();
    if (p === 'prompt') p = await requestNotif();
    setMsg(p === 'denied' ? 'Notifications are blocked, so drops show inside airside only.' : live ? 'Checked once a day, one SerpApi search each time.' : 'Demo watch: estimated prices move every couple of minutes so you can see an alert.');
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-3.5">
      <button className={`btn ${on ? 'border-cyan/50 text-cyan bg-cyan/[.06]' : ''}`} onClick={toggle} disabled={busy || !opts.length} aria-pressed={on}>
        {on ? <BellRing size={15} /> : <Bell size={15} />}{on ? 'Watching this route' : 'Watch for price drops'}
      </button>
      {settings.serpapiKey && <BudgetMeter used={used} />}
      {msg && <span className="text-[12px] text-tx3 w-full sm:w-auto">{msg}</span>}
    </div>
  );
}

function BudgetMeter({ used }) {
  const pct = Math.min(100, (used / LIMITS.serpapi) * 100);
  return (
    <div className="flex items-center gap-2 font-mono text-[11.5px] text-tx2" title={`Automatic checks stop at ${LIMITS.serpapi - SERP_RESERVE}, keeping ${SERP_RESERVE} for your own searches.`}>
      <span className="w-24 h-1.5 rounded bg-line2 overflow-hidden relative"><i className={`absolute inset-y-0 left-0 ${pct > 80 ? 'bg-coral' : pct > 60 ? 'bg-amber' : 'bg-cyan'}`} style={{ width: `${pct}%` }} /><i className="absolute inset-y-0 w-px bg-tx3" style={{ left: `${((LIMITS.serpapi - SERP_RESERVE) / LIMITS.serpapi) * 100}%` }} /></span>
      SerpApi {used} of {LIMITS.serpapi} searches used in {MONTH()}
    </div>
  );
}

function Spark({ pts }) {
  if (pts.length < 2) return <span className="w-[84px]" />;
  const ys = pts.map((p) => p.price), lo = Math.min(...ys), hi = Math.max(...ys), W = 84, H = 26;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * W).toFixed(1)},${(H - 3 - ((p.price - lo) / Math.max(1, hi - lo)) * (H - 6)).toFixed(1)}`).join(' ');
  return <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><path d={d} fill="none" stroke={ys[ys.length - 1] <= ys[0] ? '#34D399' : '#F87171'} strokeWidth="1.6" /></svg>;
}

export function WatchList({ settings, bare = false }) {
  const st = useWatchState();
  const [busyId, setBusyId] = useState(null);
  if (!st.watches.length) return null;
  const liveCount = st.watches.filter((w) => !w.demo && !w.done).reduce((n, w) => n + Math.round((30 * 24 * 3600e3) / (FARE_FREQ[w.freq] || FARE_FREQ.daily)), 0);
  return (
    <div className={bare ? 'tbox !p-0 overflow-hidden' : 'card overflow-hidden'}>
      <div className={`card-h ${bare ? 'hidden' : ''}`}><Bell size={13} className="text-cyan" />Price watches<span className="flex-1" />{liveCount > 0 && <span className="normal-case tracking-normal font-medium text-tx3">≈{liveCount} searches / month</span>}</div>
      {st.watches.map((w) => {
        const diff = w.last && w.baseline ? w.last - w.baseline : 0;
        return (
          <div key={w.id} className="px-4 py-3 border-b border-line last:border-0">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-mono font-semibold text-[13.5px] truncate">{w.label}</div>
                <div className="text-[12px] text-tx2 mt-0.5 flex items-center gap-1.5">
                  <span className="font-mono text-tx font-semibold">{w.last ? fmtMoney(w.last) : '—'}</span>
                  {diff !== 0 && <span className={`flex items-center gap-0.5 font-mono ${diff < 0 ? 'text-mint' : 'text-coral'}`}>{diff < 0 ? <TrendingDown size={12} /> : <TrendingUp size={12} />}{fmtMoney(Math.abs(diff))}</span>}
                  {w.demo && <span className="text-tx3">· demo</span>}{w.done && <span className="text-tx3">· ended</span>}
                </div>
              </div>
              <Spark pts={w.history || []} />
            </div>
            <div className="flex items-center gap-2 mt-2">
              <select value={w.freq} onChange={(e) => setWatchFreq(w.id, e.target.value)} className="bg-panel2 border border-line2 rounded-md text-[12px] px-2 py-1.5" aria-label="How often to check" disabled={w.demo}>
                <option value="daily">Daily</option><option value="2d">Every 2 days</option><option value="weekly">Weekly</option>
              </select>
              <span className="flex-1 text-[11px] text-tx3 truncate">{w.note || (w.nextCheck ? `Next check ${new Date(w.nextCheck).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : '')}</span>
              <button className="text-tx3 hover:text-cyan p-1" disabled={busyId === w.id} onClick={async () => { setBusyId(w.id); await checkWatch(settings, w, { force: true }); setBusyId(null); }} aria-label={`Check ${w.label} now`}>{busyId === w.id ? <Spinner size={13} /> : <RefreshCw size={14} />}</button>
              <button className="text-tx3 hover:text-coral p-1" onClick={() => unwatch(w.id)} aria-label={`Stop watching ${w.label}`}><Trash2 size={14} /></button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
