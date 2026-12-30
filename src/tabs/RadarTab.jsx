import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Globe2, Map as MapIcon, RefreshCw, Search, X, PlaneTakeoff, AlertTriangle, LocateFixed } from 'lucide-react';
import WorldMap2D from '../components/WorldMap2D.jsx';
import Globe3D from '../components/Globe3D.jsx';
import { PlaneIcon, Spinner } from '../components/ui.jsx';
import { fetchRadar, demoTraffic, project } from '../lib/radar.js';
import { callsignToFlight, airlineByIcao } from '../lib/airlines.js';
import { BY_IATA } from '../lib/airports.js';
import { cardinal, distanceKm } from '../lib/geo.js';

const POLL_MS = 30000;
const MIN_LIVE_GAP = 10000;

export default function RadarTab({ settings, active, onOpenStatus, onInfo, onOpenSettings, onOverhead }) {
  const [mode, setMode] = useState(() => localStorage.getItem('airside.radarMode') || (matchMedia('(min-width: 768px)').matches ? '3d' : '2d'));
  const [bbox, setBbox] = useState(null);
  const [data, setData] = useState({ aircraft: [], source: '', demo: true, errors: [], at: 0 });
  const [shown, setShown] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [auto, setAuto] = useState(settings.autoRefresh !== false);
  const [query, setQuery] = useState('');
  const [findMsg, setFindMsg] = useState('');
  const [tick, setTick] = useState(0);
  const lastFetch = useRef(0), bboxRef = useRef(null), dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => { localStorage.setItem('airside.radarMode', mode); }, [mode]);

  const load = useCallback(async (force = false) => {
    const b = bboxRef.current; if (!b) return;
    const isDemo = settings.radarSource === 'demo';
    if (!force && !isDemo && !dataRef.current.demo && Date.now() - lastFetch.current < MIN_LIVE_GAP) return;
    if (!force && dataRef.current.demo && dataRef.current.source.startsWith('Demo (live') && Date.now() - lastFetch.current < POLL_MS) {
      // live sources failed recently: stay on demo without hammering them on every pan
      setData((d) => ({ ...d, aircraft: demoTraffic(b), at: Date.now() })); return;
    }
    setLoading(true); lastFetch.current = Date.now();
    const r = await fetchRadar(settings, b);
    setData({ ...r, errors: r.errors || [], at: Date.now() });
    setLoading(false);
  }, [settings]);

  // New map area -> fetch
  useEffect(() => { bboxRef.current = bbox; if (bbox) load(); }, [bbox, load]);
  // Settings changed -> fetch now
  useEffect(() => { if (bboxRef.current) load(true); }, [settings.radarSource, settings.openskyId, settings.openskySecret]); // eslint-disable-line react-hooks/exhaustive-deps
  // 30 s polling
  useEffect(() => {
    if (!active || !auto) return;
    const t = setInterval(() => load(true), POLL_MS);
    return () => clearInterval(t);
  }, [active, auto, load]);
  // 1 s animation tick: demo traffic recomputed, live traffic dead-reckoned
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [active]);
  useEffect(() => {
    const d = dataRef.current;
    if (d.demo && bboxRef.current) setShown(demoTraffic(bboxRef.current));
    else { const dt = (Date.now() - d.at) / 1000; setShown(d.aircraft.map((a) => project(a, dt))); }
  }, [tick, data]);

  useEffect(() => { onInfo?.({ demo: data.demo }); }, [data.demo, onInfo]);

  const sel = useMemo(() => shown.find((a) => a.id === selected) || null, [shown, selected]);
  const ago = data.at ? Math.max(0, Math.round((Date.now() - data.at) / 1000)) : null;

  const find = (e) => {
    e.preventDefault();
    const q = query.replace(/\s+/g, '').toUpperCase(); if (!q) return;
    const hit = shown.find((a) => a.callsign.toUpperCase() === q || a.callsign.toUpperCase().startsWith(q) || (a.flight || '').replace(/\s/g, '').toUpperCase() === q || (callsignToFlight(a.callsign)?.label || '').replace(/\s/g, '') === q);
    if (hit) { setSelected(hit.id); setFindMsg(''); } else setFindMsg(`${query} isn't in this map area.`);
  };

  return (
    <div className="absolute inset-0">
      {mode === '3d'
        ? <Globe3D aircraft={shown} selectedId={selected} onSelect={setSelected} onView={setBbox} active={active} />
        : <WorldMap2D aircraft={shown} selectedId={selected} onSelect={setSelected} onView={setBbox} />}

      <div className="absolute left-3 top-3 z-10 flex flex-col gap-2 items-start">
        <div className="seg" role="group" aria-label="Map type">
          <button aria-pressed={mode === '3d'} onClick={() => setMode('3d')}><Globe2 size={14} />3D Globe</button>
          <button aria-pressed={mode === '2d'} onClick={() => setMode('2d')}><MapIcon size={14} />2D Map</button>
        </div>
        {onOverhead && <button onClick={onOverhead} className="glass flex items-center gap-2 px-3 h-9 text-[12.5px] font-semibold text-cyan hover:border-cyan/50"><LocateFixed size={15} />What's overhead?</button>}
        <form onSubmit={find} className="glass p-1 w-[min(260px,calc(100vw-24px))] hidden sm:block">
          <div className="flex items-center gap-2 px-2.5 h-9">
            <Search size={16} className="text-tx3 shrink-0" />
            <input value={query} onChange={(e) => { setQuery(e.target.value); setFindMsg(''); }} placeholder="Find callsign, e.g. AIC505" className="bg-transparent outline-0 flex-1 min-w-0 text-[14px] font-mono" aria-label="Find callsign" />
          </div>
          {findMsg && <div className="px-2.5 pb-1.5 text-xs text-amber">{findMsg}</div>}
        </form>
      </div>

      <div className="hidden sm:flex absolute left-3 bottom-14 z-10 glass flex-col gap-1.5 px-3.5 py-3 font-mono text-[11px] text-tx2">
        <span>ALTITUDE (FT)</span>
        <div className="h-1.5 w-40 rounded bg-[linear-gradient(90deg,#94A3B8_0_6%,#34D399_6%_25%,#22D3EE_25%_50%,#818CF8_50%_75%,#F59E0B_75%)]" />
        <div className="flex justify-between w-40 text-tx3"><span>0</span><span>10k</span><span>20k</span><span>30k+</span></div>
      </div>

      {sel && <Telemetry a={sel} onClose={() => setSelected(null)} onOpenStatus={onOpenStatus} />}

      <div className="absolute left-0 right-0 bottom-0 z-10 h-10 flex items-center gap-3 sm:gap-4 px-3 sm:px-4 whitespace-nowrap bg-[#090D16]/92 border-t border-line font-mono text-[11px] text-tx2 backdrop-blur">
        <span className="flex items-center gap-1.5"><span className={`w-[7px] h-[7px] rounded-full ${data.demo ? 'bg-amber shadow-[0_0_8px_#F59E0B]' : 'bg-mint shadow-[0_0_8px_#34D399]'}`} />{shown.length}<span className="hidden sm:inline">aircraft</span> in view</span>
        <span className="hidden md:inline truncate">Source: {data.source || '…'}</span>
        {data.errors?.length > 0 && (
          <button onClick={onOpenSettings} className="flex items-center gap-1 text-amber truncate" title={data.errors.join('\n')}>
            <AlertTriangle size={13} /><span className="hidden lg:inline truncate max-w-[340px]">{data.errors[0]}</span><span className="hidden sm:inline lg:hidden">Live data off</span>
          </button>
        )}
        <span className="flex-1" />
        {ago != null && <span>{ago < 3 ? 'just now' : `${ago}s ago`}</span>}
        <button onClick={() => setAuto(!auto)} className={auto ? 'text-cyan' : 'text-tx3'} aria-pressed={auto} title="Refresh every 30 seconds">AUTO 30s</button>
        <button onClick={() => load(true)} className="flex items-center gap-1.5 text-tx hover:text-cyan" aria-label="Refresh now" disabled={loading}>
          {loading ? <Spinner size={13} /> : <RefreshCw size={13} />}<span className="hidden sm:inline">Refresh</span>
        </button>
      </div>
    </div>
  );
}

