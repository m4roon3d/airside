import React, { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { Radar, PlaneTakeoff, Ticket, Sun, Settings } from 'lucide-react';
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
  const now = useClock();

  const setSettings = (s) => { setSettingsState(s); saveSettings(s); };
  // Android back button: close Settings, then go back to Radar, then leave the app.
  const nav = useRef({}); nav.current = { tab, drawer };
  useEffect(() => {
    if (!window.Capacitor?.isNativePlatform?.()) return;
    let handle;
    import('@capacitor/app').then(({ App: CapApp }) => CapApp.addListener('backButton', () => {
      if (nav.current.drawer) setDrawer(false);
      else if (nav.current.tab !== 'radar') setTab('radar');
      else CapApp.exitApp();
    })).then((h) => { handle = h; }).catch(() => {});
    return () => { handle?.remove?.(); };
  }, []);
  useEffect(() => { history.replaceState(null, '', `#${tab}`); }, [tab]);
  useEffect(() => { const f = () => { const h = location.hash.slice(1); if (TABS.some((t) => t.id === h)) setTab(h); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);

  const statusLive = settings.statusProvider === 'aviationstack' ? !!settings.aviationstackKey : !!settings.aerodataboxKey;
  const badge = tab === 'seat' ? { cls: 'badge badge-cy', text: 'OFFLINE MATH' }
    : (tab === 'radar' && radarInfo.demo) || (tab === 'status' && !statusLive) || (tab === 'fares' && !settings.serpapiKey)
      ? { cls: 'badge', text: tab === 'fares' ? 'ESTIMATES' : 'DEMO MODE', title: 'No live data for this tab. Add keys in Settings.' }
      : { cls: 'badge badge-gr', text: 'LIVE' };

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const local = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const zulu = now.toISOString().slice(11, 16);

  const openStatus = (req) => { setStatusReq({ ...req, at: Date.now() }); setTab('status'); };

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
        <button className={`w-9 h-9 grid place-items-center rounded-lg border bg-panel ${drawer ? 'text-cyan border-cyan/50' : 'text-tx2 border-line2 hover:text-tx'}`} onClick={() => setDrawer(true)} aria-label="Settings and API keys">
          <Settings size={17} strokeWidth={1.8} />
        </button>
      </header>

      <main className="flex-1 min-h-0 relative">
        <div className={tab === 'radar' ? 'absolute inset-0' : 'hidden'}>
          <Suspense fallback={<div className="h-full grid place-items-center text-tx3 font-mono text-xs">Loading radar…</div>}>
            <RadarTab settings={settings} active={tab === 'radar'} onOpenStatus={openStatus} onInfo={setRadarInfo} onOpenSettings={() => setDrawer(true)} />
          </Suspense>
        </div>
        {tab === 'status' && <StatusTab settings={settings} request={statusReq} onOpenSettings={() => setDrawer(true)} />}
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

      {drawer && <SettingsDrawer settings={settings} onChange={setSettings} onClose={() => setDrawer(false)} />}
    </div>
  );
}
