import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Timer, Play } from 'lucide-react';
import WorldMap2D from '../components/WorldMap2D.jsx';
import { AIRPORTS, BY_IATA, findAirport } from '../lib/airports.js';
import { estimateDurationMin, planSun } from '../lib/sunplan.js';
import { fmtDur, fmtTime, greatCircle, interpolate, bearing, tzAbbr, zonedToDate, cardinal } from '../lib/geo.js';

const pad = (n) => String(n).padStart(2, '0');
function localInput(date, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
function load() {
  try { const s = JSON.parse(localStorage.getItem('airside.seat')); if (s && BY_IATA[s.from] && BY_IATA[s.to]) return s; } catch { /* */ }
  // Default: BLR to Dubai at the next 4:30 PM Bengaluru time.
  let d = zonedToDate(`${localInput(new Date(), 'Asia/Kolkata').slice(0, 10)}T16:30`, 'Asia/Kolkata');
  if (d < new Date()) d = new Date(d.getTime() + 864e5);
  return { from: 'BLR', to: 'DXB', dep: localInput(d, 'Asia/Kolkata'), dur: null };
}

function AirportInput({ label, value, onChange }) {
  const a = BY_IATA[value];
  const [text, setText] = useState(a ? `${a.iata} · ${a.city}` : value);
  useEffect(() => { const x = BY_IATA[value]; if (x) setText(`${x.iata} · ${x.city}`); }, [value]);
  const commit = (t) => { const hit = findAirport(t.split('·')[0].trim()) || findAirport(t); if (hit) onChange(hit.iata); };
  return (
    <label className="flex flex-col gap-1.5 min-w-0">
      <span className="lbl">{label}</span>
      <span className="field !min-h-[40px]">
        <input list="sp-airports" value={text} onChange={(e) => { setText(e.target.value); if (/·/.test(e.target.value)) commit(e.target.value); }} onBlur={() => commit(text)} onKeyDown={(e) => e.key === 'Enter' && commit(text)}
          className="font-mono !h-9 !text-[14px]" aria-label={label} spellCheck="false" />
      </span>
    </label>
  );
}

export default function SeatTab() {
  const [s, setS] = useState(load);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { try { localStorage.setItem('airside.seat', JSON.stringify(s)); } catch { /* */ } }, [s]);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);

  const A = BY_IATA[s.from], B = BY_IATA[s.to];
  const dep = useMemo(() => zonedToDate(s.dep, A.tz), [s.dep, A.tz]);
  const autoDur = estimateDurationMin(A, B);
  const dur = s.dur || autoDur;
  const plan = useMemo(() => planSun(A, B, dep, dur), [A, B, dep, dur]);
  const arr = new Date(dep.getTime() + dur * 60000);
  const prog = Math.max(0, Math.min(1, (now - dep) / (arr - dep)));
  const flying = now >= dep && now < arr;
  const path = useMemo(() => greatCircle(A, B, 96), [A, B]);
  const pos = interpolate(A, B, prog);
  const hdg = prog >= 0.995 ? bearing(interpolate(A, B, 0.99), B) : bearing(pos, interpolate(A, B, Math.min(1, prog + 0.005)));
  const ev = plan.events[0];
  const evTz = ev && ev.t > dur / 2 ? B.tz : A.tz;
  const sameZone = A.tz === B.tz || fmtTime(now, A.tz) === fmtTime(now, B.tz);

  // Sun relative to the nose: at the event if there is one, else now (in flight) or at mid-flight.
  const ref = ev ? plan.samples.reduce((b, x) => (Math.abs(x.t - ev.t) < Math.abs(b.t - ev.t) ? x : b)) : plan.samples[Math.round((flying ? prog : 0.5) * (plan.samples.length - 1))];

  let detail;
  if (ev) {
    const side = ev.side === 'L' ? 'left' : 'right';
    const mins = Math.round(ev.t);
    detail = <>The sun {ev.type === 'sunset' ? 'sets' : 'rises'} on your <b className="text-tx">{side}</b> at {fmtTime(ev.when, evTz)} {tzAbbr(evTz, ev.when)}, {mins < dur / 2 ? `${fmtDur(mins)} after take-off` : `${fmtDur(dur - mins)} before landing`}. {plan.shadeSide && plan.shadeSide !== ev.side ? <>Pick <b className="text-tx">{plan.shadeSide === 'L' ? 'A (left)' : 'F (right)'}</b> to stay out of the glare before then.</> : <>Sit on the other side to keep the low sun out of your eyes.</>}</>;
  } else if (plan.shadeSide) {
    detail = <>{plan.reason}. Sit on the <b className="text-tx">{plan.shadeSide === 'L' ? 'left (A)' : 'right (F)'}</b> to stay in the shade, or on the other side for the views.</>;
  } else detail = <>{plan.reason}.</>;

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden">
      <datalist id="sp-airports">{AIRPORTS.map((a) => <option key={a.iata} value={`${a.iata} · ${a.city}`}>{a.name}</option>)}</datalist>
      <div className="max-w-[1240px] mx-auto p-3.5 sm:p-5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,.7fr)] gap-2.5 items-end mb-4">
          <AirportInput label="From" value={s.from} onChange={(v) => setS({ ...s, from: v, dur: null })} />
          <button className="btn !min-h-[40px] !px-2.5" onClick={() => setS({ ...s, from: s.to, to: s.from, dur: null })} aria-label="Swap airports"><ArrowLeftRight size={15} /></button>
          <AirportInput label="To" value={s.to} onChange={(v) => setS({ ...s, to: v, dur: null })} />
          <label className="flex flex-col gap-1.5 min-w-0 col-span-2 lg:col-span-1">
            <span className="lbl">Departure · {s.from} local time</span>
            <span className="field !min-h-[40px]"><input type="datetime-local" value={s.dep} onChange={(e) => e.target.value && setS({ ...s, dep: e.target.value })} className="font-mono !h-9 [color-scheme:dark]" /></span>
          </label>
          <label className="flex flex-col gap-1.5 min-w-0">
            <span className="lbl">Flight time</span>
            <span className="field !min-h-[40px] !px-2.5"><input type="number" min="20" max="1200" step="5" value={dur} onChange={(e) => setS({ ...s, dur: Math.max(20, Math.min(1200, +e.target.value || autoDur)) })} className="font-mono !h-9 w-14" /><span className="text-xs text-tx3 font-mono">min</span></span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <div className="card overflow-hidden flex flex-col">
            <div className="card-h">Great-circle path<span className="flex-1" /><span className="normal-case tracking-normal font-medium text-tx3">{Math.round(plan.km).toLocaleString('en-IN')} km · initial heading {String(Math.round(plan.initialHeading)).padStart(3, '0')}°</span></div>
            <div className="relative h-[300px] sm:h-[420px] lg:h-auto lg:flex-1 lg:min-h-[420px]">
              <WorldMap2D view={{ lon: (A.lon + B.lon) / 2, lat: (A.lat + B.lat) / 2, k: 6 }} fit={[A, B]} showAirports={false}
                overlays={[{ points: path, color: '#22D3EE', width: 1.5, dash: [4, 4], alpha: 0.6 }, { points: greatCircle(A, B, 96).slice(0, Math.max(1, Math.round(prog * 96)) + 1), color: '#22D3EE', width: 2.6 }]}
                markers={[{ ...A, label: A.iata }, { ...B, label: B.iata, color: '#F59E0B' }, ...(prog > 0 && prog < 1 ? [{ ...pos, kind: 'plane', hdg }] : [])]} />
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <div className="card p-4">
              <div className="lbl mb-2">Window-seat sun advisor</div>
              <div className="flex items-center gap-4">
                <Compass rel={ref?.rel ?? 0} el={ref?.el ?? -10} />
                <div className="min-w-0">
                  <div className={`font-mono font-bold text-[30px] sm:text-[36px] tracking-wide leading-none ${plan.headline === 'EITHER SIDE' ? 'text-tx2' : 'text-amber'}`}>{plan.headline}</div>
                  <p className="text-[13px] text-tx2 leading-relaxed mt-2">{detail}</p>
                </div>
              </div>
              <SunChart plan={plan} dur={dur} prog={flying ? prog : null} A={A} B={B} />
              <div className="flex justify-between text-[11px] font-mono text-tx3 mt-1"><span>Glare left {plan.glareL} min</span><span>Glare right {plan.glareR} min</span></div>
              <p className="text-[11px] text-tx3 mt-2">A is the left window and F the right on most narrow-body jets (K on many wide-bodies). Worked out on your device from the route and time.</p>
            </div>

            <div className="card p-4 flex gap-4 items-center">
              <div className="w-[118px] h-[118px] rounded-full grid place-items-center shrink-0 relative" style={{ background: `conic-gradient(#22D3EE 0 ${prog * 100}%, #2A3548 ${prog * 100}% 100%)` }}>
                <div className="absolute inset-[9px] rounded-full bg-panel" />
                <div className="relative text-center"><div className="font-mono font-bold text-[24px]">{Math.round(prog * 100)}%</div><div className="font-mono text-[10px] text-tx3">FLOWN</div></div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="lbl mb-1 flex items-center gap-1.5"><Timer size={12} />Offline flight timer</div>
                <div className="font-mono font-bold text-[21px]">
                  {now < dep ? <>{fmtDur((dep - now) / 60000)} <span className="text-xs text-tx2 font-medium">to take-off</span></> : now < arr ? <>{fmtDur((arr - now) / 60000)} <span className="text-xs text-tx2 font-medium">left</span></> : <span className="text-mint">Landed</span>}
                </div>
                <div className="grid grid-cols-2 gap-2 mt-2.5">
                  <div className="tbox !px-2.5 !py-2"><div className="lbl">{A.iata} · {tzAbbr(A.tz, now)}</div><div className="font-mono font-semibold text-[17px]">{fmtTime(now, A.tz)}</div></div>
                  <div className="tbox !px-2.5 !py-2"><div className="lbl">{B.iata} · {tzAbbr(B.tz, now)}</div><div className="font-mono font-semibold text-[17px]">{fmtTime(now, B.tz)}</div></div>
                </div>
                <div className="flex items-center gap-2 mt-2.5 flex-wrap">
                  <span className="text-[11px] text-tx3 font-mono">Lands {fmtTime(arr, B.tz)} {tzAbbr(B.tz, arr)}{sameZone ? '' : ` · ${fmtTime(arr, A.tz)} ${tzAbbr(A.tz, arr)}`}</span>
                  <button className="btn !min-h-[30px] !px-2.5 !text-[12px] ml-auto" onClick={() => setS({ ...s, dep: localInput(new Date(), A.tz) })}><Play size={12} />Take-off now</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Nose-up aircraft with the sun placed at its bearing relative to the nose.
