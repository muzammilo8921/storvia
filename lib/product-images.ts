// Product image upload + URL rules (complete100 #031). Pure helpers shared by
// the client field, the upload route and server-side product validation.
// SVG is deliberately rejected for uploads: it can carry script (stored XSS
// when served from our own origin). Remote http(s) image URLs stay allowed.
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const PRODUCT_IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/avif';

export type SniffedImage = { ext: string; mime: string };

/** Identify an image by magic bytes only — never trust filename or declared MIME. */
export function sniffImageType(b: Uint8Array): SniffedImage | null {
  const at = (i: number, ...vals: number[]) => vals.every((v, j) => b[i + j] === v);
  const ascii = (i: number, s: string) => [...s].every((c, j) => b[i + j] === c.charCodeAt(0));
  if (b.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { ext: 'png', mime: 'image/png' };
  if (b.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return { ext: 'jpg', mime: 'image/jpeg' };
  if (b.length >= 6 && (ascii(0, 'GIF87a') || ascii(0, 'GIF89a'))) return { ext: 'gif', mime: 'image/gif' };
  if (b.length >= 12 && ascii(0, 'RIFF') && ascii(8, 'WEBP')) return { ext: 'webp', mime: 'image/webp' };
  if (b.length >= 12 && ascii(4, 'ftyp') && (ascii(8, 'avif') || ascii(8, 'avis'))) return { ext: 'avif', mime: 'image/avif' };
  return null;
}

export const UPLOAD_MIME_BY_EXT: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
};

/**
 * A storable product image value: empty, an http(s) URL, or a same-origin path
 * (uploaded file /api/uploads/… or a /public asset). Blocks javascript:, data:,
 * protocol-relative //host, whitespace/control tricks and over-long values.
 */
export function isValidProductImageUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const v = raw.trim();
  if (v === '') return true;
  if (v.length > 2000 || /[\s<>"'\\\u0000-\u001f]/.test(v)) return false;
  if (v.startsWith('/')) return !v.startsWith('//');
  try {
    const u = new URL(v);
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    const local = h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '::'
      || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h) || /^0\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h);
    // Loopback image URLs make every shopper's browser probe their own
    // machine from the store domain; public http(s) images unchanged.
    return (u.protocol === 'https:' || u.protocol === 'http:') && !!h && !local && !u.username && !u.password;
  } catch { return false; }
}

export function productImageError(raw: unknown): string | null {
  return isValidProductImageUrl(raw)
    ? null
    : 'Image must be an uploaded file, an http(s) image URL, or a path starting with /.';
}
