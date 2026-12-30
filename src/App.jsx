import React, { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { Radar, PlaneTakeoff, Ticket, Sun, Settings, Bell, BellRing, TowerControl, X } from 'lucide-react';
import AlertsDrawer from './components/AlertsDrawer.jsx';
import OverheadView from './components/OverheadView.jsx';
import AirportTab from './tabs/AirportTab.jsx';
import { useWatchState, subscribe as watchSubscribe } from './lib/watchstore.js';
import { runDue, pullFromRunner, pushToRunner, statusLive as statusLiveOf } from './lib/alerts.js';
import { onToast } from './lib/notify.js';
import { isNative } from './lib/platform.js';
import { Logo } from './components/ui.jsx';
import SettingsDrawer from './components/SettingsDrawer.jsx';
import { loadSettings, saveSettings } from './lib/storage.js';
import { tzAbbr } from './lib/geo.js';
import StatusTab from './tabs/StatusTab.jsx';
import FareTab from './tabs/FareTab.jsx';
import SeatTab from './tabs/SeatTab.jsx';

const RadarTab = lazy(() => import('./tabs/RadarTab.jsx'));

const TABS = [
  { id: 'radar', name: 'Radar', short: 'Radar', icon: Radar },
  { id: 'status', name: 'Status', short: 'Status', icon: PlaneTakeoff },
  { id: 'airports', name: 'Airports', short: 'Airports', icon: TowerControl },
  { id: 'fares', name: 'Fare Scout', short: 'Fares', icon: Ticket },
  { id: 'seat', name: 'Seat Planner', short: 'Seat', icon: Sun },
];

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  return now;
}

