// Pure logic shared by the app and the tests: platforms, handle cleanup,
// building the QR payload and making sense of scanned text.

export const SITE_URL = 'https://newmood.github.io/qrit/';

const MAX_NAME = 40;
const MAX_HANDLE = 100;

// `chars` limits what a handle may contain, `url` builds the profile link,
// `fromUrl` pulls a handle out of a pasted or scanned profile link.
// Optional: `prepare` cleans input before checking, `display` formats it for
// showing, `error` replaces the default "not a valid username" message.
export const PLATFORMS = [
  {
    key: 'ig', name: 'Instagram', at: true, chars: /^[A-Za-z0-9._]+$/,
    url: (h) => `https://instagram.com/${h}`,
    fromUrl: singleSegment(['instagram.com'], ['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'direct', 'tv']),
  },
  {
    // A username, or the number from profile.php?id=… for people without one.
    key: 'fb', name: 'Facebook', at: false, chars: /^[A-Za-z0-9.]{1,50}$/,
    url: (h) => (/^[0-9]+$/.test(h) ? `https://facebook.com/profile.php?id=${h}` : `https://facebook.com/${h}`),
    fromUrl: (host, parts, url) => {
      if (!['facebook.com', 'fb.com'].includes(host)) return null;
      if (parts.length === 1 && parts[0] === 'profile.php') return url?.searchParams.get('id') || null;
      if (parts.length === 3 && parts[0] === 'people' && /^[0-9]+$/.test(parts[2])) return parts[2];
      const reserved = ['groups', 'pages', 'events', 'watch', 'marketplace', 'share', 'login', 'help', 'reel', 'gaming', 'friends', 'photo', 'photo.php', 'story.php', 'permalink.php', 'hashtag', 'search', 'settings'];
      return parts.length === 1 && !reserved.includes(parts[0].toLowerCase()) ? parts[0] : null;
    },
  },
  {
    key: 'th', name: 'Threads', at: true, chars: /^[A-Za-z0-9._]+$/,
    url: (h) => `https://threads.com/@${h}`,
    fromUrl: (host, parts) =>
      ['threads.com', 'threads.net'].includes(host) && parts.length === 1 && parts[0].startsWith('@') ? parts[0].slice(1) : null,
  },
  {
    key: 'sc', name: 'Snapchat', at: true, chars: /^[A-Za-z0-9._-]+$/,
    url: (h) => `https://snapchat.com/add/${h}`,
    fromUrl: (host, parts) => {
      if (host !== 'snapchat.com') return null;
      if (parts.length === 2 && parts[0] === 'add') return parts[1];
      if (parts.length === 1 && parts[0].startsWith('@')) return parts[0].slice(1);
      return null;
    },
  },
  {
    key: 'tt', name: 'TikTok', at: true, chars: /^[A-Za-z0-9._]+$/,
    url: (h) => `https://tiktok.com/@${h}`,
    fromUrl: (host, parts) =>
      host === 'tiktok.com' && parts.length === 1 && parts[0].startsWith('@') ? parts[0].slice(1) : null,
  },
  {
    key: 'x', name: 'X', at: true, chars: /^[A-Za-z0-9_]+$/,
    url: (h) => `https://x.com/${h}`,
    fromUrl: singleSegment(['x.com', 'twitter.com'], ['home', 'i', 'search', 'intent', 'share', 'explore', 'settings', 'messages', 'notifications', 'compose']),
  },
  {
    // Bluesky handles are domain names, e.g. alice.bsky.social or alice.com.
    // A bare "alice" is taken to mean alice.bsky.social.
    key: 'bs', name: 'Bluesky', at: true,
    chars: /^(?=.{3,100}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/,
    prepare: (v) => (v.includes('.') ? v : `${v}.bsky.social`).toLowerCase(),
    url: (h) => `https://bsky.app/profile/${h}`,
    fromUrl: (host, parts) => (host === 'bsky.app' && parts.length === 2 && parts[0] === 'profile' ? parts[1] : null),
  },
  {
    key: 'li', name: 'LinkedIn', at: false, chars: /^[A-Za-z0-9_-]+$/,
    url: (h) => `https://linkedin.com/in/${h}`,
    fromUrl: (host, parts) => (host === 'linkedin.com' && parts.length === 2 && parts[0] === 'in' ? parts[1] : null),
  },
  {
    key: 'gh', name: 'GitHub', at: true, chars: /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/,
    url: (h) => `https://github.com/${h}`,
    fromUrl: singleSegment(['github.com'], ['about', 'apps', 'collections', 'contact', 'enterprise', 'events', 'explore', 'features', 'issues', 'login', 'marketplace', 'new', 'notifications', 'orgs', 'pricing', 'pulls', 'search', 'settings', 'signup', 'sponsors', 'topics', 'trending']),
  },
  {
    key: 'tg', name: 'Telegram', at: true, chars: /^[A-Za-z0-9_]+$/,
    url: (h) => `https://t.me/${h}`,
    fromUrl: singleSegment(['t.me', 'telegram.me'], ['joinchat', 's', 'c', 'addstickers', 'addemoji', 'share', 'proxy', 'socks']),
  },
  {
    // Phone numbers only. WhatsApp usernames can need a "username key", which a
    // wa.me link can't carry, so they aren't supported yet.
    key: 'wa', name: 'WhatsApp', at: false, chars: /^[0-9]{6,15}$/, tel: true,
    prepare: (v) => v.replace(/[\s()+.-]/g, ''), // "+44 7700-900 123" -> 447700900123
    display: (h) => `+${h}`,
    error: 'Use the full number with country code, digits only',
    url: (h) => `https://wa.me/${h}`,
    fromUrl: singleSegment(['wa.me'], []),
  },
];

export const PLATFORM_BY_KEY = Object.fromEntries(PLATFORMS.map((p) => [p.key, p]));

function singleSegment(hosts, reserved) {
  return (host, parts) =>
    hosts.includes(host) && parts.length === 1 && !reserved.includes(parts[0].toLowerCase()) ? parts[0] : null;
}

function splitUrl(url) {
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.)/, '');
  const parts = url.pathname.split('/').filter(Boolean).map((s) => {
    try { return decodeURIComponent(s); } catch { return s; }
  });
  return { host, parts };
}

function isValidHandle(platform, handle) {
  return !!handle && handle.length <= MAX_HANDLE && platform.chars.test(handle);
}

/**
 * Cleans what a user typed or pasted into a bare handle.
 * Accepts "@alice", "alice", or a profile link like "https://instagram.com/alice/".
 * Returns { handle } or { error }. An empty input gives { handle: '' }.
 */
export function normalizeHandle(key, input) {
  const platform = PLATFORM_BY_KEY[key];
  if (!platform) return { error: 'Unknown platform' };
  let value = String(input ?? '').trim();
  if (!value) return { handle: '' };

  if (/^(https?:\/\/)?[\w.-]+\.[a-z]{2,}\//i.test(value)) {
    try {
      const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
      const { host, parts } = splitUrl(url);
      const fromLink = platform.fromUrl(host, parts, url);
      if (fromLink == null) return { error: `That doesn't look like a ${platform.name} profile link` };
      value = fromLink;
    } catch {
      return { error: 'Could not read that link' };
    }
  }

  value = value.replace(/^@+/, '');
  if (platform.prepare) value = platform.prepare(value);

  if (!isValidHandle(platform, value)) {
    return { error: platform.error || `That isn't a valid ${platform.name} username` };
  }
  return { handle: value };
}

export function cleanName(name) {
  return String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}

/**
 * Builds the link stored in the QR. Only platforms that have a handle and are
 * switched on are included. Returns null when nothing would be shared.
 * me = { name, handles: { ig: 'alice' }, enabled: { ig: true } }
 */
export function buildPayload(me, base = SITE_URL) {
  const params = new URLSearchParams();
  const name = cleanName(me?.name);
  if (name) params.set('n', name);
  let count = 0;
  for (const p of PLATFORMS) {
    const handle = me?.handles?.[p.key];
    if (!handle || me?.enabled?.[p.key] === false) continue;
    if (!isValidHandle(p, handle)) continue;
    params.set(p.key, handle);
    count++;
  }
  return count ? `${base}#${params.toString()}` : null;
}

/** Reads a qrit profile from the hash part of a link. Invalid entries are dropped. */
export function parseProfileHash(hash) {
  const params = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  const profiles = [];
  for (const p of PLATFORMS) {
    const handle = params.get(p.key);
    if (handle && isValidHandle(p, handle)) profiles.push({ key: p.key, handle });
  }
  if (!profiles.length) return null;
  return { name: cleanName(params.get('n')), profiles };
}

function samePage(url, base) {
  const strip = (u) => (u.origin + u.pathname).replace(/index\.html$/, '').replace(/\/?$/, '/');
  try { return strip(url) === strip(new URL(base)); } catch { return false; }
}

/**
 * Works out what a scanned QR contains.
 *  - { type: 'profile', name, profiles: [{ key, handle }] } for qrit codes and
 *    single-platform profile links (e.g. Instagram's own QR)
 *  - { type: 'url', url } for any other http(s) link
 *  - { type: 'text', text } for everything else
 * `bases` lists the page addresses that count as qrit (the real site plus
 * wherever the app is currently served from).
 */
export function decodeScan(text, bases = [SITE_URL]) {
  const raw = String(text ?? '').trim();
  let url = null;
  try { url = new URL(raw); } catch { /* not a link */ }

  if (url && (url.protocol === 'https:' || url.protocol === 'http:')) {
    if (url.hash && bases.some((b) => samePage(url, b))) {
      const profile = parseProfileHash(url.hash);
      if (profile) return { type: 'profile', ...profile };
    }
    const { host, parts } = splitUrl(url);
    for (const p of PLATFORMS) {
      const handle = p.fromUrl(host, parts, url);
      if (handle && isValidHandle(p, handle)) {
        return { type: 'profile', name: '', profiles: [{ key: p.key, handle }] };
      }
    }
    return { type: 'url', url: url.href };
  }
  return { type: 'text', text: raw };
}

export function profileLink(key, handle) {
  const p = PLATFORM_BY_KEY[key];
  return p ? p.url(encodeURIComponent(handle)) : null;
}

export function displayHandle(key, handle) {
  const p = PLATFORM_BY_KEY[key];
  if (!p) return handle;
  if (p.display) return p.display(handle);
  return p.at ? `@${handle}` : handle;
}
