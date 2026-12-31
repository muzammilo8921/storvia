import { prisma } from './prisma';
import { sendMail } from './mailer';
import { escapeHtml } from './utils';
import { isImpersonatingSenderName, isImpersonatingStoreName } from './slug-guard'; // dec31-next144
import { isPublicHttpUrl, isSafeInternalPath } from './url-guard';
import { sanitizeDisplayName } from './sanitize';
import { isOnValue } from './validation'; // dec30-next83

/**
 * Email templates (Agent 83). Per-store editable transactional templates,
 * persisted as JSON under Store.settings.emailTemplates — no schema migration,
 * so parallel feature work cannot break the build. Defaults ship in code;
 * a store's saved subject/body/enabled/CTA overrides merge over them.
 * Bodies are plain text with {{variables}}; rendering escapes everything,
 * so template text and variable values can never inject HTML.
 */
export type EmailTemplateKey =
  | 'order_confirmation' | 'order_shipped' | 'order_delivered' | 'order_cancelled' | 'order_ready_pickup'
  | 'welcome' | 'newsletter_welcome' | 'staff_invite' | 'back_in_stock'
  | 'order_placed' | 'order_refund' | 'abandoned_cart' | 'trial_reminder' | 'billing' | 'newsletter_alert' | 'otp'
  | 'return_requested' | 'return_approved' | 'return_declined' | 'return_received' | 'refund_issued' | 'store_credit_issued';

export interface EmailTemplate {
  key: EmailTemplateKey; label: string; description: string;
  subject: string; body: string; enabled: boolean;
  ctaLabel: string; ctaUrl: string; variables: string[];
}
export interface EmailTemplateSettings {
  accent: string; fromName: string;
  templates: Partial<Record<EmailTemplateKey, Partial<EmailTemplate>>>;
}

