import { PLATFORMS, PLATFORM_BY_KEY, SITE_URL, parseProfileHash, profileLink, displayHandle } from './app/core.js';
import { GLYPHS } from './app/glyphs.js';
import { addScan } from './app/store.js';

const $ = (sel) => document.querySelector(sel);
const glyph = (key) => `<svg viewBox="0 0 24 24" class="glyph" aria-hidden="true"><path d="${GLYPHS[key]}"/></svg>`;
const BASES = [SITE_URL, new URL('./', location.href).href];

function qrSvg(text) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" aria-label="QR code to open the app"><path fill="#111" d="${d}"/></svg>`;
}

// ---------- someone opened a qrit code: show their profiles ----------

function showProfile(profile) {
  document.title = profile.name ? `${profile.name} · qrit` : 'qrit';
  $('#p-name').textContent = profile.name || 'Their profiles';
  $('#p-links').replaceChildren(...profile.profiles.map(({ key, handle }) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = profileLink(key, handle);
    a.rel = 'noopener noreferrer';
    const pic = document.createElement('span');
    pic.className = 'pic';
    pic.innerHTML = glyph(key);
    const text = document.createElement('span');
    text.className = 'pt';
    const b = document.createElement('b');
    b.textContent = PLATFORM_BY_KEY[key].name;
    const s = document.createElement('span');
    s.textContent = displayHandle(key, handle);
    text.append(b, s);
    const arrow = document.createElement('span');
    arrow.innerHTML = '<svg viewBox="0 0 24 24" class="ui" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
    a.append(pic, text, arrow);
    li.append(a);
    return li;
  }));
  $('#landing').hidden = true;
  $('#profile').hidden = false;
  window.scrollTo(0, 0);
}

function route() {
  const profile = parseProfileHash(location.hash);
  if (profile) {
    // Also keep it in this browser's qrit history, in case they use the app later.
    addScan(location.href, BASES);
    showProfile(profile);
  } else if (!$('#profile').hidden) {
    $('#profile').hidden = true;
    $('#landing').hidden = false;
  }
}

// "What is qrit?" clears the profile from the address and shows the landing page.
$('#p-about').addEventListener('click', (e) => {
  e.preventDefault();
  history.pushState(null, '', location.pathname);
  route();
});
window.addEventListener('hashchange', route);
window.addEventListener('popstate', route);
route();

// ---------- landing extras ----------

// Departure-board strip; the list is doubled so the scroll loops seamlessly.
const items = PLATFORMS.map((p) => `<span class="board-item">${glyph(p.key)}${p.name}</span>`).join('');
$('#board').innerHTML = items + items;

// QR for opening the app on a phone (shown on wide screens).
// qrcode.js is a deferred classic script, so it has already run before this module.
if (window.qrcode) $('#open-qr').innerHTML = qrSvg(new URL('app/', SITE_URL).href);

// Teaser: show a "coming soon" panel until media/teaser.mp4 exists.
const video = $('#teaser-video');
const source = video.querySelector('source');
function noVideo() { video.hidden = true; $('#teaser-soon').hidden = false; }
source.addEventListener('error', noVideo);
if (video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) noVideo();
