// Shared, dependency-free email HTML tools (client preview + server send).
// Custom newsletter HTML is always sanitized here before preview AND before
// sending: scripts/frames/forms/event handlers and unsafe URLs never ship.
import {isPublicHttpUrl} from './url-guard';

const BLOCKED_TAGS = ['script','iframe','object','embed','form','input','textarea','select','option','link','meta','base','title','noscript','svg','math','video','audio','source','canvas','frame','frameset','applet','button'];
const ALLOWED_ATTRS = new Set(['href','src','alt','title','width','height','align','valign','bgcolor','color','border','cellpadding','cellspacing','colspan','rowspan','style','class','target','rel','role','aria-label']);

function safeUrl(v: string, isSrc: boolean): string | null {
  const t = v.trim().replace(/[\u0000-\u0020]/g, '');
  if (!t) return null;
  // Public http(s) only: loopback links/images in a mailed newsletter
  // probe each recipient's machine; userinfo hosts phish under a
  // trusted-looking prefix.
  if (/^https?:\/\//i.test(t)) return isPublicHttpUrl(t) ? t : null;
  if (/^(mailto:|tel:)/i.test(t)) return t;
  if (isSrc && /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(t)) return t;
  if (t.startsWith('#') || t.startsWith('{{')) return t;
  return null;
}
function safeStyle(v: string): string {
  return v.split(';').map(d => d.trim()).filter(d => {
    if (!d || /expression|javascript:|vbscript:|-moz-binding|behavior\s*:/i.test(d)) return false;
    const url = d.match(/url\(\s*['"]?([^'")]+)/i);
    if (url && !/^data:image\//i.test(url[1].trim()) && !isPublicHttpUrl(url[1].trim())) return false;
    return true;
  }).join('; ');
}

export function sanitizeEmailHtml(input: string): string {
  let html = String(input || '').slice(0, 120000);
  // Unwrap document shells, keep the body content.
  const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (body) html = body[1];
  html = html.replace(/<!doctype[^>]*>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  for (const tag of BLOCKED_TAGS) {
    html = html.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), '');
    html = html.replace(new RegExp(`<\\/?${tag}\\b[^>]*\\/?>`, 'gi'), '');
  }
  // <style> blocks: keep only if free of imports/expressions (email clients
  // mostly ignore them; inline styles are the reliable path).
  html = html.replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_m, css) =>
    /@import|expression|javascript:|url\(\s*['"]?(?!https?:|data:image\/)/i.test(css) ? '' : `<style>${css}</style>`);
  // Attribute scrubbing on every remaining tag.
  html = html.replace(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi, (_m, tag: string, attrs: string) => {
    const kept: string[] = [];
    const re = /([a-zA-Z-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+)))?/g;
    let a: RegExpExecArray | null;
    while ((a = re.exec(attrs))) {
      const name = a[1].toLowerCase();
      const val = a[2] ?? a[3] ?? a[4] ?? '';
      if (!ALLOWED_ATTRS.has(name) || name.startsWith('on')) continue;
      if (name === 'href' || name === 'src') {
        const u = safeUrl(val, name === 'src');
        if (!u) continue;
        kept.push(`${name}="${u.replace(/"/g, '&quot;')}"`);
      } else if (name === 'style') {
        const s = safeStyle(val); if (s) kept.push(`style="${s.replace(/"/g, '&quot;')}"`);
      } else if (name === 'target') kept.push('target="_blank" rel="noopener noreferrer"');
      else if (name !== 'rel') kept.push(`${name}="${val.replace(/"/g, '&quot;')}"`);
    }
    return `<${tag.toLowerCase()}${kept.length ? ' ' + kept.join(' ') : ''}>`;
  });
  return html.trim();
}

export function htmlToText(html: string): string {
  return sanitizeEmailHtml(html)
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h[1-6]|li|tr|table)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

/** Fill {{name}} {{store}} {{subject}} {{unsubscribe_url}} style variables. */
export function fillEmailVars(html: string, vars: Record<string, string>): string {
  // Values are escaped: filling runs after sanitizing, so an unescaped
  // store/customer name could inject markup into the sent email. URLs
  // survive escaping (& -> &amp; is correct inside href).
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return html.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, k) => esc(vars[k.toLowerCase()] ?? ''));
}

export interface EmailTemplate { id: string; name: string; subject: string; html: string }
const wrap = (inner: string, bg = '#f4f7ec') =>
  `<div style="background:${bg};padding:32px 16px;font-family:Arial,Helvetica,sans-serif"><div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:24px;padding:36px 34px">${inner}</div></div>`;
const btn = (label: string, bg = '#65a30d', color = '#ffffff') =>
  `<p style="margin:26px 0 6px"><a href="{{store_url}}" style="display:inline-block;background:${bg};color:${color};text-decoration:none;font-weight:700;padding:14px 30px;border-radius:999px">${label}</a></p>`;

export const EMAIL_TEMPLATES: EmailTemplate[] = [
  { id: 'clean', name: 'Clean announcement', subject: 'Something new from {{store}}',
    html: wrap(`<p style="margin:0 0 4px;color:#4d7c0f;font-weight:800;letter-spacing:2px;font-size:13px">{{store}}</p><h1 style="margin:0 0 16px;color:#111827;font-size:28px;line-height:1.25">Assalam o Alaikum {{name}},</h1><p style="margin:0 0 16px;line-height:1.65;color:#374151;font-size:16px">Write your news here. Edit any text, colour or button in the HTML — the preview updates live.</p>${btn('Shop now')}`) },
  { id: 'sale', name: 'Sale / offer', subject: 'Sale is live — up to 50% off',
    html: wrap(`<p style="margin:0;text-align:center;color:#dc2626;font-weight:800;letter-spacing:3px;font-size:13px">LIMITED TIME</p><h1 style="margin:8px 0;text-align:center;color:#111827;font-size:40px">SALE IS LIVE</h1><p style="margin:0 0 8px;text-align:center;line-height:1.65;color:#374151;font-size:17px">Up to <b>50% off</b> your favourites, {{name}}. When it is gone, it is gone.</p><div style="text-align:center">${btn('Grab the deal', '#dc2626')}</div>`, '#fef2f2') },
  { id: 'product', name: 'New product', subject: 'Just landed: our newest arrival',
    html: wrap(`<div style="background:linear-gradient(135deg,#ecfccb,#bef264);border-radius:16px;padding:64px 20px;text-align:center;color:#365314;font-weight:800;font-size:20px">Your product photo here</div><h1 style="margin:20px 0 10px;color:#111827;font-size:26px">Just landed</h1><p style="margin:0 0 6px;line-height:1.65;color:#374151;font-size:16px">Meet our newest arrival. Replace the image link above with your product photo.</p><p style="margin:10px 0;color:#4d7c0f;font-weight:800;font-size:20px">Rs 2,999</p>${btn('View product')}`) },
  { id: 'dark', name: 'Dark premium', subject: 'A note from {{store}}',
    html: wrap(`<p style="margin:0 0 4px;color:#a3e635;font-weight:800;letter-spacing:2px;font-size:13px">{{store}}</p><h1 style="margin:0 0 16px;color:#ffffff;font-size:28px;line-height:1.25">Hello {{name}},</h1><p style="margin:0 0 16px;line-height:1.65;color:#d1d5db;font-size:16px">Your message here, on a dark premium canvas.</p>${btn('Explore', '#a3e635', '#1a2e05')}`, '#0b1020').replace('background:#ffffff', 'background:#141a2e') },
  { id: 'welcome', name: 'Welcome', subject: 'Welcome to {{store}}',
    html: wrap(`<h1 style="margin:0 0 14px;color:#111827;font-size:28px">Welcome, {{name}}!</h1><p style="margin:0 0 16px;line-height:1.65;color:#374151;font-size:16px">Thanks for joining {{store}}. You will be first to hear about new arrivals and offers.</p>${btn('Start shopping')}`) },
  { id: 'eid', name: 'Eid greeting', subject: 'Eid Mubarak from {{store}}',
    html: wrap(`<p style="margin:0;text-align:center;color:#b45309;font-weight:800;letter-spacing:3px;font-size:13px">EID MUBARAK</p><h1 style="margin:10px 0;text-align:center;color:#111827;font-size:34px">Chaand Raat Mubarak, {{name}}!</h1><p style="margin:0 0 8px;text-align:center;line-height:1.65;color:#374151;font-size:16px">Celebrate with something special from {{store}} — festive picks are live now.</p><div style="text-align:center">${btn('Shop Eid picks', '#b45309')}</div>`, '#fffbeb') },
  { id: 'thanks', name: 'Thank you', subject: 'Thank you for shopping with {{store}}',
    html: wrap(`<h1 style="margin:0 0 14px;color:#111827;font-size:28px">Thank you, {{name}} 💚</h1><p style="margin:0 0 16px;line-height:1.65;color:#374151;font-size:16px">Your support means everything to {{store}}. Here is a little something for your next order — use code <b>THANKYOU10</b> for 10% off.</p>${btn('Shop again')}`) },
  { id: 'winback', name: 'We miss you', subject: 'We miss you, {{name}}',
    html: wrap(`<h1 style="margin:0 0 14px;color:#111827;font-size:28px">It has been a while, {{name}}</h1><p style="margin:0 0 16px;line-height:1.65;color:#374151;font-size:16px">New arrivals just landed at {{store}} and we saved you a look. Come see what changed.</p>${btn('See what is new')}`) },
  { id: 'blank', name: 'Blank canvas', subject: '',
    html: wrap(`<h1 style="margin:0 0 14px;color:#111827;font-size:26px">Your heading</h1><p style="margin:0;line-height:1.65;color:#374151;font-size:16px">Start designing…</p>`) },
];

export const EMAIL_BLOCKS: { label: string; html: string }[] = [
  { label: 'Heading', html: '<h2 style="margin:20px 0 10px;color:#111827;font-size:22px">Heading</h2>' },
  { label: 'Paragraph', html: '<p style="margin:0 0 16px;line-height:1.65;color:#374151;font-size:16px">Write something…</p>' },
  { label: 'Button', html: btn('Click here') },
  { label: 'Image', html: '<img src="https://placehold.co/600x300/png" alt="" width="600" style="width:100%;border-radius:16px;display:block;margin:16px 0">' },
  { label: 'Divider', html: '<hr style="border:0;border-top:1px solid #e5e7eb;margin:24px 0">' },
  { label: 'Two columns', html: '<table width="100%" cellpadding="0" cellspacing="0"><tr><td width="50%" style="padding-right:8px;line-height:1.6;color:#374151">Left column text</td><td width="50%" style="padding-left:8px;line-height:1.6;color:#374151">Right column text</td></tr></table>' },
  { label: 'Product card', html: '<div style="border:1px solid #e5e7eb;border-radius:16px;padding:16px;margin:16px 0"><div style="background:linear-gradient(135deg,#ecfccb,#bef264);border-radius:12px;padding:44px 16px;text-align:center;color:#365314;font-weight:700">Product photo</div><p style="margin:12px 0 4px;font-weight:700;color:#111827">Product name</p><p style="margin:0;color:#4d7c0f;font-weight:800">Rs 1,999</p></div>' },
];
