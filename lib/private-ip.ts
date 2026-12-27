// Shared SSRF address classification for every outbound connect to a
// seller/owner-supplied host (webhooks, store SMTP, platform site test).
// The per-module regexes this replaces only recognised dotted-quad and
// ::ffff:a.b.c.d forms: a DNS answer in hex mapped form
// (::ffff:7f00:1 = 127.0.0.1), NAT64 (64:ff9b::a9fe:a9fe), 6to4
// (2002:7f00:1::) or Teredo (2001::…) sailed through as "public" and
// the pinned connect then dialled the embedded private address.
// Fail closed: anything unparseable is treated as private.

function parseV4(ip: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const o = m.slice(1).map(Number);
  return o.every(n => n <= 255) ? o : null;
}

function isPrivateV4(o: number[]): boolean {
  const [a, b, c] = o;
  return a === 0 || a === 10 || a === 127
    || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
    || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 192 && b === 0 && (c === 0 || c === 2))
    || (a === 198 && b === 51 && c === 100)
    || (a === 203 && b === 0 && c === 113)
    || a >= 224
    || (a === 192 && b === 31 && c === 196) || (a === 192 && b === 52 && c === 193)
    || (a === 192 && b === 88 && c === 99) || (a === 192 && b === 175 && c === 48)
    || (a === 198 && b === 97 && c === 38);
}

/** Expand an IPv6 literal to its 8 hextets, or null if malformed. */
function parseV6(ip: string): number[] | null {
  let s = ip.toLowerCase().split('%')[0]; // strip zone id
  const tail = /^(.*:)(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(s);
  if (tail) {
    const o = parseV4(tail[2]);
    if (!o) return null;
    s = `${tail[1]}${((o[0] << 8) | o[1]).toString(16)}:${((o[2] << 8) | o[3]).toString(16)}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const parse = (x: string) => x === '' ? [] : x.split(':');
  let groups: string[];
  if (halves.length === 2) {
    const head = parse(halves[0]), rest = parse(halves[1]);
    if (head.length + rest.length > 7) return null;
    groups = [...head, ...Array(8 - head.length - rest.length).fill('0'), ...rest];
  } else {
    groups = parse(s);
    if (groups.length !== 8) return null;
  }
  if (groups.some(g => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map(g => parseInt(g, 16));
}

const embeddedV4 = (hi: number, lo: number) => [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];

/** True for every non-public address: private, loopback, link-local,
 *  CGNAT, documentation/benchmarking, multicast/reserved, and the
 *  transition forms that embed an IPv4 (mapped, NAT64, 6to4) when the
 *  embedded address is non-public. Teredo/discard/ULA are refused
 *  outright — no legitimate webhook/SMTP/site host lives there. */
export function isPrivateIp(raw: string): boolean {
  const ip = String(raw || '').trim().replace(/^\[|\]$/g, '');
  const v4 = parseV4(ip);
  if (v4) return isPrivateV4(v4);
  if (!ip.includes(':')) return true; // not an IP at all: fail closed
  const n = parseV6(ip);
  if (!n) return true;
  const [a, b] = n;
  if (n.every(x => x === 0)) return true; // ::
  if (n.slice(0, 7).every(x => x === 0) && n[7] === 1) return true; // ::1
  // IPv4-mapped ::ffff:x.x.x.x (dotted or hex hextets alike)
  if (n.slice(0, 5).every(x => x === 0) && n[5] === 0xffff)
    return isPrivateV4(embeddedV4(n[6], n[7]));
  // IPv4-compatible / translated leftovers ::a.b.c.d (non-mapped)
  if (n.slice(0, 6).every(x => x === 0))
    return isPrivateV4(embeddedV4(n[6], n[7]));
  // NAT64 well-known 64:ff9b::/96 and local-use 64:ff9b:1::/48
  if (a === 0x64 && b === 0xff9b) {
    if (n[2] === 1) return true;
    return isPrivateV4(embeddedV4(n[6], n[7]));
  }
  // 6to4 2002::/16 embeds the IPv4 in hextets 2-3
  if (a === 0x2002) return isPrivateV4(embeddedV4(n[1], n[2]));
  if (a === 0x2001 && b === 0x0000) return true; // Teredo 2001::/32
  if (a === 0x2001 && b === 0x0db8) return true; // documentation
  if (a === 0x0100 && (b & 0xffc0) === 0) return true; // discard 100::/64
  if ((a & 0xfe00) === 0xfc00) return true; // ULA fc00::/7
  if ((a & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((a & 0xff00) === 0xff00) return true; // multicast ff00::/8
  if (a === 0x2001 && (b & 0xfff0) === 0x0010) return true; // ORCHID (deprecated)
  if (a === 0x2001 && (b & 0xfff0) === 0x0020) return true; // ORCHIDv2
  // Only global unicast 2000::/3 is public; everything else is special.
  return (a & 0xe000) !== 0x2000;
}
