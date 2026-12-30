import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, LocateFixed, Compass, PlaneTakeoff, RefreshCw, MapPin } from 'lucide-react';
import { Spinner } from './ui.jsx';
import { fetchRadar, demoTraffic, project, altColor } from '../lib/radar.js';
import { skyPosition, demoLocal, nearestAirport, offBy } from '../lib/overhead.js';
import { callsignToFlight, airlineByIcao } from '../lib/airlines.js';
import { BY_IATA } from '../lib/airports.js';
import { cardinal } from '../lib/geo.js';

const RANGE_KM = 90;
const POLL_MS = 15000;
const BLR_DEMO = { lat: 12.9716, lon: 77.5946, label: 'Bengaluru (demo spot)' };
const localDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function useCompass(enabled) {
  const [heading, setHeading] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    let last = null;
    const screenAngle = () => (screen.orientation?.angle ?? window.orientation ?? 0);
    const onAbs = (e) => {
      let h = null;
      if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading;
      else if ((e.absolute || e.type === 'deviceorientationabsolute') && typeof e.alpha === 'number') h = 360 - e.alpha;
      if (h == null) return;
      h = (h + screenAngle() + 360) % 360;
      // smooth across the 0/360 seam
      last = last == null ? h : (last + ((((h - last) % 360) + 540) % 360 - 180) * 0.25 + 360) % 360;
      setHeading(Math.round(last));
    };
    const evt = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    addEventListener(evt, onAbs);
    return () => removeEventListener(evt, onAbs);
  }, [enabled]);
  return heading;
}

