// Printable badge in two designs, each light or dark:
//   pass: the app's metro-pass ticket (label, name, tear line, icon tiles)
//   band: the name in station-sign type on a yellow band
// Drawn at 600 dpi and wrapped in a one-page PDF at the exact physical size,
// so it prints the same on any printer. In dark versions the QR code sits on
// a light panel, because many scanners can't read light-on-dark codes.
import { PLATFORMS } from './core.js';
import { GLYPHS } from './glyphs.js';
import { fontsReady } from './passimage.js';

export const SIZES = {
  id: { label: 'ID card', w: 54, h: 86 },
  a6: { label: 'Event badge', w: 105, h: 148 },
};
export const STYLES = { pass: 'Metro pass', band: 'Signal band' };

// Measurements in mm, for the ID card and the A6 badge.
const M = {
  pass: {
    id: { margin: 5, tear: 17, labelSize: 3, labelY: 7.5, labelGap: 0.5, nameSize: 6, nameY: 13.5, notch: 2.2, qrInset: 1, qrGap: 4, iconGap: 4.5, icon: 6.6, iconSpace: 1.8, panelPad: 2.2, panelRadius: 1.8, bottom: 4 },
    a6: { margin: 10, tear: 30, labelSize: 5.2, labelY: 13, labelGap: 0.9, nameSize: 10, nameY: 24, notch: 3.5, qrInset: 3, qrGap: 7, iconGap: 8, icon: 12, iconSpace: 3.5, panelPad: 4, panelRadius: 3, bottom: 8 },
  },
  band: {
    id: { margin: 5, band: 17, nameSize: 9, nameGap: 0.35, qrGap: 5, iconGap: 5, icon: 5.6, iconSpace: 2.8, panelPad: 2.2, panelRadius: 1.8, bottom: 4 },
    a6: { margin: 11, band: 30, nameSize: 15, nameGap: 0.6, qrGap: 9, iconGap: 9, icon: 10, iconSpace: 5, panelPad: 4, panelRadius: 3, bottom: 8 },
  },
};

const C = {
  sig: '#ffcc00', ink: '#111111', char: '#111214', cream: '#f1efe9', paper: '#ffffff',
  mut: '#6d6a62', mutDark: '#8d8f95', tear: '#c7c3b8', tearDark: '#3a3c41', cut: '#c8c8c8',
};
const PRINT_DPI = 600;

function spaced(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

/** Sets the largest font (down to 55%) that fits `maxW`; returns the text, cut with … if it still doesn't fit. */
function fitText(ctx, text, weight, family, size, maxW) {
  let f = size;
  ctx.font = `${weight} ${f}px ${family}`;
  while (ctx.measureText(text).width > maxW && f > size * 0.55) {
    f *= 0.96;
    ctx.font = `${weight} ${f}px ${family}`;
  }
  let shown = text;
  while (shown && ctx.measureText(shown).width > maxW) shown = shown.slice(0, -1);
  return shown === text ? text : `${shown.slice(0, -1).trimEnd()}…`;
}

function drawQR(ctx, payload, x, y, size) {
  const qr = window.qrcode(0, 'M');
  qr.addData(payload, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const cell = size / n;
  ctx.fillStyle = C.ink;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) ctx.fillRect(x + c * cell, y + r * cell, cell + 0.5, cell + 0.5);
    }
  }
}

function drawGlyph(ctx, key, x, y, size, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = fill;
  ctx.fill(new Path2D(GLYPHS[key]));
  ctx.restore();
}

/** Icon rows: how many fit per row and the total height, for `count` icons. */
function iconRows(count, innerW, icon, space) {
  const perRow = Math.max(1, Math.floor((innerW + space) / (icon + space)));
  const rows = Math.ceil(count / perRow);
  return { perRow, rows, height: rows ? rows * icon + (rows - 1) * space : 0 };
}

function drawIcons(ctx, keys, W, y, icon, space, perRow, drawOne) {
  for (let i = 0; i < keys.length; i += perRow) {
    const row = keys.slice(i, i + perRow);
    const rowW = row.length * icon + (row.length - 1) * space;
    let x = (W - rowW) / 2;
    for (const k of row) { drawOne(k, x, y); x += icon + space; }
    y += icon + space;
  }
}

/** The QR size that leaves room for everything below it, at most `max`. */
function qrSize(max, top, below, H) {
  return Math.max(max * 0.6, Math.min(max, H - top - below));
}

