// Client-safe marketing definitions (no node:crypto). Server tokens in marketing-core.
import { parseStrictNumber, isOnValue } from './validation'; // dec30-next83
export type SegmentId = 'all' | 'new' | 'repeat' | 'vip' | 'no-orders' | 'at-risk' | 'recent-buyers';
export const SEGMENTS: { id: SegmentId; label: string; hint: string }[] = [
  { id: 'all', label: 'All subscribed', hint: 'Every confirmed subscriber' },
  { id: 'new', label: 'New customers', hint: 'Subscribed, exactly 1 paid order' },
  { id: 'repeat', label: 'Repeat customers', hint: 'Subscribed, 2–4 paid orders' },
  { id: 'vip', label: 'VIP', hint: 'Subscribed, 5+ paid orders or 50,000+ spent' },
  { id: 'no-orders', label: 'No orders yet', hint: 'Subscribed customers who never ordered' },
  { id: 'at-risk', label: 'At risk', hint: 'Subscribed, 2+ orders, none in 90 days' },
  { id: 'recent-buyers', label: 'Recent buyers', hint: 'Subscribed, ordered in last 30 days' },
];
export const isSegmentId = (v: unknown): v is SegmentId => SEGMENTS.some(s => s.id === v);

export interface CustomerFacts {
  email: string; paidOrders: number; totalSpent: number; lastOrderAt: Date | string | null;
  blocked?: boolean;
}
const DAY = 86400_000;
/** Paid = not cancelled/refunded/returned — the one definition everywhere. */
export const PAID_EXCLUDED = ['cancelled', 'refunded', 'returned'];

export function inSegment(seg: SegmentId, f: CustomerFacts, now = Date.now()): boolean {
  const last = f.lastOrderAt ? new Date(f.lastOrderAt).getTime() : 0;
  switch (seg) {
    case 'all': return true;
    case 'new': return f.paidOrders === 1;
    case 'repeat': return f.paidOrders >= 2 && f.paidOrders <= 4 && !(f.totalSpent >= 50000);
    case 'vip': return f.paidOrders >= 5 || f.totalSpent >= 50000;
    case 'no-orders': return f.paidOrders === 0;
    case 'at-risk': return f.paidOrders >= 2 && last > 0 && now - last > 90 * DAY;
    case 'recent-buyers': return last > 0 && now - last <= 30 * DAY;
  }
}

/** Segment recipients = confirmed subscribers ∩ segment customers.
 *  'all' needs no customer record; other segments only match subscribers who
 *  are also customers in that segment. Pending/unsubscribed never included
 *  because callers pass only status='subscribed' emails. */
export function segmentRecipients(seg: SegmentId, subscribedEmails: string[], facts: CustomerFacts[], now = Date.now()): string[] {
  const normE = (e: string) => e.toLowerCase().trim().replace(/\.+$/, '');
  // A blocked fact under the dotted spelling must still exclude the
  // plain subscriber (and dotted+plain subscribers dedupe to one mail).
  const byEmail = new Map<string, CustomerFacts>();
  for (const f of facts) { const k = normE(f.email); const prev = byEmail.get(k);
    byEmail.set(k, prev ? { ...prev, ...f, blocked: !!(prev.blocked || f.blocked) } : f); }
  // Seller-blocked customers are out of every campaign audience, even
  // while still subscribed (blocklist beats marketing consent).
  const subs = [...new Set(subscribedEmails.map(normE).filter(e => e.includes('@')))]
    .filter(e => !byEmail.get(e)?.blocked);
  if (seg === 'all') return subs;
  return subs.filter(e => { const f = byEmail.get(e); return !!f && inSegment(seg, f, now); });
}

// ---------- campaign caps ----------------------------------------------------
export interface CapDecision { ok: boolean; error?: string }
/** Refuse, never silently truncate (parity §13 finding 4). */
export function campaignCapCheck(recipients: number, maxRecipients: number, sentToday: number, maxPerDay: number): CapDecision {
  if (recipients <= 0) return { ok: false, error: 'No confirmed subscribers in this audience yet.' };
  if (recipients > maxRecipients)
    return { ok: false, error: `Audience has ${recipients} recipients — over the ${maxRecipients} per-campaign cap. Choose a smaller segment instead of sending a partial blast.` };
  if (sentToday >= maxPerDay)
    return { ok: false, error: `Campaign limit reached (${maxPerDay} per day). Try tomorrow.` };
  return { ok: true };
}

// ---------- automations / flows config ---------------------------------------
export type FlowKey = 'welcome' | 'abandoned' | 'winback' | 'postPurchase';
export interface FlowConfig { enabled: boolean; delayHours: number; subject: string; body: string }
export type MarketingConfig = Record<FlowKey, FlowConfig>;

export const FLOW_DEFS: { key: FlowKey; label: string; hint: string; delayLabel: string; minDelay: number; maxDelay: number }[] = [
  { key: 'welcome', label: 'Welcome email', hint: 'Sent when a subscriber confirms (double opt-in). Uses your Newsletter welcome template.', delayLabel: 'Delay (hours)', minDelay: 0, maxDelay: 0 },
  { key: 'abandoned', label: 'Abandoned checkout recovery', hint: 'Series at 1h, then +24h, then +72h until they order. Needs the Abandoned Cart app on.', delayLabel: 'First email after (hours)', minDelay: 1, maxDelay: 72 },
  { key: 'winback', label: 'Win-back', hint: 'Subscribed customers with no order for a while. At most once per 90 days each.', delayLabel: 'No order for (days)', minDelay: 30, maxDelay: 365 },
  { key: 'postPurchase', label: 'Post-purchase thank-you', hint: 'Thank-you after an order, for subscribed customers. Once per order.', delayLabel: 'After order (hours)', minDelay: 1, maxDelay: 720 },
];

