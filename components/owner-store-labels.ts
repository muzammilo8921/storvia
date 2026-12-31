// dec31-next131: owner store detail printed internal keys verbatim —
// theme preset "zero"/"luxe" (seller sees Pulse / Dark Luxe), installed
// apps "freeshipping, backinstock" — and a corrupt theme blob (object
// preset/colour) crashed the page as a React child. Display-only:
// stored keys unchanged.
import { THEME_PRESETS } from '@/lib/themes';
import { APP_CATALOG } from '@/lib/apps';
import { panelLabel } from './panel-label';

export function themePresetLabel(v: unknown): string {
  const key = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return THEME_PRESETS.find((p) => p.key === key)?.name
    || panelLabel(v) || 'Custom';
}

export function installedAppLabel(v: unknown): string {
  const key = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return APP_CATALOG.find((a) => a.key === key)?.name
    || panelLabel(v);
}

// Only a real hex colour may paint a pill; anything else is no pill.
export function themeColour(v: unknown): string {
  return typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v.trim())
    ? v.trim() : '';
}

export function storeCategoryLabel(v: unknown): string {
  return panelLabel(v) || 'General';
}
