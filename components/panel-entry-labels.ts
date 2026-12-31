// dec31-next133: seller entry surfaces printed internal keys and
// false states — picker/sidebar "Trial plan" (everywhere else the
// free month), "Zero theme" (seller chose Pulse), any non-active
// status assumed "Suspended — not live", an unknown plan presented
// as a real one, owner Orders payment SHOUTING (BANK_TRANSFER).
// Display-only: stored values, filters and saves keep raw keys.
import { panelLabel } from './panel-label';

// Only plans that exist may name themselves; anything else is
// unknown, not an invented tier. Legacy "free" stays Free (no
// expiry implied); "trial" is the free month.
export function sellerPlanLabel(v: unknown): string {
  const key = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return key === 'trial' ? 'Free month'
    : key === 'growth' ? 'Growth'
    : key === 'pro' ? 'Pro'
    : key === 'free' ? 'Free'
    : 'Plan unknown';
}

export function sellerPlanPill(v: unknown): string {
  const label = sellerPlanLabel(v);
  return label === 'Free month' || label === 'Plan unknown'
    ? label : `${label} plan`;
}

// Only "suspended" may claim suspended; other stored states read
// as themselves, blank/corrupt as unknown — never a false alarm.
export function storeStatusLabel(v: unknown): string {
  const key = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return key === 'active' ? 'Store open'
    : key === 'suspended' ? 'Suspended — not live'
    : panelLabel(v) || 'Status unknown';
}

export function orderPaymentLabel(v: unknown): string {
  return panelLabel(v) || '—';
}
