// Draws your pass (name, QR code, shared platforms) as a PNG image.
// Used by the Share button (kind 'card') and "Save as wallpaper" (kind 'wallpaper').
import { PLATFORMS } from './core.js';
import { GLYPHS } from './glyphs.js';

const BG = '#111214';
const PASS = '#f1efe9';
const INK = '#111111';
const SIG = '#ffcc00';
const MUTED = '#6d6a62';
const TEAR = '#c7c3b8';

const LOGO_SRC = new URL('./logo.svg', import.meta.url).href;
let logoPromise = null;
function loadLogo() {
  logoPromise ??= new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { logoPromise = null; resolve(null); };
    img.src = LOGO_SRC;
  });
  return logoPromise;
}

export async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load('600 40px "Barlow"'),
      document.fonts.load('500 40px "Barlow"'),
      document.fonts.load('600 40px "Barlow Condensed"'),
    ]);
  } catch { /* fall back to system fonts */ }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function spaced(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

/** Height of the pass card for a given width, so callers can place it. */
function cardLayout(w, platformCount) {
  const u = w / 360;
  const pad = 20 * u;
  const tear = 78 * u;
  const qr = w - pad * 2 - 24 * u;
  const chip = 40 * u;
  const gap = 8 * u;
  const perRow = Math.max(1, Math.floor((w - pad * 2 + gap) / (chip + gap)));
  const rows = Math.ceil(platformCount / perRow);
  const iconsH = rows ? rows * chip + (rows - 1) * gap : 0;
  const footer = 30 * u;
  const h = tear + 22 * u + qr + 18 * u + iconsH + (rows ? 16 * u : 0) + footer;
  return { u, pad, tear, qr, chip, gap, perRow, h };
}

/** Draws the pass card with its top-left corner at (x, y). `bg` fills the notches. */
function drawCard(ctx, x, y, w, { me, payload }, bg) {
  const shared = PLATFORMS.filter((p) => me.handles[p.key] && me.enabled[p.key] !== false);
  const L = cardLayout(w, shared.length);
  const { u, pad } = L;

  // Ticket with side notches at the tear line.
  ctx.fillStyle = PASS;
  roundRect(ctx, x, y, w, L.h, 18 * u);
  ctx.fill();
  ctx.fillStyle = bg;
  for (const cx of [x, x + w]) {
    ctx.beginPath();
    ctx.arc(cx, y + L.tear, 13 * u, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = TEAR;
  ctx.lineWidth = 2 * u;
  ctx.setLineDash([7 * u, 6 * u]);
  ctx.beginPath();
  ctx.moveTo(x + 24 * u, y + L.tear);
  ctx.lineTo(x + w - 24 * u, y + L.tear);
  ctx.stroke();
  ctx.setLineDash([]);

  // Label and name.
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = MUTED;
  ctx.font = `600 ${15 * u}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  spaced(ctx, 2.2 * u);
  ctx.fillText('PASS HOLDER', x + pad, y + 30 * u);
  spaced(ctx, 0);
  ctx.fillStyle = INK;
  ctx.font = `600 ${25 * u}px "Barlow", "Helvetica Neue", sans-serif`;
  let name = me.name || 'qrit';
  while (ctx.measureText(name).width > w - pad * 2 && name.length > 1) name = name.slice(0, -1);
  if (name !== (me.name || 'qrit')) name = `${name.slice(0, -1).trimEnd()}…`;
  ctx.fillText(name, x + pad, y + 60 * u);

  // QR code, drawn module by module so it stays sharp at any size.
  const qr = window.qrcode(0, 'M');
  qr.addData(payload, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const cell = L.qr / n;
  const qx = x + (w - L.qr) / 2;
  const qy = y + L.tear + 22 * u;
  ctx.fillStyle = INK;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) ctx.fillRect(qx + c * cell, qy + r * cell, cell + 0.5, cell + 0.5);
    }
  }

  // Shared platforms, as on the pass in the app.
  let iy = qy + L.qr + 18 * u;
  for (let i = 0; i < shared.length; i += L.perRow) {
    const row = shared.slice(i, i + L.perRow);
    const rowW = row.length * L.chip + (row.length - 1) * L.gap;
    let ix = x + (w - rowW) / 2;
    for (const p of row) {
      ctx.fillStyle = INK;
      roundRect(ctx, ix, iy, L.chip, L.chip, 8 * u);
      ctx.fill();
      const g = 20 * u;
      ctx.save();
      ctx.translate(ix + (L.chip - g) / 2, iy + (L.chip - g) / 2);
      ctx.scale(g / 24, g / 24);
      ctx.fillStyle = SIG;
      ctx.fill(new Path2D(GLYPHS[p.key]));
      ctx.restore();
      ix += L.chip + L.gap;
    }
    iy += L.chip + L.gap;
  }

  // Footer.
  ctx.fillStyle = MUTED;
  ctx.font = `500 ${13 * u}px "Barlow", "Helvetica Neue", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('newmood.github.io/qrit', x + w / 2, y + L.h - 14 * u);
  ctx.textAlign = 'left';
  return L.h;
}

/**
 * passImage(me, payload, { kind, width, height }) -> Promise<Blob>
 *  kind 'card'      : 1080x1350, logo on top, for sharing in chats and stories
 *  kind 'wallpaper' : phone-sized, pass below where the lock-screen clock sits
 */
export async function passImage(me, payload, { kind = 'card', width, height } = {}) {
  await fontsReady();
  const logo = await loadLogo();
  const W = Math.round(width || 1080);
  const H = Math.round(height || (kind === 'card' ? 1350 : 2340));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  const shared = PLATFORMS.filter((p) => me.handles[p.key] && me.enabled[p.key] !== false).length;

  if (kind === 'card') {
    const logoSize = W * 0.085;
    const gap = W * 0.045;
    const margin = W * 0.05;
    let cardW = W * 0.8;
    // Shrink the card until logo + card fit, whatever the number of platforms.
    while (logoSize + gap + cardLayout(cardW, shared).h > H - margin * 2 && cardW > W * 0.5) cardW -= W * 0.01;
    const cardH = cardLayout(cardW, shared).h;
    const top = Math.max(margin, (H - (logoSize + gap + cardH)) / 2);
    if (logo) ctx.drawImage(logo, (W - logoSize) / 2, top, logoSize, logoSize);
    drawCard(ctx, (W - cardW) / 2, top + logoSize + gap, cardW, { me, payload }, BG);
  } else {
    // Keep clear of the clock (top ~35%) and the torch/camera buttons (bottom ~12%).
    const top = H * 0.36;
    const room = H * 0.88 - top;
    let cardW = Math.min(W * 0.8, 520 * (W / 390));
    while (cardLayout(cardW, shared).h > room && cardW > W * 0.5) cardW -= W * 0.02;
    const cardH = cardLayout(cardW, shared).h;
    drawCard(ctx, (W - cardW) / 2, top + (room - cardH) / 2, cardW, { me, payload }, BG);
  }

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the image'))), 'image/png'));
}
