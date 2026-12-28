// Shared guard for seller/customer-supplied URLs shown to shoppers,
// customers or sellers (nav, markdown, custom HTML, email CTAs, tracking
// and return-photo links). Pure + dependency-free so client previews and
// server saves/renders apply the exact same rule.
//
// A public http(s) URL: parses, has a host, carries no userinfo
// (https://trusted@evil.example phishing), and is not loopback — a
// loopback link/image makes every visitor's browser probe their own
// machine from the store domain. The URL parser normalises integer/hex
// IPv4 forms (2130706433, 0x7f.1) to dotted quad before we check; the
// IPv4-mapped IPv6 form ([::ffff:7f00:1]) is checked explicitly.
// Private-LAN hosts stay allowed, matching prior slices' loopback scope.
export function isLoopbackHost(rawHost: string): boolean {
  const h = String(rawHost || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (h === '::1' || h === '::') return true;
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^0\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  // IPv4-mapped/compatible IPv6 loopback or unspecified: ::ffff:7f00:1,
  // ::ffff:0:1, ::127.0.0.1 (parser may keep dotted form).
  const mapped = h.match(/^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mapped) {
    const hi = parseInt(mapped[1], 16);
    if (hi >> 8 === 127 || hi >> 8 === 0) return true;
  }
  if (/^::(?:ffff:)?(?:127|0)\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  return false;
}

export function isPublicHttpUrl(raw: unknown, opts: { httpsOnly?: boolean } = {}): boolean {
  const v = String(raw ?? '').trim();
  if (!v || /[\s<>"'\\\u0000-\u001f\u007f]/.test(v)) return false;
  try {
    const u = new URL(v);
    if (opts.httpsOnly ? u.protocol !== 'https:' : (u.protocol !== 'https:' && u.protocol !== 'http:')) return false;
    return !!u.hostname && !u.username && !u.password && !isLoopbackHost(u.hostname);
  } catch { return false; }
}

/** Same-origin path only: '/shop' yes; '//evil', '/\\evil', '\\/evil' no
 *  (browsers treat backslash as slash, so those are protocol-relative). */
export function isSafeInternalPath(raw: unknown): boolean {
  const v = String(raw ?? '').trim();
  if (!v.startsWith('/')) return false;
  if (/^[/\\]{2}/.test(v)) return false;
  return !/[\s<>"'\u0000-\u001f\u007f]/.test(v);
}

/** The URL itself when it is a public http(s) URL, else ''. */
export function safePublicHttpUrl(raw: unknown, opts: { httpsOnly?: boolean } = {}): string {
  const v = String(raw ?? '').trim();
  return isPublicHttpUrl(v, opts) ? v : '';
}