function Compass({ rel, el }) {
  const r = 40, a = (rel * Math.PI) / 180, x = 50 + Math.sin(a) * r, y = 50 - Math.cos(a) * r;
  const up = el > -1.5;
  return (
    <svg width="96" height="96" viewBox="0 0 100 100" className="shrink-0" role="img" aria-label={`Sun ${Math.abs(Math.round(rel))} degrees ${rel < 0 ? 'left' : 'right'} of the nose`}>
      <circle cx="50" cy="50" r="40" fill="none" stroke="#2A3548" strokeDasharray="2 3" />
      <text x="6" y="54" fontSize="9" fill="#5B6B82" fontFamily="var(--font-mono)">L</text>
      <text x="88" y="54" fontSize="9" fill="#5B6B82" fontFamily="var(--font-mono)">R</text>
      <g transform="translate(50 50) scale(2.2)"><path d="M0,-9 L1.6,-3.5 L8,1 L8,2.6 L1.6,0.6 L1.2,5.8 L3.4,7.6 L3.4,8.8 L0,7.8 L-3.4,8.8 L-3.4,7.6 L-1.2,5.8 L-1.6,0.6 L-8,2.6 L-8,1 L-1.6,-3.5Z" fill="#22D3EE" /></g>
      <line x1="50" y1="50" x2={x} y2={y} stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 3" opacity={up ? 0.8 : 0.3} />
      <circle cx={x} cy={y} r="7" fill="#F59E0B" opacity={up ? 1 : 0.35} />
      <circle cx={x} cy={y} r="11" fill="#F59E0B" opacity={up ? 0.18 : 0.08} />
    </svg>
  );
}

