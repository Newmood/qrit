// End-to-end tests in headless Chrome with a fake camera that shows a QR code.
// Run: npm run e2e   (needs Google Chrome installed; set CHROME_PATH to override)
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const qrcode = require('../app/vendor/qrcode.js');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BOB = 'https://newmood.github.io/qrit/#n=Bob+Martin&ig=bob.m&tt=bobtok&wa=919876543210';

// ---------- static server for the site ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4', '.jpg': 'image/jpeg' };
let publishUpdate = false; // when true, sw.js looks like a new version
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try {
    let body = await readFile(file);
    if (publishUpdate && path === '/app/sw.js') body = Buffer.concat([body, Buffer.from('\n// new version\n')]);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://localhost:${server.address().port}/`;

// ---------- fake camera: Y4M video of a QR code ----------
const Y4M = join(tmpdir(), 'qrit-e2e.y4m');
{
  const W = 640, H = 480;
  const qr = qrcode(0, 'M'); qr.addData(BOB, 'Byte'); qr.make();
  const n = qr.getModuleCount(), cell = 7, size = (n + 8) * cell;
  const x0 = (W - size) / 2 | 0, y0 = (H - size) / 2 | 0;
  const Y = Buffer.alloc(W * H, 60);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const mr = Math.floor(y / cell) - 4, mc = Math.floor(x / cell) - 4;
    Y[(y0 + y) * W + x0 + x] = mr >= 0 && mc >= 0 && mr < n && mc < n && qr.isDark(mr, mc) ? 16 : 235;
  }
  const UV = Buffer.alloc(W * H / 2, 128);
  const parts = [Buffer.from(`YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\n`)];
  for (let i = 0; i < 10; i++) parts.push(Buffer.from('FRAME\n'), Y, UV);
  await writeFile(Y4M, Buffer.concat(parts));
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${Y4M}`],
});
const ctx = await browser.createBrowserContext();
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`); };
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function newPage({ noDetector = false } = {}) {
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  if (noDetector) await page.evaluateOnNewDocument(() => { delete window.BarcodeDetector; });
  page.on('pageerror', (e) => errors.push(e.message));
  return page;
}

// Reads the QR currently drawn in `selector` back with jsQR.
async function readQR(page, selector) {
  return page.evaluate(async (sel) => {
    if (!window.jsQR) await new Promise((r) => { const s = document.createElement('script'); s.src = 'vendor/jsQR.js'; s.onload = r; document.head.append(s); });
    const img = new Image();
    img.src = 'data:image/svg+xml,' + encodeURIComponent(document.querySelector(`${sel} svg`).outerHTML.replace('<svg ', '<svg width="400" height="400" '));
    await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 480;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 480, 480); g.drawImage(img, 40, 40, 400, 400);
    return window.jsQR(g.getImageData(0, 0, 480, 480).data, 480, 480)?.data ?? null;
  }, selector);
}

// Reads the QR code inside an image (given as a URL the page can fetch).
async function readImageQR(page, url) {
  return page.evaluate(async (u) => {
    if (!window.jsQR) await new Promise((r) => { const s = document.createElement('script'); s.src = 'vendor/jsQR.js'; s.onload = r; document.head.append(s); });
    const bmp = await createImageBitmap(await (await fetch(u)).blob());
    const scale = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const g = c.getContext('2d'); g.drawImage(bmp, 0, 0, c.width, c.height);
    return { w: bmp.width, h: bmp.height, text: window.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data ?? null };
  }, url);
}