const V = {
  order: ['customer_name', 'order_number', 'order_total', 'payment_method', 'store_name', 'store_url'],
};
export const DEFAULT_TEMPLATES: EmailTemplate[] = [
  { key: 'order_confirmation', label: 'Order confirmation', description: 'Sent automatically when a customer places an order at checkout.',
    subject: 'Order {{order_number}} confirmed - {{store_name}}',
    body: 'Thank you {{customer_name}}!\n\nYour order {{order_number}} at {{store_name}} is confirmed. Total: {{order_total}} ({{payment_method}}).\n\n{{delivery_instructions}}\n\n{{payment_instructions}}\n\nWe will email you again when your order ships or is ready for pickup.',
    enabled: true, ctaLabel: 'Visit store', ctaUrl: '{{store_url}}', variables: [...V.order, 'payment_instructions', 'delivery_instructions'] },
  { key: 'order_shipped', label: 'Order shipped', description: 'Send when an order leaves for delivery.',
    subject: 'Your order {{order_number}} is on its way - {{store_name}}',
    body: 'Hi {{customer_name}},\n\nGood news - order {{order_number}} from {{store_name}} has shipped and is on its way to you.\n\n{{tracking_info}}',
    enabled: true, ctaLabel: 'Visit store', ctaUrl: '{{store_url}}', variables: [...V.order, 'tracking_info'] },
  { key: 'order_ready_pickup', label: 'Ready for pickup', description: 'Sent when a pickup order is marked ready.',
    subject: 'Order {{order_number}} is ready for pickup - {{store_name}}',
    body: 'Hi {{customer_name}},\n\nYour order {{order_number}} from {{store_name}} is ready for pickup.\n\n{{delivery_instructions}}\n\nPlease bring your order number.',
    enabled: true, ctaLabel: 'Visit store', ctaUrl: '{{store_url}}', variables: [...V.order, 'delivery_instructions'] },
  { key: 'order_delivered', label: 'Order delivered', description: 'Send when an order is marked delivered.',
    subject: 'Order {{order_number}} delivered - {{store_name}}',
    body: 'Hi {{customer_name}},\n\nOrder {{order_number}} from {{store_name}} has been delivered. We hope you love it!\n\nThank you for shopping with us.',
    enabled: true, ctaLabel: 'Shop again', ctaUrl: '{{store_url}}', variables: V.order },
  { key: 'order_cancelled', label: 'Order cancelled', description: 'Send when an order is cancelled.',
    subject: 'Order {{order_number}} cancelled - {{store_name}}',
    body: 'Hi {{customer_name}},\n\nYour order {{order_number}} at {{store_name}} has been cancelled. If this was a mistake, please contact us and we will help.',
    enabled: true, ctaLabel: 'Visit store', ctaUrl: '{{store_url}}', variables: V.order },
  { key: 'welcome', label: 'Customer welcome', description: 'Not sent automatically yet (no customer-account signup email). Wording is saved for when it launches.',
    subject: 'Welcome to {{store_name}}',
    body: 'Hi {{customer_name}},\n\nWelcome to {{store_name}}! Thanks for joining us - browse our latest products and offers anytime.',
    enabled: true, ctaLabel: 'Start shopping', ctaUrl: '{{store_url}}', variables: ['customer_name', 'store_name', 'store_url'] },
  { key: 'newsletter_welcome', label: 'Newsletter welcome', description: 'Sent when someone subscribes to the store newsletter.',
    subject: 'You are subscribed - {{store_name}}',
    body: 'Hi {{customer_name}},\n\nThanks for subscribing to {{store_name}}. You will be first to hear about new products and offers.',
    enabled: true, ctaLabel: 'Visit store', ctaUrl: '{{store_url}}', variables: ['customer_name', 'store_name', 'store_url'] },
  { key: 'staff_invite', label: 'Staff invite', description: 'Invite a team member to help run the store.',
    subject: 'You were invited to {{store_name}} on Storvia',
    body: 'Hi,\n\nYou were invited to help run {{store_name}} as {{role}}. Sign up or log in with this email, then open the dashboard.',
    enabled: true, ctaLabel: 'Open Storvia', ctaUrl: '{{store_url}}', variables: ['role', 'store_name', 'store_url'] },
  { key: 'back_in_stock', label: 'Back in stock', description: 'Notify a customer when a product returns.',
    subject: '{{product_title}} is back in stock at {{store_name}}',
    body: 'Hi {{customer_name}},\n\n{{product_title}} is back in stock at {{store_name}}. Grab yours before it sells out again!',
    enabled: true, ctaLabel: 'Shop now', ctaUrl: '{{store_url}}', variables: ['customer_name', 'product_title', 'store_name', 'store_url'] },
  { key: 'order_placed', label: 'Order placed', description: 'Not sent automatically yet — order confirmation covers checkout. Wording saved for later.', subject: 'Order {{order_number}} received - {{store_name}}', body: 'Hi {{customer_name}},\n\nWe received order {{order_number}} at {{store_name}}. Total: {{order_total}}. We will confirm it shortly.', enabled: true, ctaLabel: 'Visit store', ctaUrl: '{{store_url}}', variables: V.order },
  { key: 'order_refund', label: 'Refund', description: 'Sent when a refund is issued.', subject: 'Refund for order {{order_number}} - {{store_name}}', body: 'Hi {{customer_name}},\n\nA refund of {{refund_amount}} for order {{order_number}} at {{store_name}} has been issued.', enabled: true, ctaLabel: 'Visit store', ctaUrl: '{{store_url}}', variables: [...V.order,'refund_amount'] },
  { key: 'abandoned_cart', label: 'Abandoned cart', description: 'Reminder to finish checkout.', subject: 'You left something at {{store_name}}', body: 'Hi {{customer_name}},\n\nYour cart at {{store_name}} is waiting. Complete your order before items sell out.', enabled: true, ctaLabel: 'Complete order', ctaUrl: '{{store_url}}', variables: ['customer_name','store_name','store_url'] },
  { key: 'trial_reminder', label: 'Trial reminder', description: 'Platform reminder wording reference — Storvia sends trial reminders itself; editing this does not change them.', subject: 'Your Storvia free month ends soon', body: 'Hi {{customer_name}},\n\nYour free month for {{store_name}} ends in {{days_left}} days. Choose a plan to keep selling without a break.', enabled: true, ctaLabel: 'Choose plan', ctaUrl: '{{store_url}}', variables: ['customer_name','days_left','store_name','store_url'] },
  { key: 'billing', label: 'Billing / invoice', description: 'Platform billing wording reference — Storvia sends billing mail itself; editing this does not change it.', subject: 'Storvia billing - {{store_name}}', body: 'Hi {{customer_name}},\n\n{{billing_message}}\n\nAmount: {{order_total}}', enabled: true, ctaLabel: 'Open billing', ctaUrl: '{{store_url}}', variables: ['customer_name','billing_message','order_total','store_name','store_url'] },
  { key: 'newsletter_alert', label: 'Newsletter alert (owner)', description: 'Alert to owner on a new subscriber.', subject: 'New subscriber - {{store_name}}', body: 'New newsletter subscriber for {{store_name}}: {{customer_name}}', enabled: true, ctaLabel: 'Open dashboard', ctaUrl: '{{store_url}}', variables: ['customer_name','store_name','store_url'] },
  { key: 'return_requested', label: 'Return requested', description: 'Sent when a customer requests a return.', subject: 'Return {{return_number}} received - {{store_name}}', body: 'Hi {{customer_name}},\n\nWe received your return request {{return_number}} for order {{order_number}}. We will email you once it is reviewed.', enabled: true, ctaLabel: 'Track order', ctaUrl: '{{store_url}}', variables: [...V.order,'return_number'] },
  { key: 'return_approved', label: 'Return approved', description: 'Sent when a return is approved, with instructions.', subject: 'Return {{return_number}} approved - {{store_name}}', body: 'Hi {{customer_name}},\n\nYour return {{return_number}} for order {{order_number}} is approved.\n\n{{return_instructions}}', enabled: true, ctaLabel: 'Track order', ctaUrl: '{{store_url}}', variables: [...V.order,'return_number','return_instructions'] },
  { key: 'return_declined', label: 'Return declined', description: 'Sent when a return request is declined.', subject: 'Return {{return_number}} update - {{store_name}}', body: 'Hi {{customer_name}},\n\nWe could not approve return {{return_number}} for order {{order_number}}.\n\n{{return_instructions}}', enabled: true, ctaLabel: 'Visit store', ctaUrl: '{{store_url}}', variables: [...V.order,'return_number','return_instructions'] },
  { key: 'return_received', label: 'Return received', description: 'Sent when returned items arrive.', subject: 'Return {{return_number}} received - {{store_name}}', body: 'Hi {{customer_name}},\n\nWe received your returned items for order {{order_number}}.\n\n{{return_instructions}}', enabled: true, ctaLabel: 'Track order', ctaUrl: '{{store_url}}', variables: [...V.order,'return_number','return_instructions'] },
  { key: 'refund_issued', label: 'Refund issued', description: 'Sent when refund money is paid out.', subject: 'Refund issued for order {{order_number}} - {{store_name}}', body: 'Hi {{customer_name}},\n\nA refund of {{refund_amount}} for order {{order_number}} has been issued.', enabled: true, ctaLabel: 'Visit store', ctaUrl: '{{store_url}}', variables: [...V.order,'refund_amount'] },
  { key: 'store_credit_issued', label: 'Store credit issued', description: 'Sent with the store-credit code.', subject: 'Your store credit - {{store_name}}', body: 'Hi {{customer_name}},\n\nStore credit of {{refund_amount}} for order {{order_number}} is ready. Use code {{store_credit_code}} at checkout.', enabled: true, ctaLabel: 'Shop now', ctaUrl: '{{store_url}}', variables: [...V.order,'refund_amount','store_credit_code'] },
  { key: 'otp', label: 'OTP code', description: 'Platform code email — wording is fixed for security and is not sent from your store. Editing this changes nothing.', subject: 'Your Storvia code', body: 'Your code is {{code}}. Valid for 10 minutes. Do not share it.', enabled: true, ctaLabel: '', ctaUrl: '', variables: ['code','store_name','store_url'] },
];
export const TEMPLATE_KEYS = DEFAULT_TEMPLATES.map(t => t.key);

