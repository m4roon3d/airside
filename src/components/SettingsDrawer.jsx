import React, { useEffect, useState } from 'react';
import { KeyRound, X, Eye, EyeOff, Trash2, ExternalLink } from 'lucide-react';
import { cacheClear, clearKeys } from '../lib/storage.js';

function Secret({ value, onChange, placeholder, id }) {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value.trim())} placeholder={placeholder}
        autoComplete="off" spellCheck="false" className="font-mono" />
      {value && <button type="button" className="text-tx3 hover:text-tx p-1" onClick={() => setShow(!show)} aria-label={show ? 'Hide key' : 'Show key'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>}
    </div>
  );
}

function State({ ok, warn, text }) {
  const cls = ok ? 'text-mint bg-mint/10' : warn ? 'text-amber bg-amber/10' : 'text-tx3 bg-panel2';
  return <span className={`ml-auto font-mono text-[10px] font-semibold tracking-wider px-2 py-0.5 rounded ${cls}`}>{text}</span>;
}

function Section({ title, sub, state, children }) {
  return (
    <section className="px-5 py-4 border-b border-line">
      <h3 className="flex items-center gap-2 font-semibold text-[14px]">{title}{state}</h3>
      {sub && <p className="text-xs text-tx2 mt-1 mb-3 leading-relaxed">{sub}</p>}
      <div className="flex flex-col gap-2.5">{children}</div>
    </section>
  );
}

const A = ({ href, children }) => <a href={href} target="_blank" rel="noreferrer" className="text-cyan hover:underline inline-flex items-center gap-1">{children}<ExternalLink size={11} /></a>;