export const DEFAULT_MARKETING: MarketingConfig = {
  welcome: { enabled: true, delayHours: 0, subject: '', body: '' },
  abandoned: { enabled: true, delayHours: 1, subject: '', body: '' },
  winback: { enabled: false, delayHours: 60 * 24, subject: 'We miss you at {{store_name}}', body: 'Hi {{customer_name}},\n\nIt has been a while since your last order at {{store_name}}. Come back and see what is new.' },
  postPurchase: { enabled: false, delayHours: 24, subject: 'Thank you for your order {{order_number}}', body: 'Hi {{customer_name}},\n\nThank you for shopping at {{store_name}}. We hope you love your order {{order_number}}.' },
};

// dec30-next83: Number([])=0/Number(true)=1/Number([1])=1 manufactured
// an early delay (winback mailed at 30d, post-purchase at 1h). Absent
// keeps the default; present-corrupt takes the latest delay (hi), so a
// corrupt config can never mail earlier than the seller's slowest rule.
const clamp = (n: unknown, lo: number, hi: number, fallback: number) => {
  if (n === undefined || n === null || n === '') return fallback;
  const v = parseStrictNumber(n);
  return v !== null ? Math.min(hi, Math.max(lo, Math.round(v))) : hi;
};

/** Parse Store.settings.marketing over defaults; unknown keys dropped,
 *  delays clamped, winback delay stored in hours (UI shows days). */
export function parseMarketingConfig(settingsJson: string | null | undefined): MarketingConfig {
  let saved: any = {};
  // Corrupt/non-object settings must not read as "never configured":
  // defaults re-enabled welcome/abandoned flows the seller had turned
  // off and the cron mailed them. Empty/absent keeps the defaults.
  if (String(settingsJson || '').trim()) {
    let parsed: any; try { parsed = JSON.parse(settingsJson as string); } catch { parsed = null; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const off = {} as MarketingConfig;
      for (const def of FLOW_DEFS) off[def.key] = { ...DEFAULT_MARKETING[def.key], enabled: false };
      return off;
    }
    // Nested corrupt shapes are the same re-enable (next45): a
    // non-object marketing/automations read as {} defaults, and a
    // non-object flow entry (welcome:"off") read as the default-on
    // flow. Present-but-corrupt container = all off; corrupt entry =
    // that flow off. Absent keeps defaults.
    const isObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
    if ((parsed.marketing !== undefined && !isObj(parsed.marketing))
      || (parsed.marketing?.automations !== undefined && !isObj(parsed.marketing.automations))) {
      const off = {} as MarketingConfig;
      for (const def of FLOW_DEFS) off[def.key] = { ...DEFAULT_MARKETING[def.key], enabled: false };
      return off;
    }
    saved = parsed?.marketing?.automations || {};
  }
  const out = {} as MarketingConfig;
  for (const def of FLOW_DEFS) {
    const d = DEFAULT_MARKETING[def.key];
    const entry = saved[def.key];
    const corruptEntry = entry !== undefined
      && (!entry || typeof entry !== 'object' || Array.isArray(entry));
    const s = corruptEntry ? {} : (entry || {});
    const isDays = def.key === 'winback';
    out[def.key] = {
      // Wrong-type enabled ("false"/0/unknown present) is OFF, never
      // the default-on flow cron then mails.
      enabled: corruptEntry ? false
        : typeof s.enabled === 'boolean' ? s.enabled
        : s.enabled === undefined || s.enabled === null || s.enabled === '' ? d.enabled
        : isOnValue(s.enabled),
      delayHours: def.key === 'welcome' ? 0
        : clamp(s.delayHours, isDays ? def.minDelay * 24 : def.minDelay, isDays ? def.maxDelay * 24 : def.maxDelay, d.delayHours),
      // dec30-next83: object/array subject/body mailed as [object Object].
      subject: (typeof s.subject === 'string' ? s.subject : d.subject).slice(0, 200),
      body: (typeof s.body === 'string' ? s.body : d.body).slice(0, 5000),
    };
  }
  return out;
}

export function escapeHtml(s: string): string {
  // dec30-next92: strip XML/HTML-invalid controls + lone surrogates,
  // same as lib/utils escapeHtml (stored names/titles in mail HTML).
  return String(s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffe\uffff]/g, '')
    .replace(/([\ud800-\udbff][\udc00-\udfff])|[\ud800-\udfff]/g, (m, pair) => pair || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
export function fillVars(text: string, vars: Record<string, string>): string {
  // dec30-next78: {{constructor}} read the Object constructor as the value.
  return String(text).replace(/\{\{(\w+)\}\}/g, (_, k) => {
    const v = Object.prototype.hasOwnProperty.call(vars, k) ? vars[k] : '';
    return typeof v === 'string' ? v : '';
  });
}
