import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSw, appFiles, expectedVersion } from '../tools/sw-version.mjs';

test('every app file is saved for offline use', () => {
  const { files } = readSw();
  const missing = appFiles().filter((f) => !files.includes(f));
  assert.deepEqual(missing, [], `Add to FILES in app/sw.js: ${missing.join(', ')}`);
});

test('every offline file exists', () => {
  // expectedVersion reads each file, so a missing one throws here.
  assert.doesNotThrow(() => expectedVersion());
});

test('VERSION in sw.js matches the app files', () => {
  const { version } = readSw();
  assert.equal(version, expectedVersion(), 'App files changed: run `npm run bump` so installed apps update');
});
