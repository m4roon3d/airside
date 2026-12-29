import React, { useEffect, useRef, useState } from 'react';
import { feature } from 'topojson-client';
import { altColor } from '../lib/radar.js';
import { BY_IATA } from '../lib/airports.js';
import { PLANE_PATH } from './ui.jsx';

const MAX_PLANES = 450;

export default function Globe3D({ aircraft = [], selectedId, onSelect, onView, active = true, view = { lat: 20, lng: 79, altitude: 1.9 } }) {
  const el = useRef(null), g = useRef(null), sel = useRef(selectedId), pick = useRef(onSelect), pool = useRef(new Map());
  pick.current = onSelect;
  const [err, setErr] = useState(null);
  sel.current = selectedId;

  useEffect(() => {
    let alive = true, ro, endT;
    (async () => {
      try {
        const [{ default: Globe }, topo] = await Promise.all([import('globe.gl'), import('world-atlas/countries-110m.json')]);
        if (!alive) return;
        const t = topo.default || topo;
        const countries = feature(t, t.objects.countries).features;
        const globe = new Globe(el.current, { animateIn: false, rendererConfig: { antialias: true, alpha: true, powerPreference: 'low-power' } })
          .backgroundColor('rgba(0,0,0,0)')
          .showAtmosphere(true).atmosphereColor('#22D3EE').atmosphereAltitude(0.16)
          .showGraticules(true)
          .polygonsData(countries).polygonCapColor(() => '#17243B').polygonSideColor(() => 'rgba(0,0,0,0)').polygonStrokeColor(() => '#2C4569').polygonAltitude(0.005)
          .arcColor((d) => d.color).arcStroke((d) => d.w || 0.35).arcAltitudeAutoScale(0.32).arcDashLength(1).arcDashGap(0).arcsTransitionDuration(0)
          .pointsData([]).pointColor(() => '#F59E0B').pointAltitude(0.006).pointRadius(0.16).pointsTransitionDuration(0)
          .htmlElementsData([]).htmlLat('lat').htmlLng('lon').htmlAltitude(0.012).htmlTransitionDuration(0)
          .htmlElement((d) => {
            const div = document.createElement('div');
            div.className = 'plane-el';
            div.innerHTML = `<svg viewBox="-10 -10 20 20"><path d="${PLANE_PATH}"/></svg>`;
            div.onclick = (e) => { e.stopPropagation(); pick.current?.(d.id); };
            styleNode(div, d);
            div.title = d.callsign;
            return div;
          })
          .onGlobeClick(() => pick.current?.(null));
        const m = globe.globeMaterial();
        m.color.set('#0A1526'); if (m.emissive) m.emissive.set('#050B16'); m.shininess = 8;
        globe.controls().autoRotate = false; globe.controls().enableDamping = true;
        { const r = el.current.getBoundingClientRect(); globe.width(r.width).height(r.height); }
        // The camera's field of view is vertical, so a tall phone screen needs the camera further out.
        globe.pointOfView({ ...view, altitude: view.altitude * Math.max(1, (el.current.clientHeight / Math.max(1, el.current.clientWidth)) * 1.15) }, 0);
        globe.onZoom(() => { clearTimeout(endT); endT = setTimeout(() => onView?.(bboxOf(globe.pointOfView())), 400); });
        g.current = globe;
        ro = new ResizeObserver(() => { const r = el.current.getBoundingClientRect(); globe.width(r.width).height(r.height); });
        ro.observe(el.current);
        onView?.(bboxOf(globe.pointOfView()));
        update();
      } catch (e) { setErr(e.message || 'WebGL is not available'); }
    })();
    return () => { alive = false; ro?.disconnect(); clearTimeout(endT); try { g.current?._destructor(); } catch { /* */ } g.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = () => {
    const globe = g.current; if (!globe) return;
    const src = aircraft.length > MAX_PLANES ? aircraft.slice(0, MAX_PLANES) : aircraft;
    // Re-use one datum per aircraft so globe.gl moves the existing element instead of rebuilding it.
    const next = new Map();
    const list = src.map((a) => { const d = pool.current.get(a.id) || {}; Object.assign(d, a); next.set(a.id, d); return d; });
    pool.current = next;
    globe.htmlElementsData(list);
    // style planes in place (cheaper than recreating elements)
    requestAnimationFrame(() => {
      for (const d of list) {
        const node = d.__threeObj?.element || null;
        if (node) styleNode(node, d);
      }
    });
    const arcs = [];
    for (const a of list) {
      if (a.from && a.to && BY_IATA[a.from] && BY_IATA[a.to] && (a.id === sel.current || arcs.length < 60)) {
        const A = BY_IATA[a.from], B = BY_IATA[a.to];
        arcs.push({ startLat: A.lat, startLng: A.lon, endLat: B.lat, endLng: B.lon, color: a.id === sel.current ? ['#22D3EE', '#22D3EE'] : ['rgba(34,211,238,.35)', 'rgba(245,158,11,.35)'], w: a.id === sel.current ? 0.8 : 0.3 });
      }
    }
    globe.arcsData(arcs);
    const aps = new Set(); list.forEach((a) => { a.from && aps.add(a.from); a.to && aps.add(a.to); });
    globe.pointsData([...aps].map((c) => BY_IATA[c]).filter(Boolean).map((a) => ({ lat: a.lat, lng: a.lon })));
  };
  useEffect(update, [aircraft, selectedId]);

  useEffect(() => {
    const globe = g.current; if (!globe) return;
    if (active) globe.resumeAnimation?.(); else globe.pauseAnimation?.();
  }, [active]);

  // Elements are created once per datum; recolour and rotate them each update.
  function styleNode(node, d) {
    const svg = node.firstChild; if (!svg) return;
    const isSel = d.id === sel.current;
    svg.style.transform = `rotate(${d.hdg}deg) scale(${isSel ? 1.4 : 1})`;
    svg.style.fill = isSel ? '#22D3EE' : altColor(d.altFt);
    node.style.zIndex = isSel ? 10 : 1;
  }

  return (
    <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 50%, #0D1830 0, #070A12 65%)' }}>
      <div ref={el} className="absolute inset-0" />
      {err && <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-tx2">The 3D globe needs WebGL, which isn't available here ({err}). Switch to the 2D map.</div>}
    </div>
  );
}

function bboxOf(pov) {
  const span = Math.min(80, Math.max(6, pov.altitude * 32));
  const lat = pov.lat, lng = pov.lng;
  const lonSpan = Math.min(180, span / Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const norm = (x) => ((x + 540) % 360) - 180;
  return { lamin: Math.max(-85, lat - span), lamax: Math.min(85, lat + span), lomin: lonSpan >= 180 ? -180 : norm(lng - lonSpan), lomax: lonSpan >= 180 ? 180 : norm(lng + lonSpan) };
}
