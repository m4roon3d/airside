import React, { useEffect, useRef, useState } from 'react';
import { geoMercator, geoPath, geoGraticule10 } from 'd3-geo';
import { zoom as d3zoom, zoomIdentity } from 'd3-zoom';
import { select } from 'd3-selection';
import { merge, mesh } from 'topojson-client';
import { AIRPORTS } from '../lib/airports.js';
import { altColor } from '../lib/radar.js';
import { PLANE_PATH2D } from './ui.jsx';

// The basemap is drawn from Natural Earth outlines bundled with the app: no tile server, works offline.
let BASE = null;
async function loadBase() {
  if (BASE) return BASE;
  const countries = await import('world-atlas/countries-50m.json');
  const c = countries.default || countries;
  BASE = { land: merge(c, c.objects.countries.geometries), borders: mesh(c, c.objects.countries, (a, b) => a !== b), grat: geoGraticule10() };
  return BASE;
}
const BIG = new Set(['BLR', 'DEL', 'BOM', 'MAA', 'HYD', 'CCU', 'DXB', 'SIN', 'LHR', 'DOH', 'HKG', 'NRT', 'FRA', 'JFK', 'SYD', 'CDG', 'IST', 'BKK', 'KUL']);

export default function WorldMap2D({ aircraft = [], selectedId, onSelect, onView, overlays = [], markers = [], view = { lon: 80, lat: 21, k: 7.5 }, fit, interactive = true, showAirports = true, labels = 'auto', className = '' }) {
  const wrap = useRef(null), canvas = useRef(null);
  const st = useRef({ t: null, w: 0, h: 0, raf: 0, zoom: null, base: null });
  const props = useRef({});
  props.current = { aircraft, selectedId, overlays, markers, showAirports, labels };
  const [ready, setReady] = useState(!!BASE);

  const projection = () => {
    const { t, w } = st.current;
    return geoMercator().scale((w / (2 * Math.PI)) * t.k).translate([t.x, t.y]).clipExtent([[-20, -20], [st.current.w + 20, st.current.h + 20]]);
  };

  const draw = () => {
    st.current.raf = 0;
    const cv = canvas.current; if (!cv || !st.current.t) return;
    const { w, h } = st.current, dpr = Math.min(2, devicePixelRatio || 1);
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createRadialGradient(w / 2, h * 0.4, 10, w / 2, h * 0.4, Math.max(w, h) * 0.8);
    bg.addColorStop(0, '#0F1A2D'); bg.addColorStop(1, '#070A12');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const proj = projection(); const path = geoPath(proj, ctx);
    const base = BASE; const k = st.current.t.k;
    if (base) {
      ctx.beginPath(); path(base.grat); ctx.strokeStyle = '#16223A'; ctx.lineWidth = 0.6; ctx.stroke();
      ctx.beginPath(); path(base.land); ctx.fillStyle = '#131C2C'; ctx.fill(); ctx.strokeStyle = '#25344B'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.beginPath(); path(base.borders); ctx.setLineDash([2, 2]); ctx.strokeStyle = '#2B3B55'; ctx.lineWidth = 0.6; ctx.stroke(); ctx.setLineDash([]);
    }
    const P = props.current;
    // Airports
    if (P.showAirports) {
      ctx.font = '500 9px "JetBrains Mono Variable", ui-monospace, monospace';
      for (const a of AIRPORTS) {
        if (k < 5 && !BIG.has(a.iata)) continue;
        const p = proj([a.lon, a.lat]); if (!p || p[0] < -10 || p[1] < -10 || p[0] > w + 10 || p[1] > h + 10) continue;
        ctx.fillStyle = '#8193AB'; ctx.beginPath(); ctx.arc(p[0], p[1], BIG.has(a.iata) ? 2.3 : 1.6, 0, 7); ctx.fill();
        if (k >= 4) { ctx.fillStyle = '#5B6B82'; ctx.fillText(a.iata, p[0] + 5, p[1] + 11); }
      }
    }
    // Overlays (routes)
    for (const o of P.overlays) {
      const line = { type: 'LineString', coordinates: o.points.map((q) => [q.lon, q.lat]) };
      ctx.beginPath(); path(line); ctx.setLineDash(o.dash || []); ctx.strokeStyle = o.color || '#22D3EE'; ctx.globalAlpha = o.alpha ?? 1; ctx.lineWidth = o.width || 1.5; ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    // Aircraft
    const showLabels = P.labels === 'all' || (P.labels === 'auto' && k > 18);
    let sel = null;
    for (const a of P.aircraft) {
      const p = proj([a.lon, a.lat]); if (!p || p[0] < -12 || p[1] < -12 || p[0] > w + 12 || p[1] > h + 12) continue;
      if (a.id === P.selectedId) { sel = [a, p]; continue; }
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate((a.hdg * Math.PI) / 180); ctx.scale(0.92, 0.92);
      ctx.fillStyle = altColor(a.altFt); ctx.strokeStyle = '#05070D'; ctx.lineWidth = 1;
      if (PLANE_PATH2D) { ctx.stroke(PLANE_PATH2D); ctx.fill(PLANE_PATH2D); }
      ctx.restore();
      if (showLabels) { ctx.font = '500 9px "JetBrains Mono Variable", ui-monospace, monospace'; ctx.fillStyle = '#7C8BA1'; ctx.fillText(a.callsign, p[0] + 11, p[1] - 7); }
    }
    for (const m of P.markers) {
      const p = proj([m.lon, m.lat]); if (!p) continue;
      if (m.kind === 'plane') {
        ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate((m.hdg * Math.PI) / 180); ctx.scale(1.5, 1.5); ctx.fillStyle = m.color || '#22D3EE'; if (PLANE_PATH2D) ctx.fill(PLANE_PATH2D); ctx.restore();
        continue;
      }
      if (m.kind === 'sun') {
        ctx.fillStyle = 'rgba(245,158,11,.18)'; ctx.beginPath(); ctx.arc(p[0], p[1], 15, 0, 7); ctx.fill();
        ctx.fillStyle = '#F59E0B'; ctx.beginPath(); ctx.arc(p[0], p[1], 8, 0, 7); ctx.fill();
      } else {
        ctx.fillStyle = '#0B0F19'; ctx.strokeStyle = m.color || '#22D3EE'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, 7); ctx.fill(); ctx.stroke();
      }
      if (m.label) { ctx.font = '700 12px "JetBrains Mono Variable", ui-monospace, monospace'; ctx.fillStyle = m.labelColor || '#E2E8F0'; ctx.fillText(m.label, p[0] + (m.dx ?? 9), p[1] + (m.dy ?? 4)); }
    }
    if (sel) {
      const [a, p] = sel;
      ctx.strokeStyle = 'rgba(34,211,238,.8)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(p[0], p[1], 16, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(34,211,238,.3)'; ctx.beginPath(); ctx.arc(p[0], p[1], 26, 0, 7); ctx.stroke();
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate((a.hdg * Math.PI) / 180); ctx.scale(1.25, 1.25); ctx.fillStyle = '#22D3EE'; ctx.strokeStyle = '#05070D'; ctx.lineWidth = 1;
      if (PLANE_PATH2D) { ctx.stroke(PLANE_PATH2D); ctx.fill(PLANE_PATH2D); } ctx.restore();
      ctx.font = '600 11px "JetBrains Mono Variable", ui-monospace, monospace'; ctx.fillStyle = '#22D3EE'; ctx.fillText(a.callsign, p[0] + 14, p[1] - 10);
    }
  };
  const redraw = () => { if (!st.current.raf) st.current.raf = requestAnimationFrame(draw); };

  const bbox = () => {
    const proj = projection(); const { w, h } = st.current;
    const tl = proj.invert([0, 0]), br = proj.invert([w, h]);
    let lomin = tl[0], lomax = br[0];
    if (br[0] - tl[0] >= 359 || st.current.t.k < 1.05) { lomin = -180; lomax = 180; }
    return { lamin: Math.max(-85, br[1]), lamax: Math.min(85, tl[1]), lomin: ((lomin + 540) % 360) - 180, lomax: ((lomax + 540) % 360) - 180, k: st.current.t.k };
  };

  useEffect(() => {
    let alive = true;
    loadBase().then(() => { if (alive) { setReady(true); redraw(); } });
    const el = canvas.current, box = wrap.current;
    const resize = () => {
      const r = box.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return; const dpr = Math.min(2, devicePixelRatio || 1);
      const first = !st.current.t;
      const oldW = st.current.w, oldH = st.current.h;
      st.current.w = r.width; st.current.h = r.height;
      el.width = Math.round(r.width * dpr); el.height = Math.round(r.height * dpr);
      el.style.width = r.width + 'px'; el.style.height = r.height + 'px';
      if (first) {
        const proj0 = geoMercator().scale(r.width / (2 * Math.PI)).translate([0, 0]);
        const c = proj0([view.lon, view.lat]); const kk = view.k * Math.sqrt(Math.max(1, 1000 / r.width));
        const t = zoomIdentity.translate(r.width / 2 - c[0] * kk, r.height / 2 - c[1] * kk).scale(kk);
        st.current.t = t;
        if (st.current.zoom) select(el).call(st.current.zoom.transform, t);
      } else if (oldW && (oldW !== r.width || oldH !== r.height)) {
        // keep the same centre; rescale world width with the canvas
        const t = st.current.t; const f = r.width / oldW;
        const nt = zoomIdentity.translate(r.width / 2 - (oldW / 2 - t.x) * f, r.height / 2 - (oldH / 2 - t.y) * f).scale(t.k);
        st.current.t = nt; if (st.current.zoom) select(el).call(st.current.zoom.transform, nt);
      }
      redraw(); onView?.(bbox());
    };
    let endTimer = 0;
    if (interactive) {
      const z = d3zoom().scaleExtent([1, 120]).on('zoom', (e) => { st.current.t = e.transform; redraw(); })
        .on('end', () => { clearTimeout(endTimer); endTimer = setTimeout(() => onView?.(bbox()), 250); });
      st.current.zoom = z; select(el).call(z).on('dblclick.zoom', null);
    }
    const ro = new ResizeObserver(resize); ro.observe(box);
    resize();
    return () => { alive = false; ro.disconnect(); cancelAnimationFrame(st.current.raf); if (st.current.zoom) select(el).on('.zoom', null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fit to a route when asked.
  const fitKey = fit ? fit.map((p) => `${p.lon.toFixed(2)},${p.lat.toFixed(2)}`).join(';') : '';
  useEffect(() => {
    if (!fit || !st.current.w) return;
    const { w, h } = st.current;
    const proj0 = geoMercator().scale(w / (2 * Math.PI)).translate([0, 0]);
    const pts = fit.map((p) => proj0([p.lon, p.lat]));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const dx = Math.max(...xs) - Math.min(...xs), dy = Math.max(...ys) - Math.min(...ys);
    const pad = 0.22; const k = Math.min(60, Math.max(1.2, Math.min((w * (1 - pad * 2)) / (dx || 1), (h * (1 - pad * 2)) / (dy || 1))));
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const t = zoomIdentity.translate(w / 2 - cx * k, h / 2 - cy * k).scale(k);
    st.current.t = t; if (st.current.zoom) select(canvas.current).call(st.current.zoom.transform, t);
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, ready]);

  useEffect(redraw); // any prop change

  const onClick = (e) => {
    if (!onSelect) return;
    const r = canvas.current.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
    const proj = projection(); let best = null, bd = 20 * 20;
    for (const a of props.current.aircraft) { const p = proj([a.lon, a.lat]); if (!p) continue; const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; best = a; } }
    onSelect(best ? best.id : null);
  };

  return (
    <div ref={wrap} className={`absolute inset-0 overflow-hidden ${className}`}>
      <canvas ref={canvas} onClick={onClick} className={interactive ? 'cursor-grab active:cursor-grabbing touch-none' : ''} role="img" aria-label="Map" />
      {!ready && <div className="absolute inset-0 grid place-items-center font-mono text-xs text-tx3">Drawing map…</div>}
    </div>
  );
}