export function parseTemplateSettings(settingsJson: string | null | undefined): Required<Omit<EmailTemplateSettings, 'templates'>> & { templates: EmailTemplate[] } {
  // Corrupt-but-present template config (next45): {} defaults
  // re-enabled every template the seller had disabled (order/status/
  // marketing mail sent again). Absent keeps defaults; corrupt blob/
  // container = all templates off, corrupt entry = that template off.
  const isObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
  let settings: any = {};
  let corruptAll = false;
  if (String(settingsJson || '').trim()) {
    try { settings = JSON.parse(settingsJson as string); } catch { settings = null; }
    if (!isObj(settings)) { corruptAll = true; settings = {}; }
  }
  if (settings.emailTemplates !== undefined && !isObj(settings.emailTemplates)) corruptAll = true;
  const saved: EmailTemplateSettings = isObj(settings.emailTemplates)
    ? settings.emailTemplates : { accent: '', fromName: '', templates: {} };
  if ((saved as any).templates !== undefined && !isObj((saved as any).templates)) corruptAll = true;
  const accent = /^#[0-9a-f]{6}$/i.test(saved.accent || '') ? saved.accent : '#4d7c0f';
  const templates = DEFAULT_TEMPLATES.map(d => {
    const entry = isObj((saved as any).templates) ? (saved as any).templates[d.key] : undefined;
    const corruptEntry = entry !== undefined && !isObj(entry);
    const o = isObj(entry) ? entry : {};
    return { ...d,
      subject: typeof o.subject === 'string' && o.subject.trim() ? o.subject.slice(0, 200) : d.subject,
      body: typeof o.body === 'string' && o.body.trim() ? o.body.slice(0, 8000) : d.body,
      enabled: corruptAll || corruptEntry ? false
        : typeof o.enabled === 'boolean' ? o.enabled
        : o.enabled === undefined || o.enabled === null || o.enabled === '' ? d.enabled
        : isOnValue(o.enabled), // dec30-next83: ' TRUE ' read disabled
      ctaLabel: typeof o.ctaLabel === 'string' ? o.ctaLabel.slice(0, 60) : d.ctaLabel,
      ctaUrl: typeof o.ctaUrl === 'string' ? o.ctaUrl.slice(0, 500) : d.ctaUrl,
    };
  });
  // Legacy saved brand names that claim to be Storvia/an official team
  // are dropped at read time, so old rows cannot keep impersonating.
  const savedFrom=sanitizeDisplayName(saved.fromName,80); // legacy bidi/address metachars dropped at read
  return { accent, fromName: isImpersonatingSenderName(savedFrom)?'':savedFrom, templates };
}

