// Writes every logo file from tools/logo.mjs:
//   app/logo.svg               favicon and the logo on the landing page and in the app
//   app/icons/icon-192.png     PWA icons
//   app/icons/icon-512.png
//   app/icons/maskable-512.png Android crops this to a circle, so it has a wider margin
//   app/icons/apple-touch-icon.png  iPhone home screen (iOS rounds the corners itself)
// Run: npm run icons   (renders PNGs with Chrome; set CHROME_PATH if needed)
import puppeteer from 'puppeteer-core';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { logoSvg } from './logo.mjs';

const APP = fileURLToPath(new URL('../app/', import.meta.url));
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

await writeFile(`${APP}logo.svg`, logoSvg({ margin: 1, radius: 0.16 }));

const PNGS = [
  { file: 'icon-192.png', size: 192, svg: logoSvg({ margin: 1 }) },
  { file: 'icon-512.png', size: 512, svg: logoSvg({ margin: 1 }) },
  // Letters must sit inside the central circle (40% radius) that Android keeps.
  { file: 'maskable-512.png', size: 512, svg: logoSvg({ margin: 8 }) },
  // iOS rounds the corners by about 22%, so keep the letters a little further in.
  { file: 'apple-touch-icon.png', size: 180, svg: logoSvg({ margin: 2 }) },
];

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
try {
  const page = await browser.newPage();
  for (const { file, size, svg } of PNGS) {
    await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
    await page.setContent(`<body style="margin:0"><div style="width:${size}px;height:${size}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body>`);
    await page.screenshot({ path: `${APP}icons/${file}` });
  }
} finally {
  await browser.close();
}
console.log('logo and icons written');
