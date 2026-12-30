import React, { useEffect, useMemo, useState } from 'react';
import { Search, RefreshCw, PlaneTakeoff, PlaneLanding, Sun, Cloud, CloudRain, CloudFog, CloudLightning, Snowflake, Wind, Eye, Droplets, Info } from 'lucide-react';
import { Spinner } from '../components/ui.jsx';
import { getBoard, getWeather, boardStats, airlineColor } from '../lib/boards.js';
import { BY_IATA, searchAirports } from '../lib/airports.js';
import { fmtTime, tzAbbr, cardinal } from '../lib/geo.js';
import { getRecent, pushRecent } from '../lib/storage.js';
import { useWatchState, limitsFor } from '../lib/watchstore.js';
import { usedThisMonth } from '../lib/watchcore.js';

const START = ['BLR', 'DEL', 'BOM', 'MAA', 'HYD'];
const WX_ICON = { sun: Sun, cloud: Cloud, rain: CloudRain, fog: CloudFog, storm: CloudLightning, snow: Snowflake };
const kindOf = (c) => (c == null ? 'cloud' : c >= 95 ? 'storm' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow' : c >= 51 ? 'rain' : c >= 45 ? 'fog' : c >= 2 ? 'cloud' : 'sun');
const STATUS_CLS = (r) => (r.cancelled ? 'chip-rd' : /departed|landed|arrived|en route/i.test(r.status) ? 'chip-gr' : /delayed/i.test(r.status) || r.delayMin >= 15 ? 'chip-am' : /boarding|gate closed|approaching|check-in/i.test(r.status) ? 'chip-cy' : '');
const LEVEL_CLS = { Low: 'text-mint', Moderate: 'text-amber', High: 'text-coral', 'No data': 'text-tx3' };
const localDate = (ms, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

export default function AirportTab({ settings, onOpenStatus, onOpenSettings }) {
  const [iata, setIata] = useState(() => localStorage.getItem('airside.airport') || 'BLR');
  const [q, setQ] = useState('');
  const [board, setBoard] = useState(null);
  const [wx, setWx] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [dir, setDir] = useState('D');
  const [recent, setRecent] = useState(() => { const r = getRecent('airports'); return [...r, ...START.filter((x) => !r.includes(x))].slice(0, 6); });
  const [now, setNow] = useState(Date.now());
  const ap = BY_IATA[iata] || { iata, name: iata, city: iata, tz: 'UTC' };
  const st = useWatchState();
  const api = settings.statusProvider === 'aviationstack' ? 'aviationstack' : 'aerodatabox';

  const load = async (code = iata, force = false) => {
    setBusy(true); setErr('');
    try { setBoard(await getBoard(settings, code, { force })); } catch (e) { setErr(e.message); setBoard(null); }
    setBusy(false); setNow(Date.now());
  };
  useEffect(() => { load(iata); setWx(null); getWeather(BY_IATA[iata]).then(setWx).catch(() => setWx(null)); }, [iata, settings.aerodataboxKey, settings.aviationstackKey, settings.statusProvider]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  const pick = (code) => {
    const c = code.toUpperCase();
    setIata(c); setQ('');
    try { localStorage.setItem('airside.airport', c); } catch { /* */ }
    const r = pushRecent('airports', c); setRecent([...r, ...START.filter((x) => !r.includes(x))].slice(0, 6));
  };
  const matches = useMemo(() => (q.trim().length >= 2 ? searchAirports(q, 6) : []), [q]);
  const submit = (e) => {
    e.preventDefault();
    if (matches[0]) pick(matches[0].iata);
    else if (/^[A-Za-z]{3}$/.test(q.trim())) pick(q.trim());
  };

  const rows = board ? (dir === 'D' ? board.departures : board.arrivals) : [];
  const shown = rows.filter((r) => r.sched >= now - 60 * 60000).slice(0, 80);
  const dStats = board ? boardStats(board.departures, now) : null, aStats = board ? boardStats(board.arrivals, now) : null;

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden">
      <div className="max-w-[1240px] mx-auto p-3.5 sm:p-5">
        <form onSubmit={submit} className="relative">
          <label className="field"><Search size={17} className="text-tx3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Airport or city, e.g. BLR, Delhi, Dubai" aria-label="Find an airport" autoComplete="off" />
            {busy && <Spinner />}
          </label>
          {matches.length > 0 && (
            <div className="absolute z-20 left-0 right-0 mt-1 glass overflow-hidden">
              {matches.map((a) => (
                <button type="button" key={a.iata} onClick={() => pick(a.iata)} className="w-full text-left px-3.5 py-2.5 flex gap-3 items-center hover:bg-white/[.04] border-b border-line last:border-0">
                  <b className="font-mono w-10">{a.iata}</b><span className="truncate text-tx2 text-[13px]">{a.city} · {a.name}</span>
                </button>
              ))}
            </div>
          )}
        </form>
        <div className="flex flex-wrap items-center gap-2 mt-3 mb-4">
          <span className="lbl">Airports</span>
          {recent.map((r) => <button key={r} onClick={() => pick(r)} className={`chip ${r === iata ? 'chip-cy' : 'hover:text-tx'}`}>{r}</button>)}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
          <div className="min-w-0 flex flex-col gap-4">
            <div className="card p-4 sm:p-5">
              <div className="flex items-start gap-4">
                <div className="min-w-0 flex-1">
                  <div className="font-mono font-bold text-[34px] leading-none tracking-wide">{ap.iata}</div>
                  <div className="text-[13px] text-tx2 mt-1.5 line-clamp-2 sm:truncate">{ap.city} · {ap.name}</div>
                  <div className="font-mono text-[12px] text-tx3 mt-1">{fmtTime(new Date(now), ap.tz)} {tzAbbr(ap.tz)} local</div>
                </div>
                <Weather wx={wx} known={!!BY_IATA[iata]} />
              </div>
              {wx?.metar && <div className="mt-3 font-mono text-[11px] text-tx3 break-all leading-relaxed"><span className="text-tx2">METAR</span> {wx.metar}</div>}
            </div>

            <div className="card overflow-hidden">
              <div className="flex items-center gap-2 px-3 py-2.5 border-b border-line">
                <div className="seg !bg-transparent" role="group" aria-label="Board">
                  <button aria-pressed={dir === 'D'} onClick={() => setDir('D')}><PlaneTakeoff size={14} />Departures{board ? <span className="text-tx3 font-mono">{board.departures.filter((r) => r.sched >= now - 3600e3).length}</span> : null}</button>
                  <button aria-pressed={dir === 'A'} onClick={() => setDir('A')}><PlaneLanding size={14} />Arrivals{board ? <span className="text-tx3 font-mono">{board.arrivals.filter((r) => r.sched >= now - 3600e3).length}</span> : null}</button>
                </div>
                <span className="flex-1" />
                <button className="text-tx3 hover:text-cyan p-1" onClick={() => load(iata, true)} disabled={busy} aria-label="Refresh board">{busy ? <Spinner size={14} /> : <RefreshCw size={14} />}</button>
              </div>
              {err && <div className="err m-3">{err} {/key/i.test(err) && <button className="underline ml-1" onClick={onOpenSettings}>Open settings</button>}</div>}
              {!board && !err && <div className="py-16 grid place-items-center text-tx3"><Spinner size={20} /></div>}
              {board && (
                <div role="table" aria-label={dir === 'D' ? 'Departures' : 'Arrivals'}>
                  <div role="row" className="hidden sm:grid grid-cols-[64px_64px_110px_minmax(0,1fr)_90px_120px] gap-3 px-4 py-2 lbl border-b border-line">
                    <span>Time</span><span>New</span><span>Flight</span><span>{dir === 'D' ? 'To' : 'From'}</span><span>{dir === 'D' ? 'Gate' : 'Belt'}</span><span>Status</span>
                  </div>
                  {shown.length === 0 && <p className="p-4 text-sm text-tx2">No {dir === 'D' ? 'departures' : 'arrivals'} in the next hours.</p>}
                  {shown.map((r, i) => <BoardRow key={`${r.flight}${r.sched}${i}`} r={r} tz={ap.tz} dir={dir} onOpen={() => onOpenStatus({ query: r.flight, date: localDate(r.sched, ap.tz) })} />)}
                </div>
              )}
              <div className="font-mono text-[11px] text-tx3 px-4 py-3 border-t border-line flex gap-1.5">
                <Info size={12} className="shrink-0 mt-px" />
                {board?.demo ? 'Demo board · add a flight status key in Settings for the live board' : board ? `${board.provider} · ${now - board.at > 5000 ? `${Math.round((now - board.at) / 60000)} min ago` : 'just fetched'} · one lookup per refresh, kept 10 min · ${usedThisMonth(st.usage, api, now)} of ${limitsFor(settings)[api]} lookups used this month` : ''}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <DelayCard title="Departures" s={dStats} />
            <DelayCard title="Arrivals" s={aStats} />
            <p className="text-[11.5px] text-tx3 leading-relaxed px-1">Delays cover flights from 2 hours ago to 1 hour ahead. Tap a flight to open it in Status, where you can follow it for alerts.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Weather({ wx, known }) {
  if (!known) return <div className="text-[11.5px] text-tx3 max-w-[140px] text-right">Weather needs an airport from airside's list.</div>;
  if (!wx) return <div className="w-[120px] grid place-items-center text-tx3 py-4"><Spinner /></div>;
  const Icon = WX_ICON[kindOf(wx.code)] || Cloud;
  return (
    <div className="text-right shrink-0 max-w-[55%]">
      <div className="flex items-center justify-end gap-2"><Icon size={26} className={kindOf(wx.code) === 'sun' ? 'text-amber' : 'text-cyan'} strokeWidth={1.6} /><span className="font-mono font-bold text-[28px] leading-none">{wx.tempC}°</span></div>
      <div className="text-[12.5px] text-tx2 mt-1">{wx.text}</div>
      <div className="flex flex-wrap justify-end gap-x-2.5 gap-y-0.5 mt-1.5 font-mono text-[11px] text-tx3">
        <span className="flex items-center gap-1"><Wind size={11} />{wx.windKts} kt {cardinal(wx.windDir || 0)}{wx.gustKts > wx.windKts + 5 ? ` G${wx.gustKts}` : ''}</span>
        {wx.visKm != null && <span className="flex items-center gap-1"><Eye size={11} />{wx.visKm >= 10 ? '10+' : wx.visKm} km</span>}
        {wx.humidity != null && <span className="hidden sm:flex items-center gap-1"><Droplets size={11} />{wx.humidity}%</span>}
      </div>
      <div className="font-mono text-[10px] text-tx3 mt-1" title={wx.demo ? 'Live weather could not be reached' : ''}>{wx.demo ? 'Demo weather' : `Now · ${wx.source}`}</div>
    </div>
  );
}

function DelayCard({ title, s }) {
  return (
    <div className="card">
      <div className="card-h">{title}<span className="flex-1" />{s && <span className={`normal-case tracking-normal font-semibold ${LEVEL_CLS[s.level]}`}>{s.level === 'No data' ? 'No data' : `${s.level} delays`}</span>}</div>
      <div className="kv !grid-cols-3">
        <div><span className="lbl">On time</span><b className={s?.onTimePct >= 80 ? 'text-mint' : s?.onTimePct >= 60 ? 'text-amber' : s?.onTimePct != null ? 'text-coral' : ''}>{s?.onTimePct != null ? `${s.onTimePct}%` : '—'}</b></div>
        <div><span className="lbl">Avg delay</span><b>{s ? s.avgDelay : '—'}<em>min</em></b></div>
        <div><span className="lbl">Cancelled</span><b className={s?.cancelled ? 'text-coral' : ''}>{s ? s.cancelled : '—'}</b></div>
      </div>
    </div>
  );
}

function BoardRow({ r, tz, dir, onOpen }) {
  const late = !r.cancelled && r.delayMin >= 15;
  const newT = r.cancelled ? '—' : r.actual ? fmtTime(new Date(r.actual), tz) : r.est && Math.abs(r.est - r.sched) >= 60000 ? fmtTime(new Date(r.est), tz) : '';
  const short = dir === 'D' ? (r.gate ? `G${r.gate}` : r.terminal) : (r.belt ? `Belt ${r.belt}` : r.terminal);
  const spot = dir === 'D' ? [r.terminal, r.gate && `G${r.gate}`].filter(Boolean).join(' · ') : [r.terminal, r.belt && `Belt ${r.belt}`].filter(Boolean).join(' · ');
  const status = r.status || (late ? 'Delayed' : dir === 'D' ? 'Scheduled' : 'Expected');
  return (
    <button role="row" onClick={onOpen} className="w-full text-left grid grid-cols-[52px_minmax(0,1fr)_auto] sm:grid-cols-[64px_64px_110px_minmax(0,1fr)_90px_120px] gap-x-3 gap-y-0.5 items-center px-4 py-2.5 border-b border-line last:border-0 hover:bg-white/[.025] font-mono text-[13px]">
      <span className={`font-semibold ${r.cancelled ? 'line-through text-tx3' : ''}`}>{fmtTime(new Date(r.sched), tz)}</span>
      <span className={`hidden sm:block ${late ? 'text-amber' : 'text-mint'}`}>{newT}</span>
      <span className="hidden sm:flex items-center gap-2 min-w-0"><i className="w-1.5 h-4 rounded-sm shrink-0" style={{ background: airlineColor(r.airlineIata) }} /><span className="truncate">{r.flight}</span></span>
      <span className="min-w-0 font-sans">
        <span className="block truncate font-medium text-tx">{r.other.city} <span className="font-mono text-tx3 text-[11px]">{r.other.iata}</span></span>
        <span className="sm:hidden block truncate text-[11.5px] text-tx2 font-mono"><i className="inline-block w-1.5 h-2.5 rounded-sm mr-1.5 align-middle" style={{ background: airlineColor(r.airlineIata) }} />{r.flight}{newT ? <span className={late ? 'text-amber' : 'text-mint'}> · {newT}</span> : null}{short ? ` · ${short}` : ''}</span>
      </span>
      <span className="hidden sm:block text-tx2 truncate">{spot || '—'}</span>
      <span className={`chip !px-2 !py-0.5 !text-[11px] justify-self-end sm:justify-self-start ${STATUS_CLS(r)}`}>{status}</span>
    </button>
  );
}
