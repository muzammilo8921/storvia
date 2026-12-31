'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { EMAIL_TEMPLATES, EMAIL_BLOCKS, sanitizeEmailHtml, fillEmailVars } from '@/lib/email-html';
import { useConfirm } from './modal-drawer';
const B44 = { minHeight: 44 } as const;

/**
 * Newsletter design studio: Simple text OR full HTML editor with a live
 * side-by-side preview (sandboxed iframe), starter templates, insert blocks
 * and variables. Used by the owner campaigns page and seller newsletter.
 */
export function EmailBuilder({ body, setBody, html, setHtml, subject, setSubject, storeName, brand }:
  { body: string; setBody: (v: string) => void; html: string; setHtml: (v: string) => void;
    subject: string; setSubject?: (v: string) => void; storeName?: string; brand?: string }) {
  const confirmDialog = useConfirm();
  const [mode, setMode] = useState<'simple' | 'html'>(html ? 'html' : 'simple');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const ta = useRef<HTMLTextAreaElement>(null);
  const cursor = useRef<{s:number;e:number}|null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  // The parent swaps form.html when another campaign is opened for editing;
  // mode must follow it, or the editor shows Simple while Send ships the
  // loaded HTML design. Track our own writes so typing doesn't flip tabs.
  const ownHtml = useRef(html);
  const setHtmlTracked = (v: string) => { ownHtml.current = v; setHtml(v); };
  const bodyRef = useRef(body); bodyRef.current = body;
  const subjectRef = useRef(subject); subjectRef.current = subject;
  const confirmLock = useRef(false); // double-tap must not queue a 2nd confirm
  useEffect(() => {
    if (html !== ownHtml.current) { ownHtml.current = html; cursor.current = null; setMode(html.trim() ? 'html' : 'simple'); }
  }, [html]);

  const preview = useMemo(() => {
    const vars = { name: 'Ahmed', store: storeName || brand || 'Storvia', subject: subject || 'Your subject',
      store_url: '#', unsubscribe_url: '#' };
    const foot = `<div style="font-family:Arial,sans-serif;text-align:center;padding:18px 16px;color:#8a937b;font-size:12px">You are receiving this because you subscribed. <a href="#" style="color:#8a937b">Unsubscribe</a></div>`;
    if (mode === 'html' && html.trim())
      return `<!doctype html><html><body style="margin:0">${fillEmailVars(sanitizeEmailHtml(html), vars)}${foot}</body></html>`;
    const paras = (body || 'Your message will appear here…').split(/\n{2,}/)
      .map(p => `<p style="margin:0 0 16px;line-height:1.65;color:#374151;font-size:16px">${p.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\n/g,'<br>')}</p>`).join('');
    return `<!doctype html><html><body style="margin:0;background:#f4f7ec;padding:24px 12px;font-family:Arial,sans-serif"><div style="max-width:600px;margin:auto;background:#fff;border-radius:24px;padding:32px 30px"><p style="margin:0 0 4px;color:#4d7c0f;font-weight:800;letter-spacing:2px;font-size:12px">${(brand || storeName || 'STORVIA').toUpperCase().replace(/&/g,'&amp;').replace(/</g,'&lt;')}</p><h1 style="margin:0 0 16px;font-size:25px;color:#111827">${(subject || 'Your subject line').replace(/&/g,'&amp;').replace(/</g,'&lt;')}</h1>${paras}</div>${foot}</body></html>`;
  }, [mode, html, body, subject, storeName, brand]);

  // Cursor the seller actually placed in the HTML box. Without it,
  // selectionStart reads 0 on a never-focused textarea, so the first
  // Insert-block tap dropped the block at the very top of the design
  // (next83 probe) instead of appending where new blocks belong.
  function insert(snippet: string) {
    const el = ta.current;
    const base = ownHtml.current; // prop is stale on a same-tick second insert
    if (!el || !cursor.current) { setHtmlTracked(base ? base + '\n' + snippet : snippet);
      cursor.current = {s: base.length + 1 + snippet.length, e: base.length + 1 + snippet.length}; return; }
    const s = Math.min(cursor.current.s, base.length), e = Math.min(cursor.current.e, base.length);
    const next = base.slice(0, s) + snippet + base.slice(e);
    setHtmlTracked(next);
    cursor.current = {s: s + snippet.length, e: s + snippet.length};
    requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = s + snippet.length; });
  }
  // {{nmae}} in the design filled to blank when sent, and {{name}} in
  // simple text went out exactly as typed — neither warned (next94).
  const htmlUnknown = [...new Set([...html.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)]
    .map(m => m[1].toLowerCase()))]
    .filter(v => !['name', 'store', 'subject', 'store_url', 'unsubscribe_url'].includes(v));
  const simpleVars = [...new Set([...body.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)]
    .map(m => m[1].toLowerCase()))];
  const varWarn = mode === 'html' && htmlUnknown.length
    ? `Unknown variable ${htmlUnknown.map(v => `{{${v}}}`).join(', ')} — it will appear blank when sent. Use the variable buttons above.`
    : mode === 'simple' && simpleVars.length
    ? `Variable ${simpleVars.map(v => `{{${v}}}`).join(', ')} will be sent exactly as typed — variables only fill in the HTML editor.`
    : '';
  const tab = (m: 'simple' | 'html', label: string) =>
    <button type="button" className={mode === m ? 'btn small' : 'btn secondary small'} style={B44} aria-pressed={mode === m}
      onClick={async () => {
        if (m === mode || confirmLock.current) return;
        confirmLock.current = true;
        try {
        // Switching to Simple discards the HTML design (the server prefers
        // HTML when present) — never do that silently, and never with the
        // browser's native popup.
        const snapshot = ownHtml.current;
        if (m === 'simple' && snapshot.trim()) {
          if (!await confirmDialog({ title: 'Switch to Simple text?', description: 'Your HTML design will be discarded. The simple text message stays.', confirmLabel: 'Discard design', cancelLabel: 'Keep design', danger: true })) return;
          // Typed while the dialog was up: that newer design was never
          // part of the discard the seller confirmed — keep it.
          if (ownHtml.current !== snapshot) return;
        }
        setMode(m);
        if (m === 'simple') setHtmlTracked('');
        else if (!ownHtml.current.trim()) setHtmlTracked(bodyRef.current.trim()
          // Typed simple text must survive the switch: seeding a
          // starter template hid the message and Send would ship
          // the template instead of what was written.
          ? bodyRef.current.split(/\n{2,}/).map(p => `<p style="margin:0 0 16px;line-height:1.65;color:#374151;font-size:16px">${p.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\n/g,'<br>')}</p>`).join('\n')
          : EMAIL_TEMPLATES[0].html);
        } finally { confirmLock.current = false; }
      }}>{label}</button>;

  return <div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '14px 0 10px' }}>
      <b>Design</b>{tab('simple', 'Simple text')}{tab('html', 'HTML editor')}
      <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
        <button type="button" className={device === 'desktop' ? 'btn small' : 'btn secondary small'} style={B44} aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')}>Desktop</button>
        <button type="button" className={device === 'mobile' ? 'btn small' : 'btn secondary small'} style={B44} aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')}>Mobile</button>
      </span>
    </div>

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(300px,100%),1fr))', gap: 16, alignItems: 'start' }}>
      <div>
        {mode === 'simple' ? <>
          <label htmlFor={`email-body-${uid}`}>Message</label>
          <textarea id={`email-body-${uid}`} className="input" rows={10} value={body} onChange={e => setBody(e.target.value)}
            placeholder={'Assalam o Alaikum,\n\nWrite your update here. Blank lines make new paragraphs.'} />
        </> : <>
          <label id={`email-template-label-${uid}`}>Start from a template</label>
          <div role="group" aria-labelledby={`email-template-label-${uid}`} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0 12px' }}>
            {EMAIL_TEMPLATES.map(t => <button key={t.id} type="button" className="btn secondary small" style={B44}
              onClick={async () => {
                if (confirmLock.current) return;
                confirmLock.current = true;
                try {
                // A template replaces the whole design — never silently.
                const snapshot = ownHtml.current;
                if (snapshot.trim() && snapshot !== t.html) {
                  if (!await confirmDialog({ title: `Start from “${t.name}”?`, description: 'Your current HTML design will be replaced.', confirmLabel: 'Replace design', cancelLabel: 'Keep mine', danger: true })) return;
                  if (ownHtml.current !== snapshot) return; // newer typing wins
                }
                setHtmlTracked(t.html); if (t.subject && setSubject && !subjectRef.current.trim()) setSubject(t.subject);
                } finally { confirmLock.current = false; }
              }}>{t.name}</button>)}
          </div>
          <label id={`email-block-label-${uid}`}>Insert block</label>
          <div role="group" aria-labelledby={`email-block-label-${uid}`} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0 12px' }}>
            {EMAIL_BLOCKS.map(b => <button key={b.label} type="button" className="btn secondary small" style={B44} onClick={() => insert(b.html)}>{b.label}</button>)}
            {['{{name}}', '{{store}}', '{{store_url}}', '{{unsubscribe_url}}'].map(v =>
              <button key={v} type="button" className="btn secondary small" style={B44} onClick={() => insert(v)}>{v}</button>)}
          </div>
          <label htmlFor={`email-html-${uid}`}>HTML</label>
          <textarea ref={ta} id={`email-html-${uid}`} className="input" rows={16} value={html} spellCheck={false}
            onChange={e => { setHtmlTracked(e.target.value);
              cursor.current = {s: e.target.selectionStart ?? e.target.value.length, e: e.target.selectionEnd ?? e.target.value.length}; }}
            onSelect={e => { const el = e.currentTarget;
              cursor.current = {s: el.selectionStart ?? 0, e: el.selectionEnd ?? 0}; }}
            style={{ fontFamily: 'ui-monospace,Menlo,Consolas,monospace', fontSize: 13, lineHeight: 1.5 }}
            placeholder="<div style=&quot;...&quot;>Your email HTML</div>" />
          <p className="muted" style={{ fontSize: 13 }}>Unsafe code is removed before sending. Unsubscribe footer is added automatically.</p>
        </>}
        {varWarn && <p role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13.5,margin:'8px 0 0'}}>{varWarn}</p>}
      </div>

      <div>
        <label id={`email-preview-label-${uid}`}>Live preview <span className="muted" style={{fontWeight:400}}>(sample name — each reader sees their own)</span></label>
        <div role="group" aria-labelledby={`email-preview-label-${uid}`} style={{ marginTop: 6, background: '#e8eedd', borderRadius: 18, padding: 12, display: 'flex', justifyContent: 'center' }}>
          <iframe title="Email preview" sandbox="" srcDoc={preview}
            style={{ width: device === 'mobile' ? 375 : '100%', maxWidth: '100%', height: 560, border: 0, borderRadius: 14, background: '#fff', transition: 'width .25s ease' }} />
        </div>
      </div>
    </div>
  </div>;
}