export default function SettingsDrawer({ settings, onChange, onClose }) {
  const s = settings;
  const set = (k) => (v) => onChange({ ...s, [k]: v });
  const [msg, setMsg] = useState('');
  useEffect(() => { const f = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [onClose]);
  const statusKey = s.statusProvider === 'aviationstack' ? 'aviationstackKey' : 'aerodataboxKey';

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Settings and API keys">
      <div className="absolute inset-0 bg-[#02040a]/65" onClick={onClose} />
      <aside className="absolute right-0 bottom-0 top-14 md:top-0 w-full md:w-[460px] bg-[#0D1322] border-l border-t md:border-t-0 border-line2 rounded-t-2xl md:rounded-none flex flex-col shadow-[-30px_0_60px_rgba(0,0,0,.5)]">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-line">
          <KeyRound size={18} className="text-cyan" />
          <div>
            <div className="font-semibold text-[15px]">Settings · API keys</div>
            <div className="text-xs text-tx2">Saved only in this browser. Every key is optional.</div>
          </div>
          <button className="ml-auto w-9 h-9 grid place-items-center rounded-lg border border-line2 text-tx2 hover:text-tx" onClick={onClose} aria-label="Close settings"><X size={17} /></button>
        </div>

        <div className="overflow-y-auto flex-1 pb-[env(safe-area-inset-bottom)]">
          <Section title="Live positions" sub="Where the radar gets aircraft from. Auto tries OpenSky, then ADSB.lol, then demo traffic."
            state={<State ok={s.radarSource !== 'demo'} text={s.radarSource === 'demo' ? 'DEMO' : s.openskyId ? 'OPENSKY KEY' : 'NO KEY NEEDED'} />}>
            <label className="field"><select value={s.radarSource} onChange={(e) => set('radarSource')(e.target.value)} aria-label="Radar source">
              <option value="auto">Auto: OpenSky, then ADSB.lol, then demo</option>
              <option value="opensky">OpenSky Network only</option>
              <option value="adsblol">ADSB.lol only</option>
              <option value="demo">Demo traffic only</option>
            </select></label>
            <Secret value={s.openskyId} onChange={set('openskyId')} placeholder="OpenSky client ID (optional)" />
            <Secret value={s.openskySecret} onChange={set('openskySecret')} placeholder="OpenSky client secret (optional)" />
            <div className="note">Anonymous OpenSky access allows 400 credits a day, so airside asks for one map area at a time and refreshes every 30 seconds at most. OpenSky's sign-in server may not accept requests from web pages; if so, airside carries on anonymously. ADSB.lol needs no key. <A href="https://opensky-network.org/my-opensky/account">OpenSky account</A></div>
          </Section>

          <Section title="Flight status" sub="Terminals, gates, and scheduled versus estimated times. Lookups are cached for 10 minutes."
            state={<State ok={!!s[statusKey]} text={s[statusKey] ? 'SAVED' : 'NOT SET'} />}>
            <label className="field"><select value={s.statusProvider} onChange={(e) => set('statusProvider')(e.target.value)} aria-label="Status provider">
              <option value="aerodatabox">AeroDataBox (RapidAPI)</option>
              <option value="aviationstack">AviationStack</option>
            </select></label>
            <Secret value={s[statusKey]} onChange={set(statusKey)} placeholder={s.statusProvider === 'aviationstack' ? 'AviationStack access key' : 'RapidAPI key for AeroDataBox'} />
            <div className="note">{s.statusProvider === 'aviationstack'
              ? <>AviationStack's free plan only allows plain http, which browsers block on an https site like GitHub Pages. It works with a paid plan. Its free plan is also 100 lookups a month. <A href="https://aviationstack.com/pricing">Plans</A></>
              : <>Subscribe to AeroDataBox on RapidAPI (there's a free tier), then paste your RapidAPI key. <A href="https://rapidapi.com/aedbx-aedbx/api/aerodatabox">AeroDataBox on RapidAPI</A></>}</div>
          </Section>

          <Section title="Live fares" sub="SerpApi's Google Flights results in Fare Scout."
            state={<State ok={!!s.serpapiKey && !!s.proxyUrl} warn={!!s.serpapiKey && !s.proxyUrl} text={s.serpapiKey ? (s.proxyUrl ? 'SAVED' : 'NEEDS PROXY') : 'NOT SET'} />}>
            <Secret value={s.serpapiKey} onChange={set('serpapiKey')} placeholder="SerpApi key" />
            <div className="field"><input value={s.proxyUrl} onChange={(e) => set('proxyUrl')(e.target.value.trim())} placeholder="Proxy URL, e.g. https://my-proxy.workers.dev/?url={url}" className="font-mono" autoComplete="off" spellCheck="false" /></div>
            <div className="note">SerpApi doesn't accept calls from web pages, so live fares need your own small proxy (the README has a 20-line Cloudflare Worker). Use {'{url}'} where the SerpApi address goes, or leave it out to append it. Without a proxy, Fare Scout shows estimates and links to Google Flights and Skyscanner.</div>
          </Section>

          <Section title="AI copilot" sub="Google Gemini reads your fare search, explains delays and drafts claim emails. Without a key, airside uses its own rules and templates."
            state={<State ok={!!s.geminiKey} text={s.geminiKey ? 'SAVED' : 'NOT SET'} />}>
            <Secret value={s.geminiKey} onChange={set('geminiKey')} placeholder="Gemini API key" />
            <div className="field"><span className="lbl shrink-0">Model</span><input value={s.geminiModel} onChange={(e) => set('geminiModel')(e.target.value.trim())} className="font-mono" spellCheck="false" /></div>
            <div className="text-xs text-tx3">Get a key at <A href="https://aistudio.google.com/apikey">Google AI Studio</A>. The default model name always points to Google's latest Flash model.</div>
          </Section>

          <Section title="Demo Mode" sub="Each tab falls back to realistic demo data whenever it has no key, so everything works out of the box. The Seat Planner never needs a key."
            state={<State ok text="AUTOMATIC" />}>
            <div className="flex gap-2">
              <button className="btn flex-1" onClick={() => { cacheClear(); setMsg('Cached flight lookups cleared.'); }}>Clear cache</button>
              <button className="btn flex-1" onClick={() => { onChange(clearKeys(s)); setMsg('All keys removed from this browser.'); }}><Trash2 size={15} />Remove all keys</button>
            </div>
            {msg && <div className="text-xs text-mint">{msg}</div>}
            <p className="text-xs text-tx3 leading-relaxed">Keys stay in this browser's local storage and go only to the service they belong to. Anyone with access to this browser profile could read them, so don't save keys on a shared computer.</p>
          </Section>
        </div>
      </aside>
    </div>
  );
}
