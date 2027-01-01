import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SITE_URL, buildPayload, decodeScan, normalizeHandle, parseProfileHash, profileLink, displayHandle,
} from '../app/core.js';

test('normalizeHandle accepts handles, @handles and profile links', () => {
  assert.deepEqual(normalizeHandle('ig', '@alice.k'), { handle: 'alice.k' });
  assert.deepEqual(normalizeHandle('ig', ' https://www.instagram.com/alice_k/?hl=en '), { handle: 'alice_k' });
  assert.deepEqual(normalizeHandle('ig', 'instagram.com/alice'), { handle: 'alice' });
  assert.deepEqual(normalizeHandle('tt', 'https://www.tiktok.com/@bob'), { handle: 'bob' });
  assert.deepEqual(normalizeHandle('sc', 'https://www.snapchat.com/add/bob-1'), { handle: 'bob-1' });
  assert.deepEqual(normalizeHandle('x', 'https://twitter.com/bob'), { handle: 'bob' });
  assert.deepEqual(normalizeHandle('li', 'https://www.linkedin.com/in/bob-smith-123/'), { handle: 'bob-smith-123' });
  assert.deepEqual(normalizeHandle('tg', 't.me/bob_tg'), { handle: 'bob_tg' });
  assert.deepEqual(normalizeHandle('wa', '+91 98765-43210'), { handle: '919876543210' });
  assert.deepEqual(normalizeHandle('ig', '   '), { handle: '' });
});

test('normalizeHandle rejects junk and wrong-platform links', () => {
  assert.ok(normalizeHandle('ig', 'alice smith').error);
  assert.ok(normalizeHandle('ig', 'https://instagram.com/p/abc123').error);
  assert.ok(normalizeHandle('ig', 'https://tiktok.com/@alice').error);
  assert.ok(normalizeHandle('x', 'bob.smith').error);
  assert.ok(normalizeHandle('wa', '12ab').error);
  assert.ok(normalizeHandle('ig', '<script>').error);
});

test('buildPayload includes only switched-on platforms with handles', () => {
  const me = {
    name: 'Alice K',
    handles: { ig: 'alice', sc: 'alice_sc', tt: 'alicetok', wa: '919876543210' },
    enabled: { ig: true, sc: false, wa: true },
  };
  const url = buildPayload(me);
  assert.equal(url, `${SITE_URL}#n=Alice+K&ig=alice&tt=alicetok&wa=919876543210`);
  assert.ok(!url.includes('alice_sc'));
});

test('buildPayload returns null when nothing would be shared', () => {
  assert.equal(buildPayload({ name: 'A', handles: { ig: 'a' }, enabled: { ig: false } }), null);
  assert.equal(buildPayload({}), null);
});

test('payload round-trips through decodeScan', () => {
  const me = { name: 'Zoë 😀', handles: { ig: 'zoe', x: 'zoe_x' }, enabled: {} };
  const url = buildPayload(me);
  assert.match(url, /^[\x21-\x7e]+$/, 'payload is plain ASCII');
  const res = decodeScan(url);
  assert.equal(res.type, 'profile');
  assert.equal(res.name, 'Zoë 😀');
  assert.deepEqual(res.profiles, [{ key: 'ig', handle: 'zoe' }, { key: 'x', handle: 'zoe_x' }]);
});

test('payload for every platform stays small enough for a quick scan', () => {
  const me = {
    name: 'A Fairly Long Display Name Here',
    handles: { ig: 'a'.repeat(30), sc: 'b'.repeat(15), tt: 'c'.repeat(24), x: 'd'.repeat(15), li: 'e'.repeat(40), tg: 'f'.repeat(32), wa: '9'.repeat(15) },
    enabled: {},
  };
  assert.ok(buildPayload(me).length < 300);
});

test('decodeScan recognises the app served from another address', () => {
  const res = decodeScan('http://localhost:8080/#ig=bob', ['http://localhost:8080/']);
  assert.equal(res.type, 'profile');
  assert.equal(decodeScan('http://localhost:8080/index.html#ig=bob', ['http://localhost:8080/']).type, 'profile');
  // Same hash on some other site is just a link.
  assert.equal(decodeScan('https://evil.example/#ig=bob').type, 'url');
});

test('decodeScan reads single-platform profile links', () => {
  assert.deepEqual(decodeScan('https://instagram.com/bob?igsh=xyz'), { type: 'profile', name: '', profiles: [{ key: 'ig', handle: 'bob' }] });
  assert.deepEqual(decodeScan('https://www.snapchat.com/add/bob'), { type: 'profile', name: '', profiles: [{ key: 'sc', handle: 'bob' }] });
  assert.equal(decodeScan('https://instagram.com/p/abc').type, 'url');
});

