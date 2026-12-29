// The qrit logo: "QR" over "IT" drawn on a module grid like a QR code.
// Every logo file (SVG and PNG icons) is generated from these shapes.

// 9x9 letters, 2-module strokes (3 for the I and T stems). '#' = dark module.
// Q's tail drops one row into the gap below it.
const LETTERS = {
  Q: [
    '.#######.',
    '#########',
    '##.....##',
    '##.....##',
    '##.....##',
    '##..##.##',
    '##...####',
    '#########',
    '.########',
    '.......##',
  ],
  R: [
    '########.',
    '#########',
    '##.....##',
    '##.....##',
    '#########',
    '########.',
    '##...###.',
    '##....###',
    '##.....##',
  ],
  I: [
    '#########',
    '#########',
    '...###...',
    '...###...',
    '...###...',
    '...###...',
    '...###...',
    '#########',
    '#########',
  ],
  T: [
    '#########',
    '#########',
    '...###...',
    '...###...',
    '...###...',
    '...###...',
    '...###...',
    '...###...',
    '...###...',
  ],
};

const LETTER = 9;
const GAP = 2;
const BODY = LETTER * 2 + GAP; // 20 modules for the two-by-two block

export const YELLOW = '#ffcc00';
export const INK = '#111111';

/**
 * Returns the logo as an SVG string.
 *  margin: empty modules around the letters (1 = small margin, used for most icons)
 *  radius: corner rounding of the yellow square, as a fraction of its size
 */
export function logoSvg({ margin = 1, radius = 0 } = {}) {
  const size = BODY + margin * 2;
  const rows = [['Q', 'R'], ['I', 'T']];
  let d = '';
  rows.forEach((pair, r) => pair.forEach((ch, c) => {
    const ox = margin + c * (LETTER + GAP);
    const oy = margin + r * (LETTER + GAP);
    LETTERS[ch].forEach((line, y) => {
      // One rectangle per horizontal run, slightly overlapped so no seams show.
      for (let x = 0; x < line.length;) {
        if (line[x] !== '#') { x++; continue; }
        let end = x;
        while (line[end] === '#') end++;
        d += `M${ox + x} ${oy + y}h${end - x}v1.02h-${end - x}z`;
        x = end;
      }
    });
  }));
  const rx = (size * radius).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><title>qrit</title>`
    + `<rect width="${size}" height="${size}" rx="${rx}" fill="${YELLOW}"/><path fill="${INK}" d="${d}"/></svg>\n`;
}
