import { isPrivateIp } from './private-ip';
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
// dec29-next64: loopback-only left every other non-public host in —
// a product image / section button / email CTA at 192.168.1.1,
// 169.254.169.254, [64:ff9b::a9fe:a9fe] (NAT64 metadata), router.local
// or a bare intranet label made every visitor's browser probe their
// LAN/metadata endpoint from the store domain, and a digital-file
// "delivery" link could strand the buyer on a private address. The
// webhook guard already required a public host; this guard now does
// too (isNonPublicHost below). DNS names that RESOLVE private cannot
// be seen by a pure guard — literal/reserved hosts are the closed set.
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

/** True for every host that is not a public internet host: loopback,
 *  private/link-local/CGNAT/documentation/multicast/reserved IP literals
 *  (incl. mapped/NAT64/6to4 forms embedding one — lib/private-ip, the
 *  SSRF classifier), reserved internal suffixes (.local mDNS, .internal,
 *  .home.arpa, .onion), and bare single-label names (intranet/router),
 *  which only resolve inside a visitor's LAN. A public host always
 *  carries a dot; public IP literals stay allowed. */
export function isNonPublicHost(rawHost: string): boolean {
  const h = String(rawHost || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!h || isLoopbackHost(h)) return true;
  if (h.includes(':') || /^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return isPrivateIp(h);
  if (!h.includes('.')) return true;
  return /\.(local|internal|home\.arpa|onion)$/.test(h);
}

export function isPublicHttpUrl(raw: unknown, opts: { httpsOnly?: boolean } = {}): boolean {
  const v = String(raw ?? '').trim();
  if (!v || /[\s<>"'\\\u0000-\u001f\u007f]/.test(v)) return false;
  try {
    const u = new URL(v);
    if (opts.httpsOnly ? u.protocol !== 'https:' : (u.protocol !== 'https:' && u.protocol !== 'http:')) return false;
    return !!u.hostname && !u.username && !u.password && !isNonPublicHost(u.hostname);
  } catch { return false; }
}

/** mailto:/tel:/sms: contact links, strict shape (dec29-next64). These
 *  were prefix-only checks everywhere, so a nav/section/email link could
 *  carry mailto:shop@x?bcc=victim (silent copy), multi-recipient or
 *  %0A header injection, tel:LETTERS premium shapes, and sms:?&body=
 *  prefilled messages under store trust. One address, subject/body
 *  headers only, no encoded CRLF; phone = digits/+/()-. with an
 *  optional ;ext=, sms carries no prefilled body at all. */
export function isSafeActionLink(raw: unknown): boolean {
  const v = String(raw ?? '').trim();
  if (!v || v.length > 500 || /[\s<>"'\\\u0000-\u001f\u007f]/.test(v) || /%0[ad]/i.test(v)) return false;
  const m = /^(mailto|tel|sms):(.+)$/i.exec(v);
  if (!m) return false;
  const scheme = m[1].toLowerCase(), rest = m[2];
  if (scheme === 'mailto') {
    const [addr, query] = rest.split('?', 2);
    if (!/^[A-Za-z0-9.!#$&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(addr)) return false;
    if (query === undefined) return true;
    if (!query) return false;
    const seen = new Set<string>();
    for (const pair of query.split('&')) {
      const eq = pair.indexOf('=');
      const key = (eq === -1 ? pair : pair.slice(0, eq)).toLowerCase();
      if (key !== 'subject' && key !== 'body') return false;
      if (seen.has(key)) return false;
      seen.add(key);
    }
    return true;
  }
  const phone = scheme === 'tel'
    ? /^\+?[0-9().-]+(?:;ext=[0-9]{1,10})?$/i.test(rest)
    : /^\+?[0-9().-]+$/.test(rest);
  if (!phone) return false;
  const digits = rest.split(';')[0].replace(/\D/g, '').length;
  return digits >= 5 && digits <= 15;
}

/** Same-origin path only: '/shop' yes; '//evil', '/\\evil', '\\/evil' no
 *  (browsers treat backslash as slash, so those are protocol-relative).
 *  dec29-next63: dot segments escaped the store prefix the same way —
 *  '/s/mine/../../dashboard', '/s/mine\\..\\..\\dashboard' (backslash is
 *  a separator to the URL parser) and '/..//evil' (normalises to the
 *  '//evil' path) all passed, so a nav/announcement/section/blog link
 *  could leave the storefront for platform routes under store trust.
 *  Encoded separators/dots (%2f/%5c/%2e) in the PATH are the same smuggle
 *  for proxies/routers that decode before routing; the query/fragment
 *  may still carry them ('/search?next=%2Fshop' stays legit). */
export function isSafeInternalPath(raw: unknown): boolean {
  const v = String(raw ?? '').trim();
  if (!v.startsWith('/')) return false;
  if (/^[/\\]{2}/.test(v)) return false;
  if (/[\s<>"'\\\u0000-\u001f\u007f]/.test(v)) return false;
  const path = v.split(/[?#]/)[0];
  if (/%(2f|5c)/i.test(path)) return false;
  return !path.split('/').some((seg) => /^(?:\.|%2e){1,2}$/i.test(seg));
}

/** The URL itself when it is a public http(s) URL, else ''. */
export function safePublicHttpUrl(raw: unknown, opts: { httpsOnly?: boolean } = {}): string {
  const v = String(raw ?? '').trim();
  return isPublicHttpUrl(v, opts) ? v : '';
}
