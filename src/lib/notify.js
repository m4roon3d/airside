// Notifications on the web (Notification API, while airside is open) and in the Android app
// (Capacitor Local Notifications), plus the bridge to the Android background runner.
import { isNative } from './platform.js';

export const RUNNER = 'io.github.m4roon3d.airside.alerts';
const toastSubs = new Set();
export const onToast = (f) => { toastSubs.add(f); return () => toastSubs.delete(f); };

const ln = () => import('@capacitor/local-notifications').then((m) => m.LocalNotifications);
const br = () => import('@capacitor/background-runner').then((m) => m.BackgroundRunner);

export function notifSupport() {
  if (isNative()) return 'native';
  return typeof Notification !== 'undefined' ? 'web' : 'none';
}

/** 'granted' | 'denied' | 'prompt' | 'unsupported' */
export async function notifPermission() {
  try {
    if (isNative()) { const p = await (await ln()).checkPermissions(); return p.display === 'granted' ? 'granted' : p.display === 'denied' ? 'denied' : 'prompt'; }
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission === 'default' ? 'prompt' : Notification.permission;
  } catch { return 'unsupported'; }
}
export async function requestNotif() {
  try {
    if (isNative()) { const p = await (await ln()).requestPermissions(); return p.display === 'granted' ? 'granted' : 'denied'; }
    if (typeof Notification === 'undefined') return 'unsupported';
    const r = await Notification.requestPermission();
    return r === 'default' ? 'prompt' : r;
  } catch { return 'denied'; }
}

/** Show an alert now: a phone or browser notification if allowed, and always an in-app toast. */
export async function notify({ id, title, body, tag }) {
  toastSubs.forEach((f) => f({ title, body, at: Date.now() }));
  try {
    if (isNative()) {
      const L = await ln();
      await L.schedule({ notifications: [{ id, title, body, largeBody: body, smallIcon: 'ic_stat_airside' }] });
      return;
    }
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const opts = { body, tag: tag || String(id), icon: './icon-192.png', badge: './icon-192.png' };
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) await reg.showNotification(title, opts); else new Notification(title, opts);
  } catch { /* the toast still shows */ }
}

/** Android: a reminder at boarding time that fires even if airside is closed. */
export async function scheduleAt({ id, title, body, at }) {
  if (!isNative()) return false;
  try {
    const L = await ln();
    await L.cancel({ notifications: [{ id }] }).catch(() => {});
    if (at <= Date.now() + 30000) return false;
    await L.schedule({ notifications: [{ id, title, body, smallIcon: 'ic_stat_airside', schedule: { at: new Date(at), allowWhileIdle: true } }] });
    return true;
  } catch { return false; }
}
export async function cancelScheduled(id) {
  if (!isNative()) return;
  try { await (await ln()).cancel({ notifications: [{ id }] }); } catch { /* */ }
}

/* ---------------- Android background runner ---------------- */
export async function runnerSync(payload) {
  if (!isNative()) return false;
  try { await (await br()).dispatchEvent({ label: RUNNER, event: 'sync', details: { state: JSON.stringify(payload) } }); return true; } catch { return false; }
}
export async function runnerPull() {
  if (!isNative()) return null;
  try {
    const r = await (await br()).dispatchEvent({ label: RUNNER, event: 'pull', details: {} });
    const raw = r?.state ?? r;
    return typeof raw === 'string' ? JSON.parse(raw) : raw || null;
  } catch { return null; }
}
/** Sends a notification from the background runner itself, which proves the background path works. */
export async function runnerTest() {
  if (!isNative()) return false;
  try { await (await br()).dispatchEvent({ label: RUNNER, event: 'test', details: {} }); return true; } catch { return false; }
}