function Telemetry({ a, onClose, onOpenStatus }) {
  const fl = callsignToFlight(a.callsign);
  const airline = fl?.airline || airlineByIcao(a.callsign.slice(0, 3));
  const from = a.from && BY_IATA[a.from], to = a.to && BY_IATA[a.to];
  const left = from && to ? Math.round((distanceKm(a, to) / Math.max(1, a.gsKts * 1.852)) * 60) : null;
  const vs = a.vsFpm || 0;
  return (
    <div className="absolute z-20 glass left-2.5 right-2.5 bottom-12 sm:left-auto sm:right-4 sm:top-4 sm:bottom-auto sm:w-[320px] overflow-hidden rounded-2xl sm:rounded-xl shadow-[0_20px_50px_rgba(0,0,0,.5)]">
      <div className="flex items-center gap-3 px-4 py-3 border-b border-line">
        <div className="w-10 h-10 rounded-[10px] bg-cyan/12 grid place-items-center text-cyan" style={{ transform: `rotate(${a.hdg}deg)` }}><PlaneIcon className="w-5 h-5" /></div>
        <div className="min-w-0">
          <div className="font-mono font-bold text-[20px] tracking-wide">{a.callsign}</div>
          <div className="text-xs text-tx2 truncate">{[airline?.name, fl?.label, a.type, a.reg].filter(Boolean).join(' · ') || a.country || 'Unknown operator'}</div>
        </div>
        <button className="ml-auto w-8 h-8 grid place-items-center rounded-lg border border-line2 text-tx2 hover:text-tx shrink-0" onClick={onClose} aria-label="Close"><X size={15} /></button>
      </div>
      {from && to && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 font-mono font-semibold text-[15px]">
          <span>{from.iata}</span>
          <span className="flex-1 h-px relative bg-gradient-to-r from-cyan to-line2"><span className="absolute -top-[3px] w-[7px] h-[7px] rounded-full bg-cyan shadow-[0_0_10px_#22D3EE]" style={{ left: `${Math.round((a.progress ?? 0.5) * 100)}%` }} /></span>
          <span>{to.iata}</span>
          {left != null && <span className="text-tx3 text-[11px] font-medium ml-1">{left > 59 ? `${Math.floor(left / 60)}h ${left % 60}m` : `${left}m`} left</span>}
        </div>
      )}
      <div className="kv tele-kv">
        <div><span className="lbl">Altitude</span><b>{a.onGround ? 'GND' : a.altFt.toLocaleString('en-US')}<em>{a.onGround ? '' : 'ft'}</em></b></div>
        <div><span className="lbl">Ground speed</span><b>{a.gsKts}<em>kts</em></b></div>
        <div><span className="lbl">Heading</span><b>{String(a.hdg).padStart(3, '0')}°<em>{cardinal(a.hdg)}</em></b></div>
        <div><span className="lbl">Vertical rate</span><b className={vs > 100 ? 'text-mint' : vs < -100 ? 'text-amber' : ''}>{vs > 0 ? '+' : ''}{vs.toLocaleString('en-US')}<em>fpm</em></b></div>
        <div className="hidden sm:block"><span className="lbl">Position</span><b className="!text-[14px]">{Math.abs(a.lat).toFixed(2)}{a.lat >= 0 ? 'N' : 'S'} {Math.abs(a.lon).toFixed(2)}{a.lon >= 0 ? 'E' : 'W'}</b></div>
        <div className="hidden sm:block"><span className="lbl">Squawk</span><b className="!text-[14px]">{a.squawk || '—'}</b></div>
      </div>
      <div className="p-3">
        <button className="btn btn-pri w-full" disabled={!fl}
          onClick={() => onOpenStatus({ query: fl.label, date: localDate(), hint: { from: a.from, to: a.to, progress: a.progress } })}>
          <PlaneTakeoff size={15} />{fl ? `Open ${fl.label} in Status` : 'No airline flight number for this callsign'}
        </button>
      </div>
    </div>
  );
}

const localDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
