import React from 'react';

export const PlaneIcon = ({ className = '', style }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} style={style} aria-hidden="true"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" /></svg>
);

// Top-down aircraft silhouette pointing north; rotate by heading.
export const PLANE_PATH = 'M0,-9 L1.6,-3.5 L8,1 L8,2.6 L1.6,0.6 L1.2,5.8 L3.4,7.6 L3.4,8.8 L0,7.8 L-3.4,8.8 L-3.4,7.6 L-1.2,5.8 L-1.6,0.6 L-8,2.6 L-8,1 L-1.6,-3.5Z';
export const PLANE_PATH2D = typeof Path2D !== 'undefined' ? new Path2D(PLANE_PATH) : null;

export function Logo() {
  return (
    <div className="flex items-center gap-2.5 font-mono font-bold tracking-[.06em] text-[17px] select-none">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10.5" fill="none" stroke="#22D3EE" strokeOpacity=".35" />
        <circle cx="12" cy="12" r="6" fill="none" stroke="#22D3EE" strokeOpacity=".5" />
        <g className="origin-center" style={{ transformBox: 'fill-box', transformOrigin: '12px 12px', animation: 'spin 4s linear infinite' }}>
          <path d="M12 12L19.4 4.6A10.5 10.5 0 0 1 22.5 12Z" fill="#22D3EE" fillOpacity=".35" />
        </g>
        <circle cx="12" cy="12" r="1.6" fill="#22D3EE" />
        <circle cx="17" cy="8.4" r="1.3" fill="#F59E0B" />
      </svg>
      <span>air<span className="text-cyan">side</span></span>
    </div>
  );
}

export function Field({ label, children, className = '' }) {
  return (
    <label className={`flex flex-col gap-1.5 min-w-0 ${className}`}>
      {label && <span className="lbl">{label}</span>}
      {children}
    </label>
  );
}

export function Spinner({ size = 15 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" className="spin" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" fill="none" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" /></svg>;
}

export function CopyButton({ text, label = 'Copy', className = 'btn' }) {
  const [done, setDone] = React.useState(false);
  return (
    <button className={className} onClick={async () => {
      try { await navigator.clipboard.writeText(text); } catch {
        const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch { /* */ } t.remove();
      }
      setDone(true); setTimeout(() => setDone(false), 1600);
    }}>{done ? 'Copied' : label}</button>
  );
}