export function sampleVars(store: { name: string; slug: string }): Record<string, string> {
  const base = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '');
  return { customer_name: 'Ayesha Khan', order_number: 'ST-1001', order_total: 'Rs 4,500',
    payment_method: 'Cash on Delivery', payment_instructions: '', tracking_info: 'Courier: TCS · Tracking: 1234567890',
    product_title: 'Classic Cotton Kurta', role: 'admin', refund_amount:'Rs 1,000', return_number:'R-ABC123', return_instructions:'Send items to our store address.', store_credit_code:'GIFT-XXXX-XXXX-XXXX', days_left:'3', billing_message:'Your plan payment was received.', code:'123456', store_name: store.name, store_url: `${base}/s/${store.slug}` };
}

const fill = (s: string, vars: Record<string, string>, escape: boolean) =>
  s.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, k) => { const key = String(k).toLowerCase();
    // dec30-next78: {{constructor}} read the Object constructor as the
    // variable value (function text in customer mail / escape crash).
    const raw = Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : '';
    const v = typeof raw === 'string' ? raw : ''; return escape ? escapeHtml(v) : v; });

export function renderTemplate(t: EmailTemplate, rawVars: Record<string, string>, opts: { accent?: string; fromName?: string; storeName?: string } = {}) {
  const accent = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent! : '#4d7c0f';
  // dec31-next144: a legacy impersonating store name must not ride
  // {{store_name}} into subject/body either (brand guard below).
  const vars={...rawVars,
    store_name:isImpersonatingStoreName(rawVars.store_name)?'Store':rawVars.store_name};
  const subject = fill(t.subject, vars, false).replace(/[\r\n]+/g, ' ').trim();
  const textBody = fill(t.body, vars, false).replace(/\n{3,}/g, '\n\n').trim();
  const paras = fill(escapeHtml(t.body), vars, true).split(/\n{2,}/)
    .map(p => p.trim()).filter(Boolean)
    .map(p => `<p style="margin:0 0 14px;line-height:1.6">${p.replace(/\n/g, '<br>')}</p>`).join('');
  const ctaUrlRaw = fill(t.ctaUrl || '', vars, false).trim();
  // Public https or same-site path only: '//evil.example' and '/\\evil'
  // are protocol-relative (off-site), http downgrades the order-email
  // tap, and loopback/userinfo https probes/phishes the recipient.
  const ctaUrl = isPublicHttpUrl(ctaUrlRaw, { httpsOnly: true }) || isSafeInternalPath(ctaUrlRaw) ? ctaUrlRaw : '';
  // Fill the label once and reuse it: the plain-text part previously printed the
  // raw label, so a label like "Track {{order_number}}" shipped with the token
  // (and an empty label shipped as ": <url>").
  const ctaLabel = fill(t.ctaLabel || '', vars, false).trim();
  const cta = ctaLabel && ctaUrl
    ? `<p style="margin:22px 0 6px"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:${accent};color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600">${escapeHtml(ctaLabel)}</a></p>` : '';
  const safeFrom=isImpersonatingSenderName(opts.fromName)?'':sanitizeDisplayName(opts.fromName,80);
  // dec31-next144: brand fallback was the UNGUARDED store name — the
  // sender guard was bypassed by naming the store itself. A dropped
  // impersonating name falls to 'Store', never to 'Storvia' (that
  // would complete the impersonation, not prevent it).
  const safeStore=isImpersonatingStoreName(opts.storeName||vars.store_name)
    ?'':(opts.storeName||vars.store_name||'');
  const brand = escapeHtml(safeFrom || safeStore || 'Store');
  const html = `<div style="font-family:Inter,system-ui,sans-serif;background:#f4f7ec;padding:28px 12px"><div style="max-width:560px;margin:0 auto;background:rgba(255,255,255,.92);border-radius:16px;overflow:hidden;border:1px solid rgba(163,230,53,.45);box-shadow:0 10px 30px rgba(77,124,15,.10)"><div style="background:${accent};color:#fff;padding:20px 26px;font-size:20px;font-weight:700">${brand}</div><div style="padding:26px;color:#111827;font-size:15px">${paras}${cta}</div><div style="padding:14px 26px;border-top:1px solid #eef0f4;color:#9ca3af;font-size:12px">Sent by ${brand} via Storvia</div></div></div>`;
  // A subject made only of unknown/empty variables fills to '' — never send a
  // blank subject line; fall back to the store/brand name.
  return { subject: subject || (safeFrom || safeStore || 'Store'), html,
    text: textBody + (ctaUrl ? `\n\n${ctaLabel ? `${ctaLabel}: ` : ''}${ctaUrl}` : '') };
}

