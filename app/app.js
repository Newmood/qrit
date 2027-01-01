import {
  PLATFORMS, PLATFORM_BY_KEY, SITE_URL,
  buildPayload, normalizeHandle, cleanName, profileLink, displayHandle,
} from './core.js';
import { createScanner } from './scanner.js';
import { GLYPHS } from './glyphs.js';
import { loadMe, saveMe, loadPrefs, savePrefs, loadScans, saveScans, addScan, removeScan } from './store.js';
import { passImage } from './passimage.js';
import { badgeCanvas, badgePdf } from './badge.js';

const REPEAT_MS = 3000; // ignore the same code again for this long
const TOAST_MS = 3000; // how long the scan toast stays up
const BASES = [SITE_URL, new URL('../', location.href).href];
const LANDING_URL = new URL('../', location.href).href;

const $ = (sel) => document.querySelector(sel);

// ---------- small DOM helpers ----------

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'text') node.textContent = v;
    else if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v; // only used with our own static SVG
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) if (c != null) node.append(c);
  return node;
}

const glyph = (key) => `<svg viewBox="0 0 24 24" class="glyph" aria-hidden="true"><path d="${GLYPHS[key]}"/></svg>`;
const ICON = {
  link: '<svg viewBox="0 0 24 24" class="ui" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  text: '<svg viewBox="0 0 24 24" class="ui" aria-hidden="true"><path d="M5 6h14M5 12h14M5 18h9"/></svg>',
  close: '<svg viewBox="0 0 24 24" class="ui" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" class="ui" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>',
};

function initials(text) {
  const words = String(text).replace(/^@/, '').split(/[\s._-]+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2)).toUpperCase();
}

