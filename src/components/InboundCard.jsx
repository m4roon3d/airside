import React, { useEffect, useState } from 'react';
import { RefreshCw, Info } from 'lucide-react';
import { PlaneIcon, Spinner } from './ui.jsx';
import { findInbound, assessInbound } from '../lib/inbound.js';
import { BY_IATA } from '../lib/airports.js';
import { fmtTime, fmtDur } from '../lib/geo.js';

const TONE = { ok: 'text-mint', warn: 'text-amber', muted: 'text-tx2' };

export default function InboundCard({ f, date, settings }) {
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const load = async () => {
    setBusy(true); setErr('');
    try { setRes(await findInbound(settings, f, date)); } catch (e) { setErr(e.message === 'Failed to fetch' ? 'The aircraft lookup could not be reached.' : e.message); }
    setBusy(false); setNow(Date.now());
  };
  useEffect(() => { setRes(null); load(); }, [f.flightLabel, f.dep.sched?.getTime(), settings.aerodataboxKey, settings.statusProvider]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  const leg = res?.leg, pos = res?.pos;
  const a = res ? assessInbound(f, leg, pos, now) : null;
  const tz = f.dep.tz;
  const from = leg ? BY_IATA[leg.from] : null;
  return (
    <div className="card overflow-hidden">
      <div className="card-h"><PlaneIcon className="w-3.5 h-3.5 text-cyan" />Where's my plane<span className="flex-1" />
        {res?.reg && <span className="normal-case tracking-normal font-medium text-tx3 font-mono">{res.reg}</span>}
        <button onClick={load} disabled={busy} className="ml-2 text-tx3 hover:text-cyan" aria-label="Refresh where's my plane">{busy ? <Spinner size={13} /> : <RefreshCw size={13} />}</button>
      </div>
      <div className="p-4">
        {err && <div className="err">{err}</div>}
        {!res && !err && <div className="py-6 grid place-items-center text-tx3"><Spinner /></div>}
        {res && a && (
          <>
            <p className={`font-semibold text-[15px] leading-snug ${TONE[a.tone]}`}>{res.note && !leg && !pos ? res.note : a.text}</p>
            {leg && from && <MiniMap from={from} to={BY_IATA[f.dep.iata] || f.dep} pos={pos} />}
            {leg && (
              <div className="tbox mt-3">
                <div className="trow"><span>Inbound flight</span><b>{leg.label} · {leg.from} → {leg.to}</b></div>
                <div className="trow"><span>{leg.arrAct ? 'Landed' : a.source === 'live' ? 'Lands (live)' : 'Lands (est.)'}</span><b className={a.arrive && leg.arrSched && a.arrive - leg.arrSched > 15 * 60000 ? '!text-amber' : ''}>{a.arrive ? fmtTime(new Date(a.arrive), tz) : '—'}{leg.arrSched ? <span className="text-tx3 font-normal"> · sched {fmtTime(new Date(leg.arrSched), tz)}</span> : null}</b></div>
                <div className="trow"><span>Turnaround</span><b>about {a.turn} min</b></div>
                <div className="trow"><span>Ready</span><b className={a.likely >= 15 ? '!text-amber' : '!text-mint'}>{a.ready ? fmtTime(new Date(a.ready), tz) : '—'}<span className="text-tx3 font-normal"> · sched {fmtTime(f.dep.sched, tz)}</span></b></div>
                {f.depDelayMin < 15 && a.likely >= 15 && !a.departed && <div className="trow"><span>Airline says</span><b>on time, for now</b></div>}
              </div>
            )}
            {pos && !a.departed && (
              <div className="font-mono text-[12px] text-tx2 mt-2.5">
                {pos.onGround ? `On the ground${a.atAirport ? ` at ${f.dep.iata}` : leg?.from ? ` at ${leg.from}` : ''}` : `${pos.altFt.toLocaleString('en-US')} ft · ${pos.gsKts} kts`}
                {a.liveKm != null && !a.atAirport ? ` · ${Math.round(a.liveKm).toLocaleString('en-IN')} km from ${f.dep.iata}` : ''}
                {a.liveEta ? ` · lands in ${fmtDur((a.liveEta - now) / 60000)}` : ''}
              </div>
            )}
            <div className="font-mono text-[11px] text-tx3 mt-3 flex gap-1.5">
              <Info size={12} className="shrink-0 mt-px" />
              {res.demo ? 'Demo plane · add an AeroDataBox key in Settings to follow the real aircraft' : `Inbound leg from AeroDataBox${res.posSource ? `, position from ${res.posSource}` : ''}${res.note && (leg || pos) ? `. ${res.note}` : ''}`}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function MiniMap({ from, to, pos }) {
  const pts = [from, to, ...(pos ? [pos] : [])];
  const lats = pts.map((p) => p.lat), lons = pts.map((p) => p.lon);
  const pad = 0.25;
  let [la0, la1, lo0, lo1] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  const dLa = Math.max(1, la1 - la0), dLo = Math.max(1, lo1 - lo0);
  la0 -= dLa * pad; la1 += dLa * pad; lo0 -= dLo * pad; lo1 += dLo * pad;
  const W = 320, H = 110;
  const k = Math.min(W / (lo1 - lo0), H / (la1 - la0));
  const ox = (W - (lo1 - lo0) * k) / 2, oy = (H - (la1 - la0) * k) / 2;
  const xy = (p) => [ox + (p.lon - lo0) * k, oy + (la1 - p.lat) * k];
  const [x1, y1] = xy(from), [x2, y2] = xy(to);
  const P = pos ? xy(pos) : null;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[110px] mt-3 rounded-lg bg-panel2 border border-line" role="img" aria-label={`Inbound plane between ${from.iata} and ${to.iata}`}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#2A3548" strokeWidth="2" strokeDasharray="4 5" />
      {P && <line x1={x1} y1={y1} x2={P[0]} y2={P[1]} stroke="#22D3EE" strokeOpacity=".6" strokeWidth="2" />}
      <circle cx={x1} cy={y1} r="4" fill="#5B6B82" /><text x={x1} y={y1 - 9} textAnchor="middle" fill="#94A3B8" fontSize="11" fontFamily="JetBrains Mono Variable, monospace">{from.iata}</text>
      <circle cx={x2} cy={y2} r="5" fill="#F59E0B" /><text x={x2} y={y2 - 9} textAnchor="middle" fill="#E2E8F0" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono Variable, monospace">{to.iata}</text>
      {P && <g transform={`translate(${P[0]} ${P[1]}) rotate(${pos.hdg || 0}) scale(.95)`}><path d="M0,-9 L1.6,-3.5 L8,1 L8,2.6 L1.6,0.6 L1.2,5.8 L3.4,7.6 L3.4,8.8 L0,7.8 L-3.4,8.8 L-3.4,7.6 L-1.2,5.8 L-1.6,0.6 L-8,2.6 L-8,1 L-1.6,-3.5Z" fill="#22D3EE" /></g>}
    </svg>
  );
}