export default function App() {
  const [settings, setSettingsState] = useState(loadSettings);
  const [tab, setTab] = useState(() => (TABS.some((t) => t.id === location.hash.slice(1)) ? location.hash.slice(1) : 'radar'));
  const [drawer, setDrawer] = useState(false);
  const [statusReq, setStatusReq] = useState(null); // { query, date, hint } sent from the radar
  const [radarInfo, setRadarInfo] = useState({ demo: true });
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [overhead, setOverhead] = useState(false);
  const [toasts, setToasts] = useState([]);
  const watch = useWatchState();
  const activeAlerts = watch.follows.filter((f) => !f.done).length + watch.watches.filter((w) => !w.done).length;
  const now = useClock();
  const settingsRef = useRef(settings); settingsRef.current = settings;

  // Alerts: check what's due every 30 seconds while airside is open, and hand over to the
  // Android background checker when the app goes to the background.
  useEffect(() => {
    let alive = true;
    const tick = () => { if (alive && document.visibilityState !== 'hidden') runDue(settingsRef.current).catch(() => {}); };
    (async () => { if (isNative()) await pullFromRunner(); setTimeout(tick, 2500); })();
    const t = setInterval(tick, 30000);
    const vis = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', vis);
    let handle;
    if (isNative()) {
      import('@capacitor/app').then(({ App: CapApp }) => CapApp.addListener('appStateChange', async ({ isActive }) => {
        if (isActive) { await pullFromRunner(); tick(); } else pushToRunner(settingsRef.current);
      })).then((h) => { handle = h; }).catch(() => {});
    }
    return () => { alive = false; clearInterval(t); document.removeEventListener('visibilitychange', vis); handle?.remove?.(); };
  }, []);
  useEffect(() => {
    if (!isNative()) return;
    let timer;
    const push = () => { clearTimeout(timer); timer = setTimeout(() => pushToRunner(settingsRef.current), 1500); };
    push();
    const off = watchSubscribe(push);
    return () => { off(); clearTimeout(timer); };
  }, [settings.aerodataboxKey, settings.serpapiKey, settings.statusProvider, settings.adbBudget]);
  useEffect(() => onToast((t) => {
    const id = Math.random();
    setToasts((l) => [...l.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), 7000);
  }), []);

  const setSettings = (s) => { setSettingsState(s); saveSettings(s); };
  // Android back button: close Settings, then go back to Radar, then leave the app.
  const nav = useRef({}); nav.current = { tab, drawer, alertsOpen, overhead };
  useEffect(() => {
    if (!window.Capacitor?.isNativePlatform?.()) return;
    let handle;
    import('@capacitor/app').then(({ App: CapApp }) => CapApp.addListener('backButton', () => {
      if (nav.current.drawer) setDrawer(false);
      else if (nav.current.alertsOpen) setAlertsOpen(false);
      else if (nav.current.overhead) setOverhead(false);
      else if (nav.current.tab !== 'radar') setTab('radar');
      else CapApp.exitApp();
    })).then((h) => { handle = h; }).catch(() => {});
    return () => { handle?.remove?.(); };
  }, []);
  useEffect(() => { history.replaceState(null, '', `#${tab}`); }, [tab]);
  useEffect(() => { const f = () => { const h = location.hash.slice(1); if (TABS.some((t) => t.id === h)) setTab(h); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);

  const statusLive = statusLiveOf(settings);
  const badge = tab === 'seat' ? { cls: 'badge badge-cy', text: 'OFFLINE MATH' }
    : (tab === 'radar' && radarInfo.demo) || ((tab === 'status' || tab === 'airports') && !statusLive) || (tab === 'fares' && !settings.serpapiKey)
      ? { cls: 'badge', text: tab === 'fares' ? 'ESTIMATES' : 'DEMO MODE', title: 'No live data for this tab. Add keys in Settings.' }
      : { cls: 'badge badge-gr', text: 'LIVE' };

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const local = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const zulu = now.toISOString().slice(11, 16);

  const openStatus = (req) => { setStatusReq({ ...req, at: Date.now() }); setOverhead(false); setTab('status'); };

  return (
    <div className="h-full flex flex-col bg-obsidian">
      <header className="flex items-center gap-3 sm:gap-4 px-3.5 sm:px-5 h-14 border-b border-line bg-gradient-to-b from-[#0D1220] to-obsidian shrink-0 pt-[env(safe-area-inset-top)] box-content">
        <Logo />
        <nav className="hidden md:flex gap-1 ml-3" aria-label="Sections">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-[13px] font-medium transition ${tab === t.id ? 'bg-cyan/10 text-cyan shadow-[inset_0_0_0_1px_rgba(34,211,238,.25)]' : 'text-tx2 hover:text-tx hover:bg-white/[.03]'}`}>
              <t.icon size={16} strokeWidth={1.8} />{t.name}
            </button>
          ))}
        </nav>
        <div className="flex-1" />
        <span className={badge.cls} title={badge.title}><i />{badge.text}</span>
        <span className="hidden lg:inline font-mono text-xs text-tx2"><b className="text-tx font-medium">{local}</b> {tzAbbr(tz)} · {zulu}Z</span>
        <button className={`relative w-9 h-9 grid place-items-center rounded-lg border bg-panel ${alertsOpen ? 'text-cyan border-cyan/50' : 'text-tx2 border-line2 hover:text-tx'}`} onClick={() => setAlertsOpen(true)} aria-label={`Alerts${activeAlerts ? `, ${activeAlerts} active` : ''}`}>
          {activeAlerts ? <BellRing size={17} strokeWidth={1.8} className="text-cyan" /> : <Bell size={17} strokeWidth={1.8} />}
          {activeAlerts > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-cyan text-[#04202A] font-mono text-[10px] font-bold grid place-items-center">{activeAlerts}</span>}
        </button>
        <button className={`w-9 h-9 grid place-items-center rounded-lg border bg-panel ${drawer ? 'text-cyan border-cyan/50' : 'text-tx2 border-line2 hover:text-tx'}`} onClick={() => setDrawer(true)} aria-label="Settings and API keys">
          <Settings size={17} strokeWidth={1.8} />
        </button>
      </header>

      <main className="flex-1 min-h-0 relative">
        <div className={tab === 'radar' && !overhead ? 'absolute inset-0' : 'hidden'}>
          <Suspense fallback={<div className="h-full grid place-items-center text-tx3 font-mono text-xs">Loading radar…</div>}>
            <RadarTab settings={settings} active={tab === 'radar' && !overhead} onOpenStatus={openStatus} onInfo={setRadarInfo} onOpenSettings={() => setDrawer(true)} onOverhead={() => setOverhead(true)} />
          </Suspense>
        </div>
        {tab === 'status' && <StatusTab settings={settings} request={statusReq} onOpenSettings={() => setDrawer(true)} />}
        {tab === 'airports' && <AirportTab settings={settings} onOpenStatus={openStatus} onOpenSettings={() => setDrawer(true)} />}
        {overhead && tab === 'radar' && <OverheadView settings={settings} onClose={() => setOverhead(false)} onOpenStatus={openStatus} />}
        <div className="pointer-events-none absolute right-3 top-3 z-40 flex flex-col gap-2 w-[min(340px,calc(100vw-24px))]" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="pointer-events-auto glass px-3.5 py-3 flex gap-2.5 shadow-[0_14px_40px_rgba(0,0,0,.5)] border-cyan/30">
              <BellRing size={16} className="text-cyan shrink-0 mt-0.5" />
              <button className="text-left flex-1 min-w-0" onClick={() => { setAlertsOpen(true); setToasts((l) => l.filter((x) => x.id !== t.id)); }}>
                <div className="text-[13px] font-semibold">{t.title}</div>
                {t.body && <div className="text-[12px] text-tx2 mt-0.5">{t.body}</div>}
              </button>
              <button className="text-tx3 hover:text-tx shrink-0" onClick={() => setToasts((l) => l.filter((x) => x.id !== t.id))} aria-label="Dismiss"><X size={14} /></button>
            </div>
          ))}
        </div>
        {tab === 'fares' && <FareTab settings={settings} onOpenSettings={() => setDrawer(true)} />}
        {tab === 'seat' && <SeatTab />}
      </main>

      <nav className="md:hidden flex shrink-0 border-t border-line bg-[#0A0E18] pb-[env(safe-area-inset-bottom)]" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}
            className={`flex-1 flex flex-col items-center justify-center gap-1 h-16 text-[10.5px] font-medium ${tab === t.id ? 'text-cyan' : 'text-tx3'}`}>
            <t.icon size={20} strokeWidth={1.8} />{t.short}
          </button>
        ))}
      </nav>

      {alertsOpen && <AlertsDrawer settings={settings} onClose={() => setAlertsOpen(false)} onOpenStatus={openStatus} />}
      {drawer && <SettingsDrawer settings={settings} onChange={setSettings} onClose={() => setDrawer(false)} />}
    </div>
  );
}
