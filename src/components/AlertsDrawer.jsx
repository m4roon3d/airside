import React, { useEffect, useState } from 'react';
import { Bell, BellRing, X, RefreshCw, Trash2, PlaneTakeoff, Send } from 'lucide-react';
import { Spinner } from './ui.jsx';
import { WatchList } from '../tabs/FareTab.jsx';
import { useWatchState, limitsFor, setState } from '../lib/watchstore.js';
import { checkFollow, unfollow, statusLive } from '../lib/alerts.js';
import { notifPermission, requestNotif, notify, runnerTest, notifSupport } from '../lib/notify.js';
import { usedThisMonth, depDelayOf, notifId } from '../lib/watchcore.js';
import { isNative } from '../lib/platform.js';

const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const when = (t) => (t ? new Date(t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '');

function Meter({ label, used, limit, note }) {
  const pct = Math.min(100, (used / limit) * 100);
  return (
    <div>
      <div className="flex justify-between text-[12px] mb-1"><span className="text-tx2">{label}</span><span className="font-mono">{used} / {limit}</span></div>
      <div className="h-1.5 rounded bg-line2 overflow-hidden"><i className={`block h-full ${pct > 85 ? 'bg-coral' : pct > 60 ? 'bg-amber' : 'bg-cyan'}`} style={{ width: `${pct}%` }} /></div>
      {note && <div className="text-[11px] text-tx3 mt-1">{note}</div>}
    </div>
  );
}

export default function AlertsDrawer({ settings, onClose, onOpenStatus }) {
  const st = useWatchState();
  const [perm, setPerm] = useState('…');
  const [busyId, setBusyId] = useState(null);
  const [testMsg, setTestMsg] = useState('');
  useEffect(() => { notifPermission().then(setPerm); }, []);
  useEffect(() => { const f = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [onClose]);
  const now = Date.now();
  const lim = limitsFor(settings);
  const statusApi = settings.statusProvider === 'aviationstack' ? 'aviationstack' : 'aerodatabox';
  const follows = st.follows;

  const test = async () => {
    let p = perm;
    if (p === 'prompt') { p = await requestNotif(); setPerm(p); }
    if (isNative()) {
      const ok = await runnerTest();
      setTestMsg(ok ? 'Sent from the background checker. If it arrived, alerts can reach you with airside closed.' : 'The background checker didn\'t answer, so this one came from the app.');
      if (!ok) await notify({ id: notifId(`test${Date.now()}`), title: 'airside test alert', body: 'Alerts reach this phone.' });
    } else {
      await notify({ id: notifId(`test${Date.now()}`), title: 'airside test alert', body: 'Alerts reach this browser while airside is open.' });
      setTestMsg(p === 'granted' ? 'Sent. Check your notifications.' : 'Shown inside airside only, because notifications aren\'t allowed for this site.');
    }
  };

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Alerts">
      <div className="absolute inset-0 bg-[#02040a]/65" onClick={onClose} />
      <aside className="absolute right-0 bottom-0 top-14 md:top-0 w-full md:w-[460px] bg-[#0D1322] border-l border-t md:border-t-0 border-line2 rounded-t-2xl md:rounded-none flex flex-col shadow-[-30px_0_60px_rgba(0,0,0,.5)]">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-line">
          <BellRing size={18} className="text-cyan" />
          <div>
            <div className="font-semibold text-[15px]">Alerts</div>
            <div className="text-xs text-tx2">Followed flights and fare watches</div>
          </div>
          <button className="ml-auto w-9 h-9 grid place-items-center rounded-lg border border-line2 text-tx2 hover:text-tx" onClick={onClose} aria-label="Close alerts"><X size={17} /></button>
        </div>
        <div className="overflow-y-auto flex-1 pb-[env(safe-area-inset-bottom)]">
          <section className="px-5 py-4 border-b border-line flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-medium">Notifications</span>
              <span className={`ml-auto font-mono text-[10px] font-semibold tracking-wider px-2 py-0.5 rounded ${perm === 'granted' ? 'text-mint bg-mint/10' : perm === 'denied' ? 'text-coral bg-coral/10' : 'text-amber bg-amber/10'}`}>{perm === 'granted' ? 'ON' : perm === 'denied' ? 'BLOCKED' : perm === 'unsupported' ? 'NOT AVAILABLE' : 'OFF'}</span>
            </div>
            <div className="flex gap-2">
              {perm === 'prompt' && <button className="btn btn-pri flex-1" onClick={async () => setPerm(await requestNotif())}><Bell size={15} />Turn on notifications</button>}
              <button className="btn flex-1" onClick={test}><Send size={14} />Send a test alert</button>
            </div>
            {testMsg && <div className="text-[12px] text-mint">{testMsg}</div>}
            {perm === 'denied' && <div className="note">Notifications are blocked for airside. Allow them in {isNative() ? 'your phone\'s app settings' : 'your browser\'s site settings'}; until then alerts show inside airside only.</div>}
            <p className="text-[12px] text-tx2 leading-relaxed">{notifSupport() === 'native'
              ? 'airside checks in the background about every 15 minutes; Android decides the exact timing, and some phones\' battery savers can delay it. Boarding reminders are set on the phone itself.'
              : 'On the website, checks run while airside is open in a tab. For alerts with airside closed, use the Android app.'}</p>
          </section>

          <section className="px-5 py-4 border-b border-line">
            <h3 className="lbl mb-2.5">Followed flights</h3>
            {follows.length === 0 && <p className="text-[13px] text-tx2">None yet. Open a flight in Status and tap Follow.</p>}
            <div className="flex flex-col gap-2.5">
              {follows.map((f) => {
                const d = depDelayOf(f.snap);
                return (
                  <div key={f.id} className="tbox">
                    <div className="flex items-center gap-2">
                      <button className="font-mono font-semibold text-[14px] hover:text-cyan" onClick={() => { onOpenStatus({ query: f.label, date: f.date }); onClose(); }}>{f.label}</button>
                      <span className="text-[12px] text-tx2">{f.route} · {f.date}</span>
                      <span className={`ml-auto chip !py-0.5 !text-[11px] ${/cancel/i.test(f.snap?.status) ? 'chip-rd' : d >= 15 ? 'chip-am' : 'chip-gr'}`}>{/cancel/i.test(f.snap?.status) ? 'Cancelled' : d >= 15 ? `+${d} min` : f.snap?.status === 'Scheduled' ? 'On time' : f.snap?.status || 'On time'}</span>
                    </div>
                    <div className="text-[12px] text-tx2 mt-1.5 font-mono">{[f.snap?.depEstL && `Leaves ${f.snap.depEstL}`, f.snap?.depGate && `gate ${f.snap.depGate}`, f.snap?.depTerm && `T${String(f.snap.depTerm).replace(/^T/i, '')}`].filter(Boolean).join(' · ')}</div>
                    {f.events?.[0] && <div className="text-[12px] text-cyan mt-1">{f.events[0].title}</div>}
                    <div className="flex items-center gap-2 mt-2">
                      <span className="flex-1 text-[11px] text-tx3">{f.note || (f.done ? 'Finished' : f.nextCheck ? `Next check ${when(f.nextCheck)}` : '')}{f.demo ? ' · demo' : ''}</span>
                      <button className="text-tx3 hover:text-cyan p-1" disabled={busyId === f.id || f.done} onClick={async () => { setBusyId(f.id); await checkFollow(settings, f, { force: true }); setBusyId(null); }} aria-label={`Check ${f.label} now`}>{busyId === f.id ? <Spinner size={13} /> : <RefreshCw size={14} />}</button>
                      <button className="text-tx3 hover:text-coral p-1" onClick={() => unfollow(f.id)} aria-label={`Stop following ${f.label}`}><Trash2 size={14} /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="px-5 py-4 border-b border-line">
            <h3 className="lbl mb-2.5">Fare watches</h3>
            {st.watches.length ? <WatchList settings={settings} bare /> : <p className="text-[13px] text-tx2">None yet. Run a search in Fare Scout and tap Watch for price drops.</p>}
          </section>

          <section className="px-5 py-4 border-b border-line flex flex-col gap-3">
            <h3 className="lbl">This month's free allowance</h3>
            {statusLive(settings) && <Meter label={statusApi === 'aviationstack' ? 'AviationStack calls' : 'AeroDataBox lookups'} used={usedThisMonth(st.usage, statusApi, now)} limit={lim[statusApi]} note="Status, boards and plane lookups. Automatic flight checks pause at the limit; you can change it in Settings." />}
            {settings.serpapiKey && <Meter label="SerpApi searches" used={usedThisMonth(st.usage, 'serpapi', now)} limit={lim.serpapi} note="Fare watches pause at 200, keeping 50 for your own searches." />}
            {!statusLive(settings) && !settings.serpapiKey && <p className="text-[13px] text-tx2">No keys yet, so everything runs on demo data and nothing is counted.</p>}
          </section>

          <section className="px-5 py-4">
            <div className="flex items-center mb-2.5"><h3 className="lbl">Recent alerts</h3>{st.feed.length > 0 && <button className="ml-auto text-[11px] text-tx3 underline" onClick={() => setState((s) => ({ ...s, feed: [] }))}>Clear</button>}</div>
            {st.feed.length === 0 && <p className="text-[13px] text-tx2">Nothing yet.</p>}
            {st.feed.slice(0, 20).map((e, i) => (
              <div key={i} className="py-2 border-b border-dashed border-line last:border-0">
                <div className="flex gap-2 items-baseline"><PlaneTakeoff size={12} className="text-tx3 shrink-0" /><span className="text-[13px] font-medium flex-1">{e.title}</span><span className="font-mono text-[10.5px] text-tx3 shrink-0">{ago(e.at)}</span></div>
                {e.body && <div className="text-[12px] text-tx2 mt-0.5 pl-5">{e.body}{e.demo ? ' (demo)' : ''}</div>}
              </div>
            ))}
          </section>
        </div>
      </aside>
    </div>
  );
}