export default function OverheadView({ settings, onClose, onOpenStatus }) {
  const [phase, setPhase] = useState('ask'); // ask | locating | ready | error
  const [user, setUser] = useState(null);
  const [err, setErr] = useState('');
  const [data, setData] = useState({ aircraft: [], demo: true, source: '', at: 0 });
  const [tick, setTick] = useState(0);
  const [sel, setSel] = useState(null);
  const [useCompassOn, setUseCompassOn] = useState(true);
  const heading = useCompass(phase === 'ready' && useCompassOn);
  const busy = useRef(false);

  const locate = () => {
    setErr(''); setPhase('locating');
    if (!navigator.geolocation) { setErr('This browser can\'t share your location.'); setPhase('error'); return; }
    const ok = (p) => { setUser({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, label: 'Your location' }); setPhase('ready'); };
    const fail = (e) => { setErr(e.code === 1 ? 'Location is turned off for airside. Allow it in your browser or phone settings, or try the demo spot.' : 'Your location could not be found just now. Try again, or try the demo spot.'); setPhase('error'); };
    // A rough fix is enough for the sky; if none comes quickly (no network location), ask the GPS.
    navigator.geolocation.getCurrentPosition(ok, (e) => {
      if (e.code === 1) return fail(e);
      navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 25000, maximumAge: 300000 });
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
  };
  const demoSpot = () => { setUser(BLR_DEMO); setPhase('ready'); setErr(''); };

  const load = async () => {
    if (!user || busy.current) return;
    busy.current = true;
    const dLat = RANGE_KM / 111, dLon = RANGE_KM / (111 * Math.max(0.2, Math.cos((user.lat * Math.PI) / 180)));
    const bbox = { lamin: user.lat - dLat, lamax: user.lat + dLat, lomin: user.lon - dLon, lomax: user.lon + dLon };
    const r = await fetchRadar(settings, bbox);
    setData({ ...r, bbox, at: Date.now() });
    busy.current = false;
  };
  useEffect(() => { if (phase === 'ready') load(); }, [phase, user]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (phase !== 'ready') return;
    const a = setInterval(load, POLL_MS), b = setInterval(() => setTick((x) => x + 1), 1000);
    return () => { clearInterval(a); clearInterval(b); };
  }, [phase, user]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const f = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [onClose]);

  const sky = useMemo(() => {
    if (!user) return [];
    const now = Date.now();
    const list = data.demo
      ? [...(data.bbox ? demoTraffic(data.bbox, now) : []), ...demoLocal(user, now)]
      : data.aircraft.map((a) => project(a, (now - data.at) / 1000));
    return list.map((a) => ({ ...a, ...skyPosition(user, a) })).filter((a) => a.d <= RANGE_KM && a.elev > 0.5 && !a.onGround).sort((a, b) => b.elev - a.elev);
  }, [user, data, tick]);

  const facing = heading != null ? sky.filter((a) => a.elev > 4 && offBy(heading, a.brg) < 25).sort((a, b) => offBy(heading, a.brg) - offBy(heading, b.brg))[0] : null;
  const focus = sky.find((a) => a.id === sel) || facing || sky[0] || null;
  const near = user ? nearestAirport(user) : null;

  return (
    <div className="absolute inset-0 z-30 bg-obsidian/[.97] backdrop-blur overflow-y-auto" role="dialog" aria-label="What's overhead">
      <div className="max-w-[1000px] mx-auto p-3.5 sm:p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-lg bg-cyan/10 grid place-items-center text-cyan"><LocateFixed size={18} /></div>
          <div className="min-w-0">
            <div className="font-semibold text-[16px]">What's overhead</div>
            <div className="text-xs text-tx2 truncate">{phase === 'ready' ? `${user.label}${near && near.d < 60 ? ` · ${Math.round(near.d)} km from ${near.a.iata}` : ''} · within ${RANGE_KM} km` : 'Planes in the sky above you, named'}</div>
          </div>
          <button className="ml-auto w-9 h-9 grid place-items-center rounded-lg border border-line2 text-tx2 hover:text-tx" onClick={onClose} aria-label="Close what's overhead"><X size={17} /></button>
        </div>

        {(phase === 'ask' || phase === 'error' || phase === 'locating') && (
          <div className="card p-5 max-w-[520px] mx-auto mt-6">
            <MapPin size={22} className="text-cyan mb-3" />
            <h2 className="font-semibold text-[16px]">Find the planes above you</h2>
            <p className="text-[13px] text-tx2 mt-2 leading-relaxed">airside uses your location once to pick the patch of sky to scan, and doesn't save or send it anywhere except as a map area to the radar source. On a phone, point it at a plane and airside names the one you're facing.</p>
            {err && <div className="err mt-3">{err}</div>}
            <div className="flex flex-col sm:flex-row gap-2 mt-4">
              <button className="btn btn-pri flex-1" onClick={locate} disabled={phase === 'locating'}>{phase === 'locating' ? <Spinner /> : <LocateFixed size={15} />}Use my location</button>
              <button className="btn flex-1" onClick={demoSpot}>Try it over Bengaluru</button>
            </div>
          </div>
        )}

        {phase === 'ready' && (
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
            <div className="card p-3 sm:p-4">
              <SkyDome sky={sky} heading={heading} focusId={focus?.id} onPick={setSel} />
              <div className="flex items-center gap-2 mt-2 font-mono text-[11px] text-tx3">
                <Compass size={13} className={heading != null ? 'text-cyan' : ''} />
                <span className="flex-1">{heading != null ? `Facing ${cardinal(heading)} · ${heading}°` : useCompassOn ? 'No compass here, so north is up' : 'Compass off, north is up'}</span>
                <button className="underline" onClick={() => setUseCompassOn(!useCompassOn)}>{useCompassOn ? 'North up' : 'Use compass'}</button>
              </div>
            </div>
            <div className="flex flex-col gap-3 min-w-0">
              {focus ? <FocusCard a={focus} facing={facing?.id === focus.id} onOpenStatus={onOpenStatus} /> : <div className="card p-4 text-sm text-tx2">No aircraft above the horizon within {RANGE_KM} km right now. airside checks again every 15 seconds.</div>}
              <div className="card overflow-hidden">
                <div className="card-h">In your sky · {sky.length}<span className="flex-1" /><button onClick={load} className="text-tx3 hover:text-cyan" aria-label="Refresh"><RefreshCw size={13} /></button></div>
                {sky.slice(0, 14).map((a) => {
                  const fl = a.flight || callsignToFlight(a.callsign)?.label;
                  return (
                    <button key={a.id} onClick={() => setSel(a.id)} className={`w-full text-left flex items-center gap-3 px-4 py-2.5 border-b border-line last:border-0 hover:bg-white/[.03] ${focus?.id === a.id ? 'bg-cyan/[.06]' : ''}`}>
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: altColor(a.altFt) }} />
                      <span className="font-mono font-semibold text-[13px] w-[86px] truncate">{a.callsign}</span>
                      <span className="text-[12px] text-tx2 truncate flex-1">{a.from && a.to ? `${a.from} → ${a.to}` : fl || a.type || ''}</span>
                      <span className="font-mono text-[12px] text-tx2 shrink-0">{cardinal(a.brg)} {Math.round(a.elev)}°</span>
                    </button>
                  );
                })}
              </div>
              <div className="font-mono text-[11px] text-tx3">{data.demo ? 'Demo sky · live sources unavailable or set to demo in Settings' : `Live · ${data.source}`}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SkyDome({ sky, heading, focusId, onPick }) {
  const S = 320, C = S / 2, R = 140;
  const rot = heading ?? 0;
  const xy = (brg, elev) => { const r = ((90 - Math.max(0, elev)) / 90) * R; const a = ((brg - rot) * Math.PI) / 180; return [C + r * Math.sin(a), C - r * Math.cos(a)]; };
  const labels = [['N', 0], ['E', 90], ['S', 180], ['W', 270]];
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="w-full max-w-[420px] mx-auto block" role="img" aria-label="Sky map: the centre is straight up, the edge is the horizon">
      <defs><radialGradient id="skyg"><stop offset="0" stopColor="#13203a" /><stop offset="1" stopColor="#0B0F19" /></radialGradient></defs>
      <circle cx={C} cy={C} r={R} fill="url(#skyg)" stroke="#2A3548" />
      {[30, 60].map((e) => <circle key={e} cx={C} cy={C} r={((90 - e) / 90) * R} fill="none" stroke="#1E2738" strokeDasharray="3 4" />)}
      <text x={C + 4} y={C - ((90 - 60) / 90) * R - 3} fill="#5B6B82" fontSize="9" fontFamily="JetBrains Mono Variable, monospace">60°</text>
      <text x={C + 4} y={C - ((90 - 30) / 90) * R - 3} fill="#5B6B82" fontSize="9" fontFamily="JetBrains Mono Variable, monospace">30°</text>
      {labels.map(([l, b]) => { const [x, y] = xy(b, -8); return <text key={l} x={x} y={y + 4} textAnchor="middle" fill={l === 'N' ? '#F59E0B' : '#94A3B8'} fontSize="12" fontWeight="700" fontFamily="JetBrains Mono Variable, monospace">{l}</text>; })}
      {heading != null && <path d={`M${C},${C - R - 2} l-7,-12 h14 z`} fill="#22D3EE" />}
      {heading != null && <path d={`M${C},${C} L${C - R * Math.sin(0.436)},${C - R * Math.cos(0.436)} A${R},${R} 0 0 1 ${C + R * Math.sin(0.436)},${C - R * Math.cos(0.436)} Z`} fill="#22D3EE" fillOpacity=".06" />}
      <circle cx={C} cy={C} r="3" fill="#5B6B82" />
      {sky.map((a) => {
        const [x, y] = xy(a.brg, a.elev);
        const f = a.id === focusId;
        return (
          <g key={a.id} transform={`translate(${x} ${y})`} onClick={() => onPick(a.id)} style={{ cursor: 'pointer' }}>
            <circle r="14" fill="transparent" />
            {f && <circle r="13" fill="none" stroke="#22D3EE" strokeWidth="1.5" />}
            <g transform={`rotate(${(a.hdg || 0) - rot}) scale(${f ? 0.95 : 0.75})`}><path d="M0,-9 L1.6,-3.5 L8,1 L8,2.6 L1.6,0.6 L1.2,5.8 L3.4,7.6 L3.4,8.8 L0,7.8 L-3.4,8.8 L-3.4,7.6 L-1.2,5.8 L-1.6,0.6 L-8,2.6 L-8,1 L-1.6,-3.5Z" fill={altColor(a.altFt)} /></g>
            {(f || a.elev > 20) && <text x="12" y="4" fill={f ? '#E2E8F0' : '#94A3B8'} fontSize="10" fontFamily="JetBrains Mono Variable, monospace">{a.callsign}</text>}
          </g>
        );
      })}
    </svg>
  );
}

