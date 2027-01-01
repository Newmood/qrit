// Printable badge: name on top, QR code, then the shared platform icons.
// Black on white, drawn at 600 dpi and wrapped in a one-page PDF at the exact
// physical size, so it prints the same on any printer.
import { PLATFORMS } from './core.js';
import { GLYPHS } from './glyphs.js';
import { fontsReady } from './passimage.js';

// All measurements in millimetres; `name` is the name's font size.
export const BADGES = {
  id: { label: 'ID card', w: 54, h: 86, margin: 5, name: 6.5, gapAfterName: 4, gapAfterQR: 5, icon: 6, iconGap: 3 },
  a6: { label: 'Event badge', w: 105, h: 148, margin: 11, name: 11, gapAfterName: 7, gapAfterQR: 9, icon: 10, iconGap: 5 },
};

const INK = '#111111';
const CUT = '#c8c8c8';
const PRINT_DPI = 600;

function sharedPlatforms(me) {
  return PLATFORMS.filter((p) => me.handles[p.key] && me.enabled[p.key] !== false);
}

/** Draws the badge onto a new canvas at the given resolution. */
export async function badgeCanvas(me, payload, sizeKey, dpi = PRINT_DPI) {
  await fontsReady();
  const S = BADGES[sizeKey];
  const mm = dpi / 25.4;
  const W = Math.round(S.w * mm);
  const H = Math.round(S.h * mm);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);

  // Thin cut line on the edge, for trimming after printing.
  ctx.strokeStyle = CUT;
  ctx.lineWidth = 0.2 * mm;
  ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, W - ctx.lineWidth, H - ctx.lineWidth);

  const inner = (S.w - S.margin * 2) * mm;
  const shared = sharedPlatforms(me);
  const iconPx = S.icon * mm;
  const gapPx = S.iconGap * mm;
  const perRow = Math.max(1, Math.floor((inner + gapPx) / (iconPx + gapPx)));
  const rows = Math.ceil(shared.length / perRow);
  const iconsH = rows ? rows * iconPx + (rows - 1) * gapPx : 0;

  // Name: as large as fits on one line, down to 60% of the set size.
  const name = (me.name || '').trim();
  let fontPx = S.name * mm;
  ctx.font = `600 ${fontPx}px "Barlow", "Helvetica Neue", sans-serif`;
  if (name) {
    while (ctx.measureText(name).width > inner && fontPx > S.name * mm * 0.6) {
      fontPx *= 0.95;
      ctx.font = `600 ${fontPx}px "Barlow", "Helvetica Neue", sans-serif`;
    }
  }
  let shown = name;
  while (shown && ctx.measureText(shown).width > inner) shown = shown.slice(0, -1);
  if (shown !== name) shown = `${shown.slice(0, -1).trimEnd()}…`;
  const nameH = name ? fontPx * 1.1 : 0;

  // Stack the parts and centre the whole block vertically.
  const qrPx = inner;
  const total = nameH + (name ? S.gapAfterName * mm : 0) + qrPx + (rows ? S.gapAfterQR * mm + iconsH : 0);
  let y = Math.max(S.margin * mm, (H - total) / 2);

  if (name) {
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(shown, W / 2, y);
    y += nameH + S.gapAfterName * mm;
  }

  const qr = window.qrcode(0, 'M');
  qr.addData(payload, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const cell = qrPx / n;
  const qx = (W - qrPx) / 2;
  ctx.fillStyle = INK;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) ctx.fillRect(qx + c * cell, y + r * cell, cell + 0.5, cell + 0.5);
    }
  }
  y += qrPx;

  if (rows) {
    y += S.gapAfterQR * mm;
    for (let i = 0; i < shared.length; i += perRow) {
      const row = shared.slice(i, i + perRow);
      const rowW = row.length * iconPx + (row.length - 1) * gapPx;
      let x = (W - rowW) / 2;
      for (const p of row) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(iconPx / 24, iconPx / 24);
        ctx.fillStyle = INK;
        ctx.fill(new Path2D(GLYPHS[p.key]));
        ctx.restore();
        x += iconPx + gapPx;
      }
      y += iconPx + gapPx;
    }
  }
  return canvas;
}

// ---------- minimal PDF writer: one page holding one greyscale image ----------

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function pdfFromGrey(grey, pxW, pxH, ptW, ptH, title) {
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let length = 0;
  const push = (chunk) => {
    const bytes = typeof chunk === 'string' ? enc.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (num, body, stream) => {
    offsets[num] = length;
    push(`${num} 0 obj\n${body}\n`);
    if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); }
    push('endobj\n');
  };
  const w = ptW.toFixed(2);
  const h = ptH.toFixed(2);
  const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  const safeTitle = title.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '');

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /TrimBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>`);
  object(4, `<< /Length ${content.length} >>`, enc.encode(content));
  object(5, `<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${grey.length} >>`, grey);
  object(6, `<< /Title (${safeTitle}) /Creator (qrit) >>`);
  const xref = length;
  let table = `xref\n0 7\n0000000000 65535 f \n`;
  for (let i = 1; i <= 6; i++) table += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

/** The badge as a print-ready PDF at its exact size. */
export async function badgePdf(me, payload, sizeKey) {
  const S = BADGES[sizeKey];
  const canvas = await badgeCanvas(me, payload, sizeKey, PRINT_DPI);
  const { data, width, height } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = data[i * 4];
  const pt = 72 / 25.4;
  return pdfFromGrey(await deflate(grey), width, height, S.w * pt, S.h * pt, `qrit badge${me.name ? ` - ${me.name}` : ''}`);
}
