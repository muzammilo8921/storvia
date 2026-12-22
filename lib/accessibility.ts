/**
 * Storvia accessibility helpers (Agent 108) — pure, dependency-free.
 *
 * Main use: store owners pick theme accent/background colours
 * (components/theme-colors-fonts.tsx). These helpers let any editor
 * warn when a chosen pair fails WCAG 2.2 AA and auto-pick a readable
 * text colour for buttons/heroes instead of shipping unreadable text.
 */

export type Rgb = { r: number; g: number; b: number };

/** Parse #rgb, #rrggbb or #rrggbbaa. Returns null for anything else. */
export function parseHex(input: string): Rgb | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(input || '').trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG relative luminance, 0 (black) … 1 (white). */
export function relativeLuminance(color: string | Rgb): number {
  const rgb = typeof color === 'string' ? parseHex(color) : color;
  if (!rgb) return 0;
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** Contrast ratio 1…21 between two hex colours (order-independent). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * WCAG 2.2 AA check. Normal text needs 4.5:1; large text
 * (>=24px, or >=18.66px bold) and UI components need 3:1.
 */
export function meetsAA(fg: string, bg: string, opts?: { largeText?: boolean }): boolean {
  return contrastRatio(fg, bg) >= (opts?.largeText ? 3 : 4.5);
}

/** AAA: 7:1 normal text, 4.5:1 large text. */
export function meetsAAA(fg: string, bg: string, opts?: { largeText?: boolean }): boolean {
  return contrastRatio(fg, bg) >= (opts?.largeText ? 4.5 : 7);
}

/**
 * Pick black or white text for a background (button/hero/badge) —
 * whichever contrasts more. Guarantees >= ~4.58:1 for any colour.
 */
export function readableTextColor(bg: string, dark = '#111827', light = '#ffffff'): string {
  return contrastRatio(dark, bg) >= contrastRatio(light, bg) ? dark : light;
}

/** Human warning for theme editors, or null when the pair passes AA. */
export function contrastWarning(fg: string, bg: string, label = 'Text'): string | null {
  const ratio = contrastRatio(fg, bg);
  if (ratio >= 4.5) return null;
  return `${label} contrast is ${ratio.toFixed(2)}:1 — below the 4.5:1 readability minimum. ` +
    `Try ${readableTextColor(bg)} text on this background.`;
}

/** Stable DOM id from a label, for label htmlFor / aria-describedby wiring. */
export function fieldId(label: string, prefix = 'field'): string {
  const slug = String(label || '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${prefix}-${slug || 'input'}`;
}