function drawPass(ctx, W, H, mm, me, payload, keys, m, dark) {
  ctx.fillStyle = dark ? C.char : C.cream;
  ctx.fillRect(0, 0, W, H);
  const margin = m.margin * mm;
  const inner = W - margin * 2;
  const name = (me.name || '').trim();

  if (name) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = dark ? C.mutDark : C.mut;
    ctx.font = `600 ${m.labelSize * mm}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    spaced(ctx, m.labelGap * mm);
    ctx.fillText('PASS HOLDER', margin, m.labelY * mm);
    spaced(ctx, 0);
    ctx.fillStyle = dark ? C.cream : C.ink;
    const shown = fitText(ctx, name, 600, '"Barlow", "Helvetica Neue", sans-serif', m.nameSize * mm, inner);
    ctx.fillText(shown, margin, m.nameY * mm);
  }

  // Tear line with notches cut out to the paper.
  const tear = m.tear * mm;
  ctx.strokeStyle = dark ? C.tearDark : C.tear;
  ctx.lineWidth = 0.5 * mm;
  ctx.setLineDash([1.6 * mm, 1.3 * mm]);
  ctx.beginPath();
  ctx.moveTo(margin, tear);
  ctx.lineTo(W - margin, tear);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = C.paper;
  for (const cx of [0, W]) {
    ctx.beginPath();
    ctx.arc(cx, tear, m.notch * mm, 0, Math.PI * 2);
    ctx.fill();
  }

  const icon = m.icon * mm;
  const space = m.iconSpace * mm;
  const rows = iconRows(keys.length, inner, icon, space);
  const qy = tear + m.qrGap * mm;
  const below = (rows.rows ? m.iconGap * mm + rows.height : 0) + m.bottom * mm;
  const q = qrSize(inner - m.qrInset * 2 * mm, qy, below, H);
  const qx = (W - q) / 2;
  if (dark) {
    const pad = m.panelPad * mm;
    ctx.fillStyle = C.cream;
    ctx.beginPath();
    ctx.roundRect(qx, qy, q, q, m.panelRadius * mm);
    ctx.fill();
    drawQR(ctx, payload, qx + pad, qy + pad, q - pad * 2);
  } else {
    drawQR(ctx, payload, qx, qy, q);
  }

  drawIcons(ctx, keys, W, qy + q + m.iconGap * mm, icon, space, rows.perRow, (k, x, y) => {
    ctx.fillStyle = dark ? C.sig : C.ink;
    ctx.beginPath();
    ctx.roundRect(x, y, icon, icon, icon * 0.2);
    ctx.fill();
    drawGlyph(ctx, k, x + icon * 0.2, y + icon * 0.2, icon * 0.6, dark ? C.ink : C.sig);
  });
}

function drawBand(ctx, W, H, mm, me, payload, keys, m, dark) {
  ctx.fillStyle = dark ? C.char : C.paper;
  ctx.fillRect(0, 0, W, H);
  const margin = m.margin * mm;
  const inner = W - margin * 2;
  const band = m.band * mm;
  ctx.fillStyle = C.sig;
  ctx.fillRect(0, 0, W, band);

  const name = (me.name || '').trim().toUpperCase();
  if (name) {
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    spaced(ctx, m.nameGap * mm);
    const shown = fitText(ctx, name, 700, '"Barlow Condensed", "Arial Narrow", sans-serif', m.nameSize * mm, inner);
    ctx.fillText(shown, W / 2, band / 2 + 0.4 * mm);
    spaced(ctx, 0);
  }

  const icon = m.icon * mm;
  const space = m.iconSpace * mm;
  const rows = iconRows(keys.length, inner, icon, space);
  const qy = band + m.qrGap * mm;
  const below = (rows.rows ? m.iconGap * mm + rows.height : 0) + m.bottom * mm;
  const q = qrSize(inner, qy, below, H);
  const qx = (W - q) / 2;
  if (dark) {
    const pad = m.panelPad * mm;
    ctx.fillStyle = C.cream;
    ctx.beginPath();
    ctx.roundRect(qx, qy, q, q, m.panelRadius * mm);
    ctx.fill();
    drawQR(ctx, payload, qx + pad, qy + pad, q - pad * 2);
  } else {
    drawQR(ctx, payload, qx, qy, q);
  }

  drawIcons(ctx, keys, W, qy + q + m.iconGap * mm, icon, space, rows.perRow, (k, x, y) => {
    drawGlyph(ctx, k, x, y, icon, dark ? C.sig : C.ink);
  });
}

/**
 * Draws the badge onto a new canvas.
 * opts = { style: 'pass' | 'band', size: 'id' | 'a6', dark: boolean }
 */
export async function badgeCanvas(me, payload, opts, dpi = PRINT_DPI) {
  await fontsReady();
  const { style = 'pass', size = 'id', dark = false } = opts;
  const S = SIZES[size];
  const mm = dpi / 25.4;
  const W = Math.round(S.w * mm);
  const H = Math.round(S.h * mm);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const keys = PLATFORMS.filter((p) => me.handles[p.key] && me.enabled[p.key] !== false).map((p) => p.key);
  (style === 'band' ? drawBand : drawPass)(ctx, W, H, mm, me, payload, keys, M[style][size], dark);

  // Light badges get a faint outline to cut along; dark ones show their own edge.
  if (!dark) {
    ctx.strokeStyle = C.cut;
    ctx.lineWidth = 0.2 * mm;
    ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, W - ctx.lineWidth, H - ctx.lineWidth);
  }
  return canvas;
}

// ---------- minimal PDF writer: one page holding one RGB image ----------

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function pdfFromImage(pixels, pxW, pxH, ptW, ptH, title) {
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
  object(5, `<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${pixels.length} >>`, pixels);
  object(6, `<< /Title (${safeTitle}) /Creator (qrit) >>`);
  const xref = length;
  let table = 'xref\n0 7\n0000000000 65535 f \n';
  for (let i = 1; i <= 6; i++) table += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

/** The badge as a print-ready PDF at its exact size. */
export async function badgePdf(me, payload, opts) {
  const S = SIZES[opts.size];
  const canvas = await badgeCanvas(me, payload, opts, PRINT_DPI);
  const { data, width, height } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
    rgb[j] = data[i];
    rgb[j + 1] = data[i + 1];
    rgb[j + 2] = data[i + 2];
  }
  const pt = 72 / 25.4;
  return pdfFromImage(await deflate(rgb), width, height, S.w * pt, S.h * pt, `qrit badge${me.name ? ` - ${me.name}` : ''}`);
}
