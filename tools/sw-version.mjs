// Keeps app/sw.js in step with the app files.
//
// VERSION in sw.js is a hash of every file the app caches for offline use.
// Installed apps only update when sw.js changes, so after editing anything in
// app/ run:   npm run bump
// The tests fail if VERSION is out of date, or if a file in app/ is missing
// from the offline list (FILES).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../app/', import.meta.url));
const SW = join(APP, 'sw.js');

// Files in app/ that the app doesn't need offline.
const NOT_CACHED = new Set([
  'sw.js', // the service worker itself
  'fonts/OFL.txt', // licence text
  'fonts/instrument-serif-latin-400-italic.woff2', // landing page only
  'vendor/jsQR.LICENSE',
  'vendor/package.json', // lets the tests load the QR library
]);

export function readSw() {
  const text = readFileSync(SW, 'utf8');
  const version = text.match(/const VERSION = '([^']+)';/)?.[1];
  const list = text.match(/const FILES = \[([\s\S]*?)\];/)?.[1];
  if (!version || !list) throw new Error('Could not find VERSION or FILES in app/sw.js');
  const files = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  return { text, version, files };
}

/** Every file in app/ that should be in FILES. */
export function appFiles() {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name.startsWith('.')) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push(relative(APP, full).split(sep).join('/'));
    }
  };
  walk(APP);
  return out.filter((f) => !NOT_CACHED.has(f)).sort();
}

/** The VERSION value that matches the current files. */
export function expectedVersion(files = readSw().files) {
  const hash = createHash('sha256');
  for (const f of files) {
    hash.update(`${f}\n`);
    hash.update(readFileSync(join(APP, f === './' ? 'index.html' : f)));
  }
  return `qrit-${hash.digest('hex').slice(0, 10)}`;
}

// Run directly: write the new VERSION into sw.js.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { text, version, files } = readSw();
  const missing = appFiles().filter((f) => !files.includes(f));
  if (missing.length) {
    console.error(`Add these to FILES in app/sw.js first: ${missing.join(', ')}`);
    process.exit(1);
  }
  const next = expectedVersion(files);
  if (next === version) {
    console.log(`VERSION is up to date (${version})`);
  } else {
    writeFileSync(SW, text.replace(`const VERSION = '${version}';`, `const VERSION = '${next}';`));
    console.log(`VERSION ${version} -> ${next}`);
  }
}