async function timeToSaved(page, label) {
  const t0 = Date.now();
  await page.goto(`${BASE}app/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#toast:not([hidden])', { timeout: 10000 });
  const ms = Date.now() - t0;
  const engine = await page.evaluate(() => ('BarcodeDetector' in window ? 'BarcodeDetector' : 'jsQR'));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('qrit.scans') || '[]').length);
  check(`${label}: open app to scan saved`, ms < 3000 && saved === 1, `${ms} ms, ${engine}`);
}

const clearScans = (page) => page.evaluate(() => localStorage.removeItem('qrit.scans'));

try {
  // ---------- landing page ----------
  let page = await newPage();
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  check('landing page shows', await page.$eval('#landing', (e) => !e.hidden) && await page.$eval('#profile', (e) => e.hidden));
  check('open-on-phone QR is drawn', !!(await page.$('#open-qr svg')));
  await page.evaluate(() => localStorage.clear());

  // Someone opens Bob's code with a normal camera.
  await page.goto(`${BASE}#n=Bob+Martin&ig=bob.m&tt=bobtok&wa=919876543210`, { waitUntil: 'networkidle0' });
  const links = await page.$$eval('#p-links a', (a) => a.map((x) => x.href));
  check('profile view lists links', links.join() === 'https://instagram.com/bob.m,https://tiktok.com/@bobtok,https://wa.me/919876543210', links.join());
  check('profile view explains qrit and shows install steps', await page.$eval('.pabout', (e) => !e.hidden) && await page.$eval('#p-steps-android', (e) => !e.hidden));
  check('profile view saves to history', await page.evaluate(() => JSON.parse(localStorage.getItem('qrit.scans'))[0].result.name === 'Bob Martin'));
  await page.click('#p-about');
  check('"What is qrit?" shows the landing page', await page.$eval('#landing', (e) => !e.hidden));
  await page.close();

  // ---------- app: set up through Settings ----------
  page = await newPage();
  await page.goto(`${BASE}app/`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  check('empty pass asks for usernames', await page.$eval('#my-empty', (e) => !e.hidden));
  await page.click('#my-empty [data-go=settings]');
  await page.waitForSelector('#settings:not([hidden])');
  check('camera stops outside home', await page.$eval('#video', (v) => !v.srcObject));

  await page.type('#name-input', 'Alice Kim');
  const addFor = async (key, value) => {
    const idx = ['ig', 'fb', 'th', 'sc', 'tt', 'x', 'bs', 'li', 'gh', 'tg', 'wa'].indexOf(key);
    await page.click(`#plat-rows .srow:nth-child(${idx + 1}) .add-btn, #plat-rows .srow:nth-child(${idx + 1}) .edit-btn`);
    await page.waitForSelector('#sheet:not([hidden])');
    await page.$eval('#sheet-input', (e) => { e.value = ''; });
    await page.type('#sheet-input', value);
    await page.click('#sheet button[type=submit]');
  };
  await addFor('ig', 'https://www.instagram.com/alice.kim/');
  await addFor('sc', '@alicek');
  await addFor('bs', 'alice');
  check('Bluesky: a bare name becomes name.bsky.social', await page.evaluate(() => JSON.parse(localStorage.getItem('qrit.me')).handles.bs) === 'alice.bsky.social');
  await addFor('x', 'bad.name');
  check('invalid X username shows an error and keeps the sheet open', await page.$eval('#sheet-err', (e) => !e.hidden) && await page.$eval('#sheet', (e) => !e.hidden));
  await page.click('#sheet-cancel');
  check('cancel closes the sheet', await page.$eval('#sheet', (e) => e.hidden));

  // Edit an existing username.
  await page.click('#plat-rows .srow:nth-child(1) .edit-btn');
  check('edit opens with the current username', await page.$eval('#sheet-input', (e) => e.value) === '@alice.kim');
  check('edit offers Remove', await page.$eval('#sheet-remove', (e) => !e.hidden));
  await page.$eval('#sheet-input', (e) => { e.value = ''; });
  await page.type('#sheet-input', 'alice.k');
  await page.click('#sheet button[type=submit]');
  // Switch Snapchat off.
  await page.click('#plat-rows .srow:nth-child(4) .switch');
  const me = await page.evaluate(() => JSON.parse(localStorage.getItem('qrit.me')));
  check('settings saved', me.name === 'Alice Kim' && me.handles.ig === 'alice.k' && me.handles.sc === 'alicek' && me.enabled.sc === false && me.handles.bs === 'alice.bsky.social' && !me.handles.x, JSON.stringify(me));

  await page.goBack();
  await page.waitForSelector('#home:not([hidden])');
  let own = await readQR(page, '#my-qr');
  check('pass QR leaves out switched-off Snapchat', own === 'https://newmood.github.io/qrit/#n=Alice+Kim&ig=alice.k&bs=alice.bsky.social', own);
  await page.click('#togs .tog:nth-child(2)'); // Snapchat back on from the pass
  own = await readQR(page, '#my-qr');
  check('tapping an icon on the pass adds it back', own === 'https://newmood.github.io/qrit/#n=Alice+Kim&ig=alice.k&sc=alicek&bs=alice.bsky.social', own);

  // Share button: shares an image of the pass plus the link.
  await page.evaluate(() => {
    window.__shared = null;
    navigator.canShare = () => true;
    navigator.share = async (d) => { window.__shared = { url: d.url, files: (d.files || []).map((f) => ({ type: f.type, name: f.name, href: URL.createObjectURL(f) })) }; };
  });
  await sleep(1200); // the image is prepared in the background
  await page.click('#share-btn');
  await page.waitForFunction(() => window.__shared, { timeout: 5000 });
  const shared = await page.evaluate(() => window.__shared);
  check('share sends the link to your code', shared.url === own, shared.url);
  check('share sends a PNG of your pass', shared.files.length === 1 && shared.files[0].type === 'image/png');
  const sharedQR = await readImageQR(page, shared.files[0].href);
  check('the shared image has a scannable code with the same link', sharedQR.text === own, `${sharedQR.w}x${sharedQR.h}`);

  // Wallpaper: downloads a phone-sized image (not iPhone, so no share sheet).
  await page.evaluate(() => {
    window.__download = null;
    HTMLAnchorElement.prototype.click = function () { if (this.download) window.__download = { href: this.href, name: this.download }; };
  });
  await page.click('#menu-btn');
  await sleep(300);
  await page.click('.nav[data-go=settings]');
  await page.waitForSelector('#settings:not([hidden])');
  await page.click('#wall-btn');
  await page.waitForFunction(() => window.__download, { timeout: 8000 });
  const dl = await page.evaluate(() => window.__download);
  const wall = await readImageQR(page, dl.href);
  check('wallpaper is phone-shaped', dl.name === 'qrit-wallpaper.png' && wall.h > wall.w * 1.6, `${wall.w}x${wall.h}`);
  check('wallpaper has a scannable code with the same link', wall.text === own);
  await page.goBack();
  await page.waitForSelector('#home:not([hidden])');

  // Print badge: both sizes give a one-page PDF at the exact size, and the code scans.
  await page.click('#menu-btn');
  await sleep(300);
  await page.click('.nav[data-go=print]');
  await page.waitForSelector('#print:not([hidden])');
  await page.waitForFunction(() => document.querySelector('#badge-img').src.startsWith('data:image/png'), { timeout: 8000 });
  check('camera stops on the print page', await page.$eval('#video', (v) => !v.srcObject));
  const combos = [];
  for (const style of ['pass', 'band']) for (const dark of [false, true]) for (const [size, wMM, hMM] of [['id', 54, 86], ['a6', 105, 148]]) combos.push([style, dark, size, wMM, hMM]);
  for (const [style, dark, size, wMM, hMM] of combos) {
    const label = `${style} ${dark ? 'dark' : 'light'} ${size}`;
    // Clicked directly: when the page is scrolled, the sticky header would cover these.
    await page.$eval(`.choice[data-style=${style}]`, (e) => e.click());
    await page.$eval(`.choice[data-size=${size}]`, (e) => e.click());
    if (await page.$eval('#badge-dark', (e) => e.getAttribute('aria-checked') === 'true') !== dark) await page.$eval('#badge-dark', (e) => e.click());
    await page.evaluate(() => { window.__download = null; });
    await page.click('#print-btn');
    await page.waitForFunction(() => window.__download, { timeout: 15000 });
    const pdf = await page.evaluate(async () => {
      const d = window.__download;
      const bytes = new Uint8Array(await (await fetch(d.href)).arrayBuffer());
      const text = new TextDecoder('latin1').decode(bytes);
      return { name: d.name, head: text.slice(0, 8), box: text.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/)?.slice(1).map(Number), pages: (text.match(/\/Type \/Page\b/g) || []).length, eof: text.trimEnd().endsWith('%%EOF'), kb: Math.round(bytes.length / 1024) };
    });
    const pt = 72 / 25.4;
    const sizeOk = pdf.box && Math.abs(pdf.box[0] - wMM * pt) < 0.1 && Math.abs(pdf.box[1] - hMM * pt) < 0.1;
    check(`${label} badge is a one-page PDF at ${wMM} x ${hMM} mm`, pdf.head.startsWith('%PDF-') && pdf.eof && pdf.pages === 1 && sizeOk && pdf.name === `qrit-badge-${style}-${size === 'id' ? 'id-card' : 'a6'}-${dark ? 'dark' : 'light'}.pdf`, `${pdf.name}, ${pdf.kb} KB`);
    const text = await page.evaluate(async (o) => {
      const { badgeCanvas } = await import('./badge.js');
      const { buildPayload } = await import('./core.js');
      const me = JSON.parse(localStorage.getItem('qrit.me'));
      const c = await badgeCanvas(me, buildPayload(me), o, 200);
      return window.jsQR(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data ?? null;
    }, { style, dark, size });
    check(`${label} badge code scans to your link`, text === own);
  }
  await page.goBack();
  await page.waitForSelector('#home:not([hidden])');

  // Drawer and back button.
  await page.click('#menu-btn');
  check('menu opens', await page.$eval('#drawer', (e) => e.classList.contains('open')));
  await page.goBack();
  check('back button closes the menu', await page.$eval('#drawer', (e) => !e.classList.contains('open')));
  await page.close();

  // ---------- scanning ----------
  page = await newPage();
  await page.goto(`${BASE}app/`, { waitUntil: 'networkidle0' });
  await clearScans(page);
  await timeToSaved(page, 'BarcodeDetector');
  const toast = await page.$eval('#toast', (e) => e.textContent);
  const toastIcons = await page.$$eval('#toast .tic svg', (a) => a.length);
  check('toast shows just the name and platform icons', toast === 'Bob Martin' && toastIcons === 3, `${toast}, ${toastIcons} icons`);
  await page.waitForSelector('#toast', { hidden: true, timeout: 4000 });
  check('toast disappears by itself', true);
  await page.goto(`${BASE}app/`, { waitUntil: 'domcontentloaded' }); // fresh toast for the tap test
  await page.waitForSelector('#toast:not([hidden])', { timeout: 10000 });
  await sleep(1500);
  check('same code is not saved twice', await page.evaluate(() => JSON.parse(localStorage.getItem('qrit.scans')).length) === 1);
  await page.click('#toast');
  await page.waitForSelector('#history:not([hidden])');
  const acts = await page.$$eval('#hist-list .item .act', (a) => a.map((x) => x.href));
  check('history has profile buttons', acts.join() === 'https://instagram.com/bob.m,https://tiktok.com/@bobtok,https://wa.me/919876543210', acts.join());
  await page.type('#hist-search', 'nobody');
  check('search filters history', (await page.$$('#hist-list .item')).length === 0);
  await page.$eval('#hist-search', (e) => { e.value = ''; e.dispatchEvent(new Event('input')); });
  await page.click('#hist-list .item .del');
  check('remove deletes a scan', (await page.$$('#hist-list .item')).length === 0);
  await page.goBack();
  await page.waitForFunction(() => !!document.querySelector('#video').srcObject, { timeout: 5000 });
  check('camera restarts back on home', true);
  await page.close();

  page = await newPage({ noDetector: true });
  await page.goto(`${BASE}app/`, { waitUntil: 'networkidle0' });
  await clearScans(page);
  await timeToSaved(page, 'jsQR fallback (iPhone path)');
  await page.close();

  page = await newPage();
  await page.goto(`${BASE}app/`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await clearScans(page);
  await page.setOfflineMode(true);
  await timeToSaved(page, 'offline');
  await page.setOfflineMode(false);
  await page.close();

  // ---------- updates ----------
  page = await newPage();
  await page.goto(`${BASE}app/`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: 'networkidle0' }); // now running from the offline copy
  check('no update notice when nothing changed', await page.$eval('#update-bar', (e) => e.hidden));
  publishUpdate = true;
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await page.waitForSelector('#update-bar:not([hidden])', { timeout: 10000 });
  check('a new version shows the update notice', true);
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('#update-refresh')]);
  check('Refresh loads the new version without the notice', await page.$eval('#update-bar', (e) => e.hidden));
  publishUpdate = false;
  await page.close();

  check('no page errors', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  server.close();
}

const ok = results.every(Boolean);
console.log(ok ? `ALL ${results.length} PASSED` : `${results.filter((r) => !r).length} FAILED`);
process.exit(ok ? 0 : 1);