function SunChart({ plan, dur, prog, A, B }) {
  const W = 320, H = 92, top = 10, zeroY = 60, k = 1.1;
  const pts = plan.samples.map((s) => `${((s.t / dur) * W).toFixed(1)},${Math.max(4, Math.min(H - 4, zeroY - s.el * k)).toFixed(1)}`).join(' ');
  const now = prog != null ? plan.samples[Math.round(prog * (plan.samples.length - 1))] : null;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[92px] mt-3" role="img" aria-label="Sun elevation along the flight">
      <rect x="0" y={zeroY} width={W} height={H - zeroY} fill="#0A0F1A" />
      <line x1="0" y1={zeroY} x2={W} y2={zeroY} stroke="#2A3548" strokeDasharray="3 3" />
      <text x="2" y={zeroY - 4} fontSize="8" fill="#5B6B82" fontFamily="var(--font-mono)">horizon</text>
      <polyline fill="none" stroke="#F59E0B" strokeWidth="2" points={pts} />
      {plan.events.map((e, i) => <g key={i}><circle cx={(e.t / dur) * W} cy={zeroY} r="4" fill="#F59E0B" /><text x={Math.min(W - 90, (e.t / dur) * W + 6)} y={zeroY + 14} fontSize="8.5" fill="#F59E0B" fontFamily="var(--font-mono)">{e.type} · {e.side === 'L' ? 'left' : 'right'}</text></g>)}
      {now && <g><circle cx={(now.t / dur) * W} cy={Math.max(4, Math.min(H - 4, zeroY - now.el * k))} r="4" fill="#22D3EE" /><text x={Math.min(W - 50, (now.t / dur) * W + 7)} y={Math.max(12, zeroY - now.el * k - 4)} fontSize="8.5" fill="#22D3EE" fontFamily="var(--font-mono)">now {Math.round(now.el)}°</text></g>}
      <text x="2" y={H - 3} fontSize="8" fill="#5B6B82" fontFamily="var(--font-mono)">{A.iata}</text>
      <text x={W - 20} y={H - 3} fontSize="8" fill="#5B6B82" fontFamily="var(--font-mono)">{B.iata}</text>
    </svg>
  );
}
