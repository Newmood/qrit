// Everything is kept in this browser's localStorage. The landing page and the
// app share it because they are on the same site (newmood.github.io).
import { SITE_URL, decodeScan } from './core.js';

const ME_KEY = 'qrit.me';
const SCANS_KEY = 'qrit.scans';
const PREFS_KEY = 'qrit.prefs';
const MAX_SCANS = 500;

function readJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export function loadMe() {
  const me = readJSON(ME_KEY, {});
  return { name: me.name || '', handles: me.handles || {}, enabled: me.enabled || {} };
}
export const saveMe = (me) => writeJSON(ME_KEY, me);

export function loadPrefs() {
  return { vibrate: true, awake: true, ...readJSON(PREFS_KEY, {}) };
}
export const savePrefs = (prefs) => writeJSON(PREFS_KEY, prefs);

export function loadScans() {
  const list = readJSON(SCANS_KEY, []);
  return Array.isArray(list) ? list : [];
}
export const saveScans = (list) => writeJSON(SCANS_KEY, list.slice(0, MAX_SCANS));

/** Saves a scan, newest first. Scanning the same code again moves it to the top. */
export function addScan(text, bases = [SITE_URL]) {
  const result = decodeScan(text, bases);
  const scans = loadScans().filter((s) => s.text !== text);
  const scan = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text, at: Date.now(), result };
  scans.unshift(scan);
  saveScans(scans);
  return scan;
}

export function removeScan(id) {
  saveScans(loadScans().filter((s) => s.id !== id));
}