function renderQR(target, text) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  target.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><path fill="#111" d="${d}"/></svg>`;
}

// ---------- navigation ----------
// Views: home, history, settings. The drawer and the edit sheet sit on top.
// Each layer gets a history entry so the Android back button closes it.

const views = { home: $('#home'), history: $('#history'), settings: $('#settings'), print: $('#print') };
let view = 'home';
let drawerOpen = false;
let sheetKey = null;

function applyState(state) {
  const next = state?.view || 'home';
  if (next !== view) {
    view = next;
    for (const [k, node] of Object.entries(views)) node.hidden = k !== view;
    if (view === 'history') renderHistory();
    if (view === 'settings') renderSettings();
    if (view === 'print') renderPrint();
    views[view].scrollTop = 0;
  }
  setDrawer(!!state?.drawer);
  if (!state?.sheet) closeSheetUI();
  syncCamera();
}

function go(next) {
  if (next === 'home') { if (history.state?.view || history.state?.drawer) history.back(); return; }
  if (history.state?.drawer) history.replaceState({ view: next }, '');
  else history.pushState({ view: next }, '');
  applyState(history.state);
}

window.addEventListener('popstate', (e) => applyState(e.state));

document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-go]');
  if (target) go(target.dataset.go);
  if (e.target.closest('[data-back]')) history.back();
});

// ---------- drawer ----------

const drawer = $('#drawer');
function setDrawer(open) {
  drawerOpen = open;
  drawer.classList.toggle('open', open);
  drawer.inert = !open;
  $('#scrim').hidden = !open;
  $('#menu-btn').setAttribute('aria-expanded', String(open));
  if (open) renderDrawer();
}
$('#menu-btn').addEventListener('click', () => { history.pushState({ view: 'home', drawer: true }, ''); applyState(history.state); });
$('#scrim').addEventListener('click', () => history.back());

function renderDrawer() {
  const me = loadMe();
  const shared = PLATFORMS.filter((p) => me.handles[p.key] && me.enabled[p.key] !== false).length;
  $('#dr-av').textContent = me.name ? initials(me.name) : 'Q';
  $('#dr-name').textContent = me.name || 'Your pass';
  $('#dr-sub').textContent = shared ? `${shared} profile${shared > 1 ? 's' : ''} in your code` : 'No profiles added yet';
  const count = loadScans().length;
  $('#nav-count').hidden = !count;
  $('#nav-count').textContent = String(count);
}

$('#nav-share').addEventListener('click', async () => {
  const data = { title: 'qrit', text: 'Share all your socials with one QR code.', url: LANDING_URL };
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(LANDING_URL); showToast({ title: 'Link copied', sub: LANDING_URL }); history.back(); }
  } catch { /* closed the share sheet */ }
});

// ---------- your pass ----------

function renderPass() {
  const me = loadMe();
  const payload = buildPayload(me);
  const withHandles = PLATFORMS.filter((p) => me.handles[p.key]);

  $('#my-name').textContent = me.name || 'Your name';
  $('#my-qr').hidden = !payload;
  $('#expand-btn').hidden = !payload;
  $('#share-btn').hidden = !payload;
  prepareShareImage(me, payload);
  $('#my-empty').hidden = !!payload;
  $('#my-empty-text').textContent = withHandles.length
    ? 'Everything is switched off. Tap an icon below to share it.'
    : 'Add your usernames to get your pass.';
  $('#my-empty').querySelector('button').hidden = withHandles.length > 0;
  if (payload) renderQR($('#my-qr'), payload);

  $('#togs').replaceChildren(...withHandles.map((p) => {
    const on = me.enabled[p.key] !== false;
    return el('button', {
      type: 'button', class: 'tog', 'aria-pressed': String(on), html: glyph(p.key),
      'aria-label': `${p.name}: ${on ? 'shared' : 'not shared'}`, title: p.name,
      onclick: () => {
        const latest = loadMe();
        latest.enabled[p.key] = latest.enabled[p.key] === false;
        saveMe(latest);
        renderPass();
      },
    });
  }));
}

$('#expand-btn').addEventListener('click', () => {
  const me = loadMe();
  const payload = buildPayload(me);
  if (!payload) return;
  renderQR($('#big-qr'), payload);
  $('#big-name').textContent = me.name || 'qrit';
  $('#bigqr').hidden = false;
});
$('#bigqr').addEventListener('click', () => { $('#bigqr').hidden = true; });

// ---------- share your pass ----------
// The image is made ahead of time: phones only allow the share sheet to open
// straight after a tap, and drawing the image first could take too long.

let shareImage = null; // { payload, file }
let shareTimer = 0;
function prepareShareImage(me, payload) {
  clearTimeout(shareTimer);
  if (!payload) { shareImage = null; return; }
  if (shareImage?.payload === payload && shareImage.name === me.name) return;
  shareTimer = setTimeout(async () => {
    try {
      const blob = await passImage(me, payload, { kind: 'card' });
      shareImage = { payload, name: me.name, file: new File([blob], 'qrit-pass.png', { type: 'image/png' }) };
    } catch { shareImage = null; }
  }, 300);
}

$('#share-btn').addEventListener('click', async () => {
  const payload = buildPayload(loadMe());
  if (!payload) return;
  const withImage = shareImage?.payload === payload ? { files: [shareImage.file], url: payload } : null;
  try {
    if (withImage && navigator.canShare?.(withImage)) await navigator.share(withImage);
    else if (navigator.share) await navigator.share({ url: payload });
    else { await navigator.clipboard.writeText(payload); showToast({ title: 'Link to your code copied' }); }
  } catch (err) {
    if (err?.name === 'AbortError') return; // closed the share sheet
    try { await navigator.clipboard.writeText(payload); showToast({ title: 'Link to your code copied' }); } catch { /* nothing else to try */ }
  }
});

// ---------- lock-screen wallpaper ----------

let wallImage = null; // { payload, name, file }
async function makeWallpaper(me, payload) {
  if (wallImage?.payload === payload && wallImage.name === me.name) return wallImage.file;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.min(Math.round(screen.width * dpr), 1440);
  const h = Math.round(w * (screen.height / screen.width));
  const blob = await passImage(me, payload, { kind: 'wallpaper', width: w, height: h });
  wallImage = { payload, name: me.name, file: new File([blob], 'qrit-wallpaper.png', { type: 'image/png' }) };
  return wallImage.file;
}

function renderWallpaperRow() {
  const payload = buildPayload(loadMe());
  $('#wall-btn').disabled = !payload;
  $('#wall-note').textContent = payload ? 'Then set it as your lock screen' : 'Add a username first';
  if (payload) makeWallpaper(loadMe(), payload).catch(() => {}); // ready before the tap
}

// iPhone saves files through the share sheet (Save Image, Save to Files, Print);
// elsewhere the file is downloaded. Returns 'shared' or 'downloaded'.
async function saveFile(file) {
  if (ios && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] });
    return 'shared';
  }
  const url = URL.createObjectURL(file);
  const a = el('a', { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}

$('#wall-btn').addEventListener('click', async () => {
  const me = loadMe();
  const payload = buildPayload(me);
  if (!payload) return;
  const note = $('#wall-note');
  try {
    const file = await makeWallpaper(me, payload);
    note.textContent = (await saveFile(file)) === 'shared'
      ? 'Tap Save Image, then set it as your lock screen in Photos'
      : 'Saved. Set it as your lock screen in your phone settings';
  } catch (err) {
    if (err?.name !== 'AbortError') note.textContent = 'Could not save the image. Try again';
  }
});

// ---------- scanning ----------

let lastText = '';
let lastAt = 0;
let toastTimer = 0;
const scannerEl = $('.scanner');

// The toast hides itself after TOAST_MS. `sub` is only used for help messages.
function showToast({ title, sub, keys = [], iconHtml, onTap }) {
  const t = $('#toast');
  const icons = iconHtml || keys.map(glyph).join('');
  t.replaceChildren(
    el('span', { class: 'tt' }, [el('b', { text: title }), sub ? el('small', { text: sub }) : null]),
    icons ? el('span', { class: 'tic', html: icons }) : null,
  );
  t.onclick = onTap || null;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, TOAST_MS);
}

function scanTitle(r) {
  if (r.type === 'profile') return r.name || displayHandle(r.profiles[0].key, r.profiles[0].handle);
  return r.type === 'url' ? 'Link' : 'Text';
}

function onScan(text) {
  if (view !== 'home' || drawerOpen || !$('#bigqr').hidden) return;
  // A code held in view keeps being detected; only count it again once it has
  // been out of view for REPEAT_MS.
  const now = Date.now();
  const repeat = text === lastText && now - lastAt < REPEAT_MS;
  lastText = text;
  lastAt = now;
  if (repeat) return;

  if (text === buildPayload(loadMe())) { showToast({ title: "That's your own code" }); return; }

  const scan = addScan(text, BASES);
  freshId = scan.id;
  if (loadPrefs().vibrate) { try { navigator.vibrate?.(60); } catch { /* not allowed yet */ } }
  scannerEl.classList.add('hit');
  setTimeout(() => scannerEl.classList.remove('hit'), 500);

  const r = scan.result;
  const openHistory = () => go('history');
  // One line only: who it was and which platforms. Tap it to open History.
  if (r.type === 'profile') {
    showToast({ title: scanTitle(r), keys: r.profiles.map((p) => p.key), onTap: openHistory });
  } else {
    showToast({ title: r.type === 'url' ? new URL(r.url).hostname : r.text, iconHtml: r.type === 'url' ? ICON.link : ICON.text, onTap: openHistory });
  }
}

const scanMsg = $('#scan-msg');
const retry = $('#scan-retry');
const torchBtn = $('#torch-btn');
const scanner = createScanner($('#video'), {
  onScan,
  onState(state, detail) {
    retry.hidden = !(state === 'denied' || state === 'error');
    scannerEl.classList.toggle('idle', state !== 'running');
    if (state === 'starting') scanMsg.textContent = 'Starting camera…';
    else if (state === 'running') scanMsg.textContent = 'Point at any QR code. Scans save automatically.';
    else if (state === 'denied') scanMsg.textContent = 'Camera access is blocked. Allow it in your browser settings.';
    else if (state === 'error') scanMsg.textContent = `Camera unavailable: ${detail}`;
    else scanMsg.textContent = 'Camera paused';
    const torch = state === 'running' && scanner.hasTorch();
    torchBtn.hidden = !torch;
    $('#torch-spacer').hidden = torch;
    if (state !== 'running') torchBtn.setAttribute('aria-pressed', 'false');
  },
});
retry.addEventListener('click', () => scanner.start());
torchBtn.addEventListener('click', async () => {
  const on = torchBtn.getAttribute('aria-pressed') !== 'true';
  if (await scanner.setTorch(on)) torchBtn.setAttribute('aria-pressed', String(on));
});

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && !document.hidden && loadPrefs().awake) {
      wakeLock = await navigator.wakeLock?.request('screen');
      wakeLock?.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { wakeLock = null; }
}

// The camera only runs while the home screen is visible.
function syncCamera() {
  const want = view === 'home' && !document.hidden;
  if (want) { scanner.start(); keepAwake(true); } else { scanner.stop(); keepAwake(false); }
}
document.addEventListener('visibilitychange', syncCamera);
window.addEventListener('pagehide', () => scanner.stop());

// ---------- print badge ----------
// The last choice of design, size and colour is remembered.

const badgeOpts = () => ({ style: 'pass', size: 'id', dark: false, ...loadPrefs().badge });
function setBadgeOpt(key, value) {
  const prefs = loadPrefs();
  prefs.badge = { ...badgeOpts(), [key]: value };
  savePrefs(prefs);
  renderPrint();
}
let previewToken = 0;

async function renderPrint() {
  const me = loadMe();
  const payload = buildPayload(me);
  const opts = badgeOpts();
  for (const b of document.querySelectorAll('.choice[data-style]')) b.setAttribute('aria-checked', String(b.dataset.style === opts.style));
  for (const b of document.querySelectorAll('.choice[data-size]')) b.setAttribute('aria-checked', String(b.dataset.size === opts.size));
  setSwitch($('#badge-dark'), opts.dark);
  $('#theme-note').textContent = opts.dark ? 'Uses more ink. Best at a print shop or on a laser printer' : 'Light is best for home printers';
  $('#print-btn').disabled = !payload;
  $('#print-empty').hidden = !!payload;
  $('#print-name-note').hidden = !payload || !!me.name;
  $('.badge-preview').hidden = !payload;
  if (!payload) return;
  const token = ++previewToken;
  const canvas = await badgeCanvas(me, payload, opts, 220);
  if (token === previewToken) $('#badge-img').src = canvas.toDataURL('image/png');
}

for (const b of document.querySelectorAll('.choice[data-style]')) b.addEventListener('click', () => setBadgeOpt('style', b.dataset.style));
for (const b of document.querySelectorAll('.choice[data-size]')) b.addEventListener('click', () => setBadgeOpt('size', b.dataset.size));
$('#badge-dark').addEventListener('click', () => setBadgeOpt('dark', !badgeOpts().dark));

$('#print-btn').addEventListener('click', async () => {
  const me = loadMe();
  const payload = buildPayload(me);
  if (!payload) return;
  const btn = $('#print-btn');
  btn.disabled = true;
  btn.textContent = 'Making PDF…';
  try {
    const opts = badgeOpts();
    const blob = await badgePdf(me, payload, opts);
    const name = ['qrit-badge', opts.style, opts.size === 'id' ? 'id-card' : 'a6', opts.dark ? 'dark' : 'light'].join('-');
    const file = new File([blob], `${name}.pdf`, { type: 'application/pdf' });
    await saveFile(file);
  } catch (err) {
    if (err?.name !== 'AbortError') $('#print-note').textContent = 'Could not make the PDF. Try again.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Download PDF';
  }
});

// ---------- history ----------

let freshId = null;
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
const clockFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function dayLabel(at) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  if (at >= start.getTime()) return 'Today';
  if (at >= start.getTime() - 864e5) return 'Yesterday';
  return dayFmt.format(at);
}
function when(at) {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 6 * 3600 && dayLabel(at) === 'Today') return `${Math.round(s / 3600)} h ago`;
  return clockFmt.format(at);
}

function searchText(scan) {
  const r = scan.result;
  if (r.type === 'profile') return [r.name, ...r.profiles.map((p) => `${p.handle} ${PLATFORM_BY_KEY[p.key].name}`)].join(' ');
  return r.url || r.text || '';
}

function historyItem(scan) {
  const r = scan.result;
  const title = scanTitle(r);
  let avatar;
  let sub;
  let acts;
  if (r.type === 'profile') {
    avatar = el('span', { class: 'av', text: initials(title) });
    const single = !r.name && r.profiles.length === 1;
    sub = el('div', { class: 'sub', text: single ? `${PLATFORM_BY_KEY[r.profiles[0].key].name} profile` : r.profiles.map((p) => displayHandle(p.key, p.handle)).join(' · ') });
    acts = r.profiles.map((p) => el('a', {
      class: 'act', href: profileLink(p.key, p.handle), target: '_blank', rel: 'noopener noreferrer',
      html: `${glyph(p.key)}<span>${PLATFORM_BY_KEY[p.key].name}</span>`,
      'aria-label': `Open ${PLATFORM_BY_KEY[p.key].name} ${displayHandle(p.key, p.handle)}`,
    }));
  } else if (r.type === 'url') {
    avatar = el('span', { class: 'av', html: ICON.link });
    sub = el('div', { class: 'sub mono', text: r.url });
    // Unknown links are never opened automatically; the full address is shown first.
    acts = [el('a', { class: 'act sig', href: r.url, target: '_blank', rel: 'noopener noreferrer', text: 'Open link' })];
  } else {
    avatar = el('span', { class: 'av', html: ICON.text });
    sub = el('div', { class: 'sub', text: r.text });
    const copy = el('button', { type: 'button', class: 'act', text: 'Copy' });
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(r.text); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy failed'; }
    });
    acts = [copy];
  }
  const del = el('button', {
    type: 'button', class: 'iconbtn del', html: ICON.close, 'aria-label': `Remove ${title}`,
    onclick: () => { removeScan(scan.id); renderHistory(); },
  });
  return el('article', { class: `item${scan.id === freshId ? ' fresh' : ''}` }, [
    el('div', { class: 'top' }, [
      avatar,
      el('div', { class: 'body' }, [
        el('div', { class: 'row' }, [el('b', { text: title }), el('time', { datetime: new Date(scan.at).toISOString(), text: when(scan.at) })]),
        sub,
      ]),
      del,
    ]),
    el('div', { class: 'acts' }, acts),
  ]);
}

function renderHistory() {
  const all = loadScans();
  const q = $('#hist-search').value.trim().toLowerCase();
  const scans = q ? all.filter((s) => searchText(s).toLowerCase().includes(q)) : all;
  const nodes = [];
  let lastGroup = '';
  for (const s of scans) {
    const g = dayLabel(s.at);
    if (g !== lastGroup) { nodes.push(el('div', { class: 'group', text: g })); lastGroup = g; }
    nodes.push(historyItem(s));
  }
  $('#hist-list').replaceChildren(...nodes);
  $('#hist-count').textContent = all.length ? `${all.length} saved` : '';
  $('#hist-empty').hidden = scans.length > 0;
  $('#hist-empty').textContent = all.length ? 'Nothing matches that search.' : 'Codes you scan are saved here, even offline.';
  $('#clear-all').hidden = all.length === 0;
}

$('#hist-search').addEventListener('input', renderHistory);
$('#clear-all').addEventListener('click', () => {
  if (confirm('Remove all saved scans?')) { saveScans([]); renderHistory(); }
});

// ---------- settings ----------

function setSwitch(node, on) { node.setAttribute('aria-checked', String(on)); }

function renderSettings() {
  const me = loadMe();
  const prefs = loadPrefs();
  const nameInput = $('#name-input');
  if (document.activeElement !== nameInput) nameInput.value = me.name;
  setSwitch($('#pref-vibrate'), prefs.vibrate);
  setSwitch($('#pref-awake'), prefs.awake);
  renderWallpaperRow();

  $('#plat-rows').replaceChildren(...PLATFORMS.map((p) => {
    const handle = me.handles[p.key];
    const on = !!handle && me.enabled[p.key] !== false;
    const controls = [];
    if (handle) {
      controls.push(el('button', {
        type: 'button', class: 'edit-btn', html: `${ICON.pencil}<span>Edit</span>`,
        'aria-label': `Edit ${p.name} username`, onclick: () => openSheet(p.key),
      }));
      const sw = el('button', {
        type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(on),
        'aria-label': `Share ${p.name} in your code`, html: '<i></i>',
        onclick: () => {
          const latest = loadMe();
          latest.enabled[p.key] = latest.enabled[p.key] === false;
          saveMe(latest);
          renderSettings();
          renderPass();
        },
      });
      controls.push(sw);
    } else {
      controls.push(el('button', {
        type: 'button', class: 'add-btn', text: 'Add', 'aria-label': `Add ${p.name} username`,
        onclick: () => openSheet(p.key),
      }));
    }
    return el('div', { class: `srow${handle ? '' : ' empty'}` }, [
      el('span', { class: `pic${on ? ' on' : ''}`, html: glyph(p.key) }),
      el('div', { class: 'sbody' }, [el('b', { text: p.name }), el('span', { text: handle ? displayHandle(p.key, handle) : 'Add username' })]),
      ...controls,
    ]);
  }));
}

$('#name-input').addEventListener('input', (e) => {
  const me = loadMe();
  me.name = cleanName(e.target.value);
  saveMe(me);
  renderPass();
});

for (const [id, key] of [['#pref-vibrate', 'vibrate'], ['#pref-awake', 'awake']]) {
  $(id).addEventListener('click', () => {
    const prefs = loadPrefs();
    prefs[key] = !prefs[key];
    savePrefs(prefs);
    setSwitch($(id), prefs[key]);
  });
}

// ---------- add / edit sheet ----------

const sheet = $('#sheet');
const sheetInput = $('#sheet-input');

function openSheet(key) {
  const p = PLATFORM_BY_KEY[key];
  const handle = loadMe().handles[key] || '';
  sheetKey = key;
  $('#sheet-pic').innerHTML = glyph(key);
  $('#sheet-title').textContent = p.name;
  sheetInput.value = handle ? (p.at ? `@${handle}` : handle) : '';
  sheetInput.placeholder = p.tel ? '+44 7700 900123' : (p.at ? '@username' : 'username');
  sheetInput.inputMode = p.tel ? 'tel' : 'text';
  $('#sheet-help').textContent = p.tel
    ? 'Your full number with country code. Anyone who scans your code will see it.'
    : `Type your ${p.name} username or paste your profile link.`;
  $('#sheet-err').hidden = true;
  $('#sheet-remove').hidden = !handle;
  sheet.hidden = false;
  $('#sheet-scrim').hidden = false;
  history.pushState({ ...history.state, sheet: true }, '');
  sheetInput.focus();
}

function closeSheetUI() {
  sheet.hidden = true;
  $('#sheet-scrim').hidden = true;
  sheetKey = null;
}
const closeSheet = () => { if (history.state?.sheet) history.back(); else closeSheetUI(); };

function updateHandle(key, handle) {
  const me = loadMe();
  if (handle) {
    const isNew = !me.handles[key];
    me.handles[key] = handle;
    if (isNew) me.enabled[key] = true;
  } else {
    delete me.handles[key];
    delete me.enabled[key];
  }
  saveMe(me);
  renderSettings();
  renderPass();
}

sheet.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!sheetKey) return;
  const res = normalizeHandle(sheetKey, sheetInput.value);
  if (res.error) {
    $('#sheet-err').textContent = res.error;
    $('#sheet-err').hidden = false;
    sheetInput.focus();
    return;
  }
  updateHandle(sheetKey, res.handle);
  closeSheet();
});
$('#sheet-remove').addEventListener('click', () => { updateHandle(sheetKey, ''); closeSheet(); });
$('#sheet-cancel').addEventListener('click', closeSheet);
$('#sheet-scrim').addEventListener('click', closeSheet);

// ---------- install ----------

let installPrompt = null;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installBtn = $('#nav-install');
installBtn.hidden = standalone || !ios;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; installBtn.hidden = false; });
window.addEventListener('appinstalled', () => { installBtn.hidden = true; });
installBtn.addEventListener('click', async () => {
  history.back();
  if (installPrompt) {
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    installBtn.hidden = true;
  } else if (ios) {
    showToast({ title: 'Install on iPhone', sub: 'In Safari, tap Share, then Add to Home Screen.' });
  }
});

// ---------- start ----------

history.replaceState({ view: 'home' }, '');
syncCamera(); // the camera is the slowest part, so start it first
renderPass();

// ---------- updates ----------
// sw.js downloads a new version in the background when one is published. The
// open screen keeps running the old one, so offer a refresh once it's ready.
// No notice on the very first visit, when there was no old version.
if ('serviceWorker' in navigator) {
  const hadVersion = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    // Installed apps can stay open for days, so also check when coming back to them.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadVersion) $('#update-bar').hidden = false;
  });
}
$('#update-refresh').addEventListener('click', () => location.reload());
$('#update-later').addEventListener('click', () => { $('#update-bar').hidden = true; });

// Keep "x min ago" labels fresh.
setInterval(() => { if (view === 'history' && !document.hidden) renderHistory(); }, 60000);