/** Save overrides, preserving every other key already in Store.settings. */
export async function saveTemplateSettings(storeId: string, input: EmailTemplateSettings) {
  const clean: EmailTemplateSettings = {
    accent: /^#[0-9a-f]{6}$/i.test(input.accent || '') ? input.accent : '#4d7c0f',
    fromName: isImpersonatingSenderName(input.fromName)?'':sanitizeDisplayName(input.fromName,80), templates: {},
  };
  for (const d of DEFAULT_TEMPLATES) {
    const o = input.templates?.[d.key]; if (!o) continue;
    clean.templates[d.key] = {
      // dec30-next83: object subject/body/cta persisted [object Object].
      subject: (typeof o.subject === 'string' ? o.subject : d.subject).slice(0, 200), body: (typeof o.body === 'string' ? o.body : d.body).slice(0, 8000),
      // "false"/0 must persist OFF, never resurrect a disabled template.
      enabled: isOnValue(o.enabled), ctaLabel: (typeof o.ctaLabel === 'string' ? o.ctaLabel : '').slice(0, 60), ctaUrl: (typeof o.ctaUrl === 'string' ? o.ctaUrl : '').slice(0, 500),
    };
  }
  // CAS merge: stale-blob write resurrected removed domain/pixel/bank keys.
  const { updateStoreSettingsCas } = await import('./store-settings-cas');
  const r = await updateStoreSettingsCas(storeId, ({ settings }) =>
    ({ settings: { ...settings, emailTemplates: clean }, value: clean }));
  if (!r.ok) throw new Error(r.error);
  return clean;
}