function FocusCard({ a, facing, onOpenStatus }) {
  const fl = a.flight ? { label: a.flight } : callsignToFlight(a.callsign);
  const al = callsignToFlight(a.callsign)?.airline || airlineByIcao(a.callsign.slice(0, 3));
  const from = a.from && BY_IATA[a.from], to = a.to && BY_IATA[a.to];
  const vs = a.vsFpm || 0;
  return (
    <div className="card overflow-hidden">
      <div className="card-h">{facing ? 'You\'re facing' : 'Highest in your sky'}</div>
      <div className="p-4">
        <div className="font-mono font-bold text-[22px] tracking-wide">{a.callsign}</div>
        <div className="text-[13px] text-tx2 mt-0.5">{[al?.name, fl?.label, a.type, a.reg].filter(Boolean).join(' · ') || 'Unknown operator'}</div>
        {from && to && <div className="font-mono font-semibold text-[15px] mt-2">{from.city} {from.iata} → {to.city} {to.iata}</div>}
        <div className="kv !grid-cols-3 mt-3 rounded-lg overflow-hidden border border-line">
          <div><span className="lbl">Look</span><b className="!text-[15px]">{cardinal(a.brg)} · {Math.round(a.elev)}°<em>up</em></b></div>
          <div><span className="lbl">Height</span><b className="!text-[15px]">{a.altFt.toLocaleString('en-US')}<em>ft</em></b></div>
          <div><span className="lbl">Away</span><b className="!text-[15px]">{a.slant < 10 ? a.slant.toFixed(1) : Math.round(a.slant)}<em>km</em></b></div>
        </div>
        <div className="text-[12px] text-tx2 mt-2">{vs > 300 ? 'Climbing' : vs < -300 ? 'Descending' : 'Level'} · {a.gsKts} kts heading {cardinal(a.hdg)}</div>
        <button className="btn btn-pri w-full mt-3" disabled={!fl} onClick={() => onOpenStatus({ query: fl.label, date: localDate(), hint: { from: a.from, to: a.to, progress: a.progress } })}>
          <PlaneTakeoff size={15} />{fl ? `Open ${fl.label} in Status` : 'No airline flight number'}
        </button>
      </div>
    </div>
  );
}