test('decodeScan keeps other content as link or text', () => {
  assert.deepEqual(decodeScan('https://example.com/menu'), { type: 'url', url: 'https://example.com/menu' });
  assert.deepEqual(decodeScan('javascript:alert(1)'), { type: 'text', text: 'javascript:alert(1)' });
  assert.deepEqual(decodeScan('WIFI:S:home;T:WPA;P:pw;;'), { type: 'text', text: 'WIFI:S:home;T:WPA;P:pw;;' });
});

test('parseProfileHash drops invalid handles', () => {
  assert.equal(parseProfileHash('#ig=bad%20handle'), null);
  assert.deepEqual(parseProfileHash('#ig=ok&x=no.dots'), { name: '', profiles: [{ key: 'ig', handle: 'ok' }] });
});

test('links and display formats', () => {
  assert.equal(profileLink('tt', 'bob'), 'https://tiktok.com/@bob');
  assert.equal(profileLink('wa', '919876543210'), 'https://wa.me/919876543210');
  assert.equal(displayHandle('ig', 'bob'), '@bob');
  assert.equal(displayHandle('li', 'bob'), 'bob');
  assert.equal(displayHandle('wa', '919876543210'), '+919876543210');
});

test('GitHub usernames', () => {
  assert.deepEqual(normalizeHandle('gh', '@octo-cat'), { handle: 'octo-cat' });
  assert.deepEqual(normalizeHandle('gh', 'https://github.com/octocat/'), { handle: 'octocat' });
  assert.ok(normalizeHandle('gh', '-octocat').error);
  assert.ok(normalizeHandle('gh', 'octo--cat').error);
  assert.ok(normalizeHandle('gh', 'https://github.com/settings').error);
  assert.equal(profileLink('gh', 'octocat'), 'https://github.com/octocat');
  assert.deepEqual(decodeScan('https://github.com/octocat'), { type: 'profile', name: '', profiles: [{ key: 'gh', handle: 'octocat' }] });
});

test('Facebook usernames and number-only profiles', () => {
  assert.deepEqual(normalizeHandle('fb', 'alice.kim'), { handle: 'alice.kim' });
  assert.deepEqual(normalizeHandle('fb', 'https://www.facebook.com/alice.kim/'), { handle: 'alice.kim' });
  assert.deepEqual(normalizeHandle('fb', 'https://m.facebook.com/profile.php?id=100012345678'), { handle: '100012345678' });
  assert.deepEqual(normalizeHandle('fb', 'facebook.com/people/Alice-Kim/100012345678/'), { handle: '100012345678' });
  assert.ok(normalizeHandle('fb', 'https://facebook.com/groups/abc').error);
  assert.ok(normalizeHandle('fb', 'alice_kim').error);
  assert.equal(profileLink('fb', 'alice.kim'), 'https://facebook.com/alice.kim');
  assert.equal(profileLink('fb', '100012345678'), 'https://facebook.com/profile.php?id=100012345678');
  assert.deepEqual(decodeScan('https://facebook.com/profile.php?id=42').profiles, [{ key: 'fb', handle: '42' }]);
});

test('Threads usernames', () => {
  assert.deepEqual(normalizeHandle('th', '@alice.k'), { handle: 'alice.k' });
  assert.deepEqual(normalizeHandle('th', 'https://www.threads.net/@alice.k'), { handle: 'alice.k' });
  assert.deepEqual(normalizeHandle('th', 'threads.com/@alice_k'), { handle: 'alice_k' });
  assert.equal(profileLink('th', 'alice.k'), 'https://threads.com/@alice.k');
  assert.equal(displayHandle('th', 'alice.k'), '@alice.k');
  assert.deepEqual(decodeScan('https://www.threads.com/@alice.k').profiles, [{ key: 'th', handle: 'alice.k' }]);
});

test('Bluesky handles', () => {
  assert.deepEqual(normalizeHandle('bs', '@Alice.bsky.social'), { handle: 'alice.bsky.social' });
  assert.deepEqual(normalizeHandle('bs', 'alice'), { handle: 'alice.bsky.social' });
  assert.deepEqual(normalizeHandle('bs', 'alice.com'), { handle: 'alice.com' });
  assert.deepEqual(normalizeHandle('bs', 'https://bsky.app/profile/alice.bsky.social'), { handle: 'alice.bsky.social' });
  assert.ok(normalizeHandle('bs', 'alice..com').error);
  assert.ok(normalizeHandle('bs', 'alice.123').error);
  assert.ok(normalizeHandle('bs', 'https://bsky.app/search').error);
  assert.equal(profileLink('bs', 'alice.bsky.social'), 'https://bsky.app/profile/alice.bsky.social');
  assert.equal(displayHandle('bs', 'alice.com'), '@alice.com');
  const me = { handles: { bs: 'alice.bsky.social', fb: '100012345678', th: 'alice.k' }, enabled: {} };
  assert.deepEqual(decodeScan(buildPayload(me)).profiles.map((p) => p.key), ['fb', 'th', 'bs']);
});