/** Render + send one template for a store. Disabled template = skipped, never silently sent.
 *  Order/status/newsletter templates go through the email outbox (persisted
 *  first, immediate attempt, cron retry with backoff) so a provider failure
 *  no longer loses the email. Pass opts.idempotencyKey when the caller has a
 *  natural event id (order + status) so a repeat call cannot mail twice.
 *  The 'otp' template is reference wording only and is never queued/sent here;
 *  real OTP mail is immediate via sendOtpMail in lib/mailer.ts. */
export async function sendStoreTemplate(
  store: { id: string; name: string; slug: string; settings: string; status?: string },
  key: EmailTemplateKey, to: string, vars: Record<string, string>,
  opts: { idempotencyKey?: string } = {},
) {
  const cfg = parseTemplateSettings(store.settings);
  const t = cfg.templates.find(x => x.key === key);
  const { logEmail } = await import('./store-mail');
  if (!t) return { ok: false as const, skipped: true, error: 'Unknown template' };
  if (!t.enabled) { await logEmail(store.id, key, to, t.subject, 'skipped', 'Template disabled'); return { ok: false as const, skipped: true, error: 'Template disabled' }; }
  const { blockedBySuppression, isMarketingKey } = await import('./notifications-center');
  // Marketing mail never leaves a non-active (suspended/unknown) store,
  // whoever the caller is. Transactional order mail is unaffected.
  if (isMarketingKey(key)
    && (await prisma.store.findUnique({ where: { id: store.id }, select: { status: true } }))?.status !== 'active') {
    await logEmail(store.id, key, to, t.subject, 'suppressed', 'Store not active');
    return { ok: false as const, skipped: true, suppressed: true, error: 'Store not active' };
  }
  const blocked = await blockedBySuppression(store.id, to, key);
  if (blocked) { await logEmail(store.id, key, to, t.subject, 'suppressed', `Suppressed (${blocked.reason})`); return { ok: false as const, skipped: true, suppressed: true, error: `Suppressed (${blocked.reason})` }; }
  const base = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '');
  const rendered = renderTemplate(t, { store_name: store.name, store_url: `${base}/s/${store.slug}`, ...vars },
    { accent: cfg.accent, fromName: cfg.fromName, storeName: store.name });
  try{const r:any=await sendMail(to,rendered.subject,rendered.html,rendered.text,{storeId:store.id,queue:key!=='otp',kind:key,idempotencyKey:opts.idempotencyKey});
   // Honest log: 'queued' means durably in the outbox awaiting retry, not sent.
   const status=r?.dev?'dev':r?.sent?'sent':r?.queued?'queued':'failed';
   await logEmail(store.id,key,to,rendered.subject,status,r?.queued&&!r?.sent?'Queued in email outbox for retry':'');
   return{ok:true as const,skipped:false,dev:!!r?.dev,sent:!!r?.sent,queued:!!r?.queued,duplicate:!!r?.duplicate,subject:rendered.subject};}
  catch(e:any){await logEmail(store.id,key,to,rendered.subject,'failed',e?.message||'');throw e;}
}
