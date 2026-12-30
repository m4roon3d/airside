import React, { useEffect, useMemo, useState } from 'react';
import { Search, CalendarDays, Sparkles, Mail, RotateCcw, Check, Minus, Info, Bell, BellRing } from 'lucide-react';
import InboundCard from '../components/InboundCard.jsx';
import { useWatchState } from '../lib/watchstore.js';
import { follow, unfollow, followId } from '../lib/alerts.js';
import { notifPermission, requestNotif } from '../lib/notify.js';
import { PlaneIcon, Spinner, CopyButton } from '../components/ui.jsx';
import { getStatus, DEMO_SUGGESTIONS } from '../lib/status.js';
import { assess, draftEmail, RULE_SOURCES } from '../lib/rules.js';
import { gemini } from '../lib/gemini.js';
import { fmtDur, fmtTime, tzAbbr } from '../lib/geo.js';
import { getRecent, pushRecent } from '../lib/storage.js';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const LAW_LABEL = { DGCA: 'DGCA India', EU261: 'EU261', UK261: 'UK261', USDOT: 'US DOT' };

export default function StatusTab({ settings, request, onOpenSettings }) {
  const [q, setQ] = useState(request?.query || 'AI 505');
  const [date, setDate] = useState(request?.date || today());
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const statusLive = settings.statusProvider === 'aviationstack' ? !!settings.aviationstackKey : !!settings.aerodataboxKey;
  const [recentRaw, setRecent] = useState(() => getRecent('flights'));
  const recent = statusLive ? recentRaw : [...recentRaw, ...DEMO_SUGGESTIONS.filter((x) => !recentRaw.includes(x))].slice(0, 7);
  const [hint, setHint] = useState(request?.hint || null);

  const run = async (query = q, d = date, h = hint) => {
    setLoading(true); setErr('');
    try {
      const r = await getStatus(settings, query, d, h);
      setRes({ ...r, date: d }); setRecent(pushRecent('flights', r.flight.flightLabel));
    } catch (e) { setErr(e.message); setRes(null); }
    setLoading(false);
  };
  useEffect(() => { if (request) { setQ(request.query); setDate(request.date); setHint(request.hint); run(request.query, request.date, request.hint); } else run(); }, [request?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden">
      <div className="max-w-[1240px] mx-auto p-3.5 sm:p-5">
        <form className="flex flex-wrap gap-2.5" onSubmit={(e) => { e.preventDefault(); setHint(null); run(q, date, null); }}>
          <label className="field flex-[1_1_240px]"><Search size={17} className="text-tx3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Flight number, e.g. AI 505" className="font-mono font-semibold !text-[16px] uppercase" aria-label="Flight number" autoCapitalize="characters" />
          </label>
          <label className="field flex-[1_1_150px] sm:flex-[0_0_180px]"><CalendarDays size={17} className="text-tx3" />
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="font-mono [color-scheme:dark]" aria-label="Date" />
          </label>
          <button className="btn btn-pri min-h-[44px] flex-[1_1_120px] sm:flex-none" disabled={loading}>{loading ? <Spinner /> : null}Track flight</button>
        </form>
        <div className="flex flex-wrap items-center gap-2 mt-3 mb-4">
          <span className="lbl">Recent</span>
          {recent.map((r) => <button key={r} className="chip hover:text-tx" onClick={() => { setQ(r); setHint(null); run(r, date, null); }}>{r}</button>)}
        </div>

        {err && <div className="err mb-4">{err} {/key|refused|plan|https/i.test(err) && <button className="underline ml-1" onClick={onOpenSettings}>Open settings</button>}</div>}
        {res && <Result res={res} settings={settings} />}
        {!res && !err && loading && <div className="grid place-items-center py-24 text-tx3"><Spinner size={22} /></div>}
      </div>
    </div>
  );
}

function T({ d, tz, strike, cls = '' }) {
  if (!d) return <b className="text-tx3">—</b>;
  return <b className={`${strike ? 'line-through !text-tx3' : ''} ${cls}`}>{fmtTime(d, tz)}</b>;
}

function Result({ res, settings }) {
  const f = res.flight;
  const now = Date.now();
  const depT = f.dep.actual || f.dep.est || f.dep.sched, arrT = f.arr.actual || f.arr.est || f.arr.sched;
  const prog = depT && arrT ? Math.max(0, Math.min(1, (now - depT) / (arrT - depT))) : 0;
  const delayed = f.depDelayMin >= 15;
  const cancelled = /cancel/i.test(f.status);
  const chip = cancelled ? ['chip chip-rd', 'Cancelled'] : delayed ? ['chip chip-am', `Delayed ${fmtDur(f.depDelayMin)}`] : f.depDelayMin <= -5 ? ['chip chip-gr', 'Early'] : ['chip chip-gr', 'On time'];
  const phase = cancelled ? 'Cancelled' : now < depT ? `Departs in ${fmtDur((depT - now) / 60000)}` : now < arrT ? `In air · ${fmtDur((arrT - now) / 60000)} left` : 'Landed';
  const dateTxt = new Intl.DateTimeFormat('en-GB', { timeZone: f.dep.tz, weekday: 'short', day: 'numeric', month: 'short' }).format(f.dep.sched);

  return (
    <div className="grid grid-cols-1 gap-4 items-start lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="card p-4 sm:p-5 lg:col-start-1 lg:row-start-1">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-[10px] grid place-items-center font-mono font-bold text-[12px] text-white shrink-0" style={{ background: f.airlineColor || '#334155' }}>{f.airlineIata}</div>
          <div className="min-w-0"><div className="font-semibold truncate">{f.airlineName} · {f.flightLabel}</div><div className="text-xs text-tx2 truncate">{[f.aircraft, dateTxt].filter(Boolean).join(' · ')}</div></div>
          <span className={`${chip[0]} ml-auto`}>{chip[1]}</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0"><div className="font-mono font-bold text-[30px] sm:text-[34px] tracking-wide leading-none">{f.dep.iata}</div><div className="text-xs text-tx2 mt-1.5 truncate">{f.dep.city} · {f.dep.name}</div></div>
          <div className="text-center text-tx3 font-mono text-[11px] shrink-0"><PlaneIcon className="w-5 h-5 text-cyan rotate-90 mx-auto mb-1" />{fmtDur(f.blockMin)}</div>
          <div className="min-w-0 text-right"><div className="font-mono font-bold text-[30px] sm:text-[34px] tracking-wide leading-none">{f.arr.iata}</div><div className="text-xs text-tx2 mt-1.5 truncate">{f.arr.city} · {f.arr.name}</div></div>
        </div>
        <div className="h-1 rounded bg-line2 relative mt-5 mb-1.5"><i className="absolute inset-y-0 left-0 rounded bg-gradient-to-r from-cyan to-amber" style={{ width: `${prog * 100}%` }} /></div>
        <div className="flex justify-between font-mono text-[11px] text-tx3"><span>{f.dep.actual ? `Departed ${fmtTime(f.dep.actual, f.dep.tz)}` : `${f.distanceKm ? Math.round(f.distanceKm).toLocaleString('en-IN') + ' km' : ''}`}</span><span>{phase}</span></div>
        <div className="grid grid-cols-2 gap-3 mt-4">
          <div className="tbox">
            <h4 className="lbl mb-2">Departure · {tzAbbr(f.dep.tz, f.dep.sched)}</h4>
            <div className="trow"><span>Terminal</span><b>{f.dep.terminal || '—'}</b></div>
            <div className="trow"><span>Gate</span><b>{f.dep.gate || '—'}</b></div>
            <div className="trow"><span>Scheduled</span><T d={f.dep.sched} tz={f.dep.tz} strike={delayed && !cancelled} /></div>
            <div className="trow"><span>{f.dep.actual ? 'Actual' : 'Estimated'}</span><T d={f.dep.actual || f.dep.est} tz={f.dep.tz} cls={delayed ? '!text-amber' : '!text-mint'} /></div>
          </div>
          <div className="tbox">
            <h4 className="lbl mb-2">Arrival · {tzAbbr(f.arr.tz, f.arr.sched)}</h4>
            <div className="trow"><span>Terminal</span><b>{f.arr.terminal || '—'}</b></div>
            <div className="trow"><span>{f.arr.belt ? 'Belt' : 'Gate'}</span><b>{f.arr.belt || f.arr.gate || '—'}</b></div>
            <div className="trow"><span>Scheduled</span><T d={f.arr.sched} tz={f.arr.tz} strike={f.arrDelayMin >= 15 && !cancelled} /></div>
            <div className="trow"><span>{f.arr.actual ? 'Actual' : 'Estimated'}</span><T d={f.arr.actual || f.arr.est} tz={f.arr.tz} cls={f.arrDelayMin >= 15 ? '!text-amber' : '!text-mint'} /></div>
          </div>
        </div>
        <FollowButton f={f} date={res.date} settings={settings} demo={!!res.demo} />
        <div className="font-mono text-[11px] text-tx3 mt-3">
          {res.demo ? 'Demo data · add a flight status key in Settings for live times' : `${f.provider} · ${res.cachedAt && Date.now() - res.cachedAt > 5000 ? `cached ${Math.round((Date.now() - res.cachedAt) / 60000)} min ago` : 'just fetched'} · refreshes after 10 min`}
        </div>
      </div>
      <div className="lg:col-start-1 lg:row-start-2"><InboundCard f={f} date={res.date} settings={settings} /></div>
      <div className="lg:col-start-2 lg:row-start-1 lg:row-span-2"><Copilot f={f} settings={settings} /></div>
    </div>
  );
}

function FollowButton({ f, date, settings, demo }) {
  const st = useWatchState();
  const id = followId(f.flightLabel, date);
  const item = st.follows.find((x) => x.id === id && !x.done);
  const [msg, setMsg] = useState('');
  const over = f.arr.actual || /cancel/i.test(f.status);
  const toggle = async () => {
    if (item) { unfollow(id); setMsg(''); return; }
    const it = follow(settings, f, date, demo);
    let p = await notifPermission();
    if (p === 'prompt') p = await requestNotif();
    setMsg(p === 'granted' ? '' : p === 'denied' ? 'Notifications are blocked, so alerts show inside airside only.' : '');
    if (!demo && it.cost) setMsg((m) => m || `Uses about ${it.cost} status lookups until it lands.`);
  };
  if (over && !item) return null;
  return (
    <div className="mt-4">
      <button className={`btn w-full ${item ? 'border-cyan/50 text-cyan bg-cyan/[.06]' : ''}`} onClick={toggle} aria-pressed={!!item}>
        {item ? <BellRing size={15} /> : <Bell size={15} />}{item ? `Following ${f.flightLabel} · tap to stop` : `Follow ${f.flightLabel} for alerts`}
      </button>
      <p className="text-[11.5px] text-tx3 mt-1.5 leading-relaxed">{msg || (item ? (demo ? 'Demo alerts arrive every couple of minutes while airside is open.' : 'Alerts for delays, gate changes, boarding and landing.') : 'Delays, gate changes, boarding and landing, on your phone.')}</p>
    </div>
  );
}

function Copilot({ f, settings }) {
  const a = useMemo(() => assess(f), [f]);
  const [name, setName] = useState(() => localStorage.getItem('airside.claimName') || '');
  const [pnr, setPnr] = useState('');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => { setDraft(null); setNote(''); }, [f.flightLabel, f.dep.sched?.getTime()]);

  const facts = {
    flightLabel: f.flightLabel, airlineName: f.airlineName, dep: f.dep, arr: f.arr,
    dateText: new Intl.DateTimeFormat('en-GB', { timeZone: f.dep.tz, day: 'numeric', month: 'long', year: 'numeric' }).format(f.dep.sched),
    schedDepText: fmtTime(f.dep.sched, f.dep.tz), actDepText: f.dep.actual || f.dep.est ? fmtTime(f.dep.actual || f.dep.est, f.dep.tz) : '',
  };

  const make = async () => {
    try { localStorage.setItem('airside.claimName', name); } catch { /* */ }
    const local = draftEmail(facts, a, { name: name || undefined, pnr: pnr || undefined });
    if (!settings.geminiKey) { setDraft(local); setNote('Drafted offline from airside\'s built-in rules. Add a Gemini key for a tailored draft.'); return; }
    setBusy(true); setNote('');
    try {
      const prompt = `You are a polite, precise passenger-rights assistant. Write a short claim email from the passenger to the airline.
Facts (trust these exactly, do not invent others):
- Flight ${f.flightLabel} (${f.airlineName}) on ${facts.dateText}, ${f.dep.city} ${f.dep.iata} (${f.dep.country}) to ${f.arr.city} ${f.arr.iata} (${f.arr.country}), ${Math.round(f.distanceKm)} km, scheduled block time ${fmtDur(f.blockMin)}.
- Status: ${f.status}. Departure delay ${fmtDur(a.depDelay)}, arrival delay ${fmtDur(a.arrDelay)}. Scheduled departure ${facts.schedDepText} local${facts.actDepText ? `, actual/estimated ${facts.actDepText}` : ''}.
- Rules that apply: ${a.applies.map((x) => RULE_SOURCES[x]).join('; ') || 'none of DGCA, EU261, UK261 or US DOT'}.
- Entitlements already worked out: ${a.items.map((i) => `${i.law} ${i.title}: ${i.ok ? 'YES' : 'no'} (${i.text})`).join(' | ')}.
- Passenger name: ${name || '[Your name]'}; PNR: ${pnr || '[your PNR]'}.
Ask only for entitlements marked YES. Keep placeholders in square brackets for anything unknown, such as receipts or amounts. Under 200 words. Plain text. Start with a line "Subject: ..." then a blank line, then the body.`;
      const text = await gemini(settings, prompt, { temperature: 0.3 });
      const m = text.match(/^\s*Subject:\s*(.+)\n+([\s\S]*)$/i);
      setDraft(m ? { subject: m[1].trim(), body: m[2].trim() } : { subject: local.subject, body: text.trim() });
      setNote('Drafted by Gemini from the facts above. Check it before sending.');
    } catch (e) { setDraft(local); setNote(`Gemini didn't answer (${e.message}), so this is the offline draft.`); }
    setBusy(false);
  };

  const full = draft ? `Subject: ${draft.subject}\n\n${draft.body}` : '';
  return (
    <div className="card overflow-hidden">
      <div className="card-h"><Sparkles size={14} className="text-cyan" />AI Delay Copilot<span className="flex-1" /><span className="normal-case tracking-normal font-medium text-tx3">{settings.geminiKey ? 'Gemini' : 'Offline rules'}</span></div>
      <div className="p-4">
        <div className="flex flex-wrap gap-1.5 mb-3">
          {['DGCA', 'EU261', 'UK261', 'USDOT'].map((k) => <span key={k} className={a.j[k] ? 'chip chip-gr' : 'chip opacity-45 line-through'}>{a.j[k] && <Check size={12} />}{LAW_LABEL[k]}</span>)}
        </div>
        {a.items.length === 0 && <p className="text-sm text-tx2 py-2">None of the four rule sets covers this route, so any help comes from the airline's own conditions of carriage.</p>}
        <ul>
          {a.items.map((it, i) => (
            <li key={i} className="flex gap-2.5 py-2.5 border-b border-dashed border-line last:border-0 text-[13px] leading-snug">
              <span className={`w-5 h-5 rounded-md grid place-items-center shrink-0 ${it.ok ? 'bg-mint/12 text-mint' : 'bg-white/5 text-tx3'}`}>{it.ok ? <Check size={12} /> : <Minus size={12} />}</span>
              <div><b className="font-semibold">{it.title}.</b> <span className="text-tx2">{it.text}</span>{a.applies.length > 1 && <span className="text-tx3"> ({LAW_LABEL[it.law]})</span>}</div>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <label className="field !min-h-[40px]"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" /></label>
          <label className="field !min-h-[40px]"><input value={pnr} onChange={(e) => setPnr(e.target.value.toUpperCase())} placeholder="PNR (optional)" className="font-mono" aria-label="Booking reference" /></label>
        </div>
        {!draft && <button className="btn btn-pri w-full mt-3" onClick={make} disabled={busy}>{busy ? <Spinner /> : <Sparkles size={15} />}Draft claim email</button>}
        {draft && (
          <>
            <div className="mt-3 rounded-[10px] border border-line bg-[#0A0F1A]">
              <input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} className="w-full bg-transparent px-3.5 pt-3 pb-2 font-semibold text-[13px] outline-0 border-b border-line" aria-label="Subject" />
              <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={12} className="w-full bg-transparent px-3.5 py-3 text-[13px] leading-relaxed text-[#CBD5E1] outline-0 resize-y" aria-label="Email body" />
            </div>
            {note && <div className="text-xs text-tx3 mt-2 flex gap-1.5"><Info size={13} className="shrink-0 mt-px" />{note}</div>}
            <div className="flex gap-2 mt-3 flex-wrap">
              <CopyButton text={full} label="Copy email" className="btn btn-pri flex-1" />
              <a className="btn" href={`mailto:?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`}><Mail size={15} />Open in mail</a>
              <button className="btn" onClick={make} disabled={busy}>{busy ? <Spinner /> : <RotateCcw size={15} />}Redraft</button>
            </div>
          </>
        )}
        <p className="text-[11px] text-tx3 mt-3 leading-relaxed">A summary of the rules, not legal advice. Airlines don't owe compensation for extraordinary causes such as bad weather or air traffic control.</p>
      </div>
    </div>
  );
}
