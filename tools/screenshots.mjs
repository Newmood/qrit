// Regenerates the screenshots in preview/ from the real app and landing page.
// The app's camera is fed a fake video of a qrit code, so the scan card shows.
// Run: npm run screenshots   (needs Google Chrome; set CHROME_PATH if needed)
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'preview');
const require = createRequire(import.meta.url);
const qrcode = require('../app/vendor/qrcode.js');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BOB = 'https://newmood.github.io/qrit/#n=Bob+Martin&ig=bob.m&th=bob.m&wa=919876543210';

// ---------- static server ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(await readFile(file)); }
  catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://localhost:${server.address().port}/`;

// ---------- fake camera: a blurry scene with a phone showing Bob's code ----------
const VIDEO = join(tmpdir(), 'qrit-screens.y4m');
{
  const W = 640, H = 480;
  const qr = qrcode(0, 'M'); qr.addData(BOB, 'Byte'); qr.make();
  const n = qr.getModuleCount(), cell = 4, q = (n + 4) * cell;
  const Y = Buffer.alloc(W * H), U = Buffer.alloc(W * H / 4), V = Buffer.alloc(W * H / 4);
  const blob = (x, y, cx, cy, r) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * r * r));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    Y[y * W + x] = Math.min(235, 40 + 30 * (1 - y / H) + 70 * blob(x, y, 120, 150, 90) + 50 * blob(x, y, 540, 110, 110) + 40 * blob(x, y, 320, 470, 140));
  }
  for (let y = 0; y < H / 2; y++) for (let x = 0; x < W / 2; x++) {
    U[y * W / 2 + x] = 128 - 14 * blob(x * 2, y * 2, 120, 150, 120) + 16 * blob(x * 2, y * 2, 540, 110, 130);
    V[y * W / 2 + x] = 128 + 16 * blob(x * 2, y * 2, 120, 150, 120) - 6 * blob(x * 2, y * 2, 540, 110, 130);
  }
  const pw = q + 40, ph = q + 110, px = (W - pw) / 2 | 0, py = (H - ph) / 2 | 0;
  for (let y = py; y < py + ph; y++) for (let x = px; x < px + pw; x++) Y[y * W + x] = 22;
  const qx = (W - q) / 2 | 0, qy = py + 40;
  for (let y = 0; y < q; y++) for (let x = 0; x < q; x++) {
    const mr = Math.floor(y / cell) - 2, mc = Math.floor(x / cell) - 2;
    Y[(qy + y) * W + qx + x] = mr >= 0 && mc >= 0 && mr < n && mc < n && qr.isDark(mr, mc) ? 20 : 230;
  }
  for (let y = py / 2 | 0; y < (py + ph) / 2; y++) for (let x = px / 2 | 0; x < (px + pw) / 2; x++) { U[y * W / 2 + x] = 128; V[y * W / 2 + x] = 128; }
  const parts = [Buffer.from(`YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\n`)];
  for (let i = 0; i < 5; i++) parts.push(Buffer.from('FRAME\n'), Y, U, V);
  await writeFile(VIDEO, Buffer.concat(parts));
}

const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${VIDEO}`],
});

try {
  // ---------- app ----------
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.setViewport(PHONE);
  await page.goto(`${BASE}app/`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('qrit.me', JSON.stringify({
      name: 'Alice Kim',
      handles: { ig: 'alice.kim', th: 'alice.kim', sc: 'alicek', bs: 'alicekim.bsky.social', li: 'alice-kim', wa: '447700900123' },
      enabled: { li: false, wa: false },
    }));
    const now = Date.now(), d = 864e5;
    const mk = (id, text, at, result) => ({ id, text, at, result });
    localStorage.setItem('qrit.scans', JSON.stringify([
      mk('p', 'x2', now - 18 * 60e3, { type: 'profile', name: 'Priya S', profiles: [{ key: 'ig', handle: 'priya.s' }, { key: 'sc', handle: 'priyasnaps' }, { key: 'li', handle: 'priya-s' }] }),
      mk('d', 'x3', now - 65 * 60e3, { type: 'profile', name: '', profiles: [{ key: 'ig', handle: 'dan.jpg' }] }),
      mk('l', 'x4', now - 3 * 3600e3, { type: 'url', url: 'https://menu.cafeluna.co/today' }),
      mk('s', 'x5', now - d - 2 * 3600e3, { type: 'profile', name: 'Sam Lee', profiles: [{ key: 'x', handle: 'samlee' }, { key: 'bs', handle: 'samlee.bsky.social' }, { key: 'tg', handle: 'sam_tg' }] }),
    ]));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#toast:not([hidden])', { timeout: 10000 });
  await sleep(600); // let the scan highlight fade
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT, 'app-home.png') });

  await page.click('#menu-btn');
  await sleep(350);
  await page.screenshot({ path: join(OUT, 'app-menu.png') });

  await page.click('.nav[data-go=history]');
  await sleep(250);
  await page.screenshot({ path: join(OUT, 'app-history.png') });

  await page.goBack();
  await page.click('#menu-btn');
  await sleep(350);
  await page.click('.nav[data-go=settings]');
  await sleep(250);
  await page.screenshot({ path: join(OUT, 'app-settings.png') });

  await page.click('#plat-rows .edit-btn');
  await sleep(300);
  await page.screenshot({ path: join(OUT, 'app-edit.png') });
  await page.close();

  // ---------- landing page and profile view ----------
  const shot = async (url, file, viewport, fullPage = true) => {
    const p = await browser.newPage();
    p.on('pageerror', (e) => console.log('page error:', e.message));
    await p.setViewport(viewport);
    await p.goto(url, { waitUntil: 'networkidle0' });
    await p.evaluate(() => document.fonts.ready);
    await p.evaluate(() => document.querySelectorAll('.board-track').forEach((t) => { t.style.animation = 'none'; }));
    await p.screenshot({ path: join(OUT, file), fullPage });
    await p.close();
  };
  await shot(BASE, 'landing-desktop.png', { width: 1280, height: 800, deviceScaleFactor: 1 });
  await shot(BASE, 'landing-phone.png', { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await shot(`${BASE}#n=Bob+Martin&ig=bob.m&th=bob.m&wa=919876543210`, 'profile-view.png', PHONE);
} finally {
  await browser.close();
  server.close();
}
console.log('screenshots written to preview/');
