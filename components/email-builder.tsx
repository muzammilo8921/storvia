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
    if (html !== ownHtml.current) { ownHtml.current = html; setMode(html.trim() ? 'html' : 'simple'); }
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

  function insert(snippet: string) {
    const el = ta.current;
    const base = ownHtml.current; // prop is stale on a same-tick second insert
    if (!el) { setHtmlTracked(base + '\n' + snippet); return; }
    const s = Math.min(el.selectionStart ?? base.length, base.length), e = Math.min(el.selectionEnd ?? base.length, base.length);
    const next = base.slice(0, s) + snippet + base.slice(e);
    setHtmlTracked(next);
    requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = s + snippet.length; });
  }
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
          <label>Start from a template</label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0 12px' }}>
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
          <label>Insert block</label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0 12px' }}>
            {EMAIL_BLOCKS.map(b => <button key={b.label} type="button" className="btn secondary small" style={B44} onClick={() => insert(b.html)}>{b.label}</button>)}
            {['{{name}}', '{{store}}', '{{store_url}}', '{{unsubscribe_url}}'].map(v =>
              <button key={v} type="button" className="btn secondary small" style={B44} onClick={() => insert(v)}>{v}</button>)}
          </div>
          <label htmlFor={`email-html-${uid}`}>HTML</label>
          <textarea ref={ta} id={`email-html-${uid}`} className="input" rows={16} value={html} onChange={e => setHtmlTracked(e.target.value)} spellCheck={false}
            style={{ fontFamily: 'ui-monospace,Menlo,Consolas,monospace', fontSize: 13, lineHeight: 1.5 }}
            placeholder="<div style=&quot;...&quot;>Your email HTML</div>" />
          <p className="muted" style={{ fontSize: 13 }}>Unsafe code is removed before sending. Unsubscribe footer is added automatically.</p>
        </>}
      </div>

      <div>
        <label>Live preview <span className="muted" style={{fontWeight:400}}>(sample name — each reader sees their own)</span></label>
        <div style={{ marginTop: 6, background: '#e8eedd', borderRadius: 18, padding: 12, display: 'flex', justifyContent: 'center' }}>
          <iframe title="Email preview" sandbox="" srcDoc={preview}
            style={{ width: device === 'mobile' ? 375 : '100%', maxWidth: '100%', height: 560, border: 0, borderRadius: 14, background: '#fff', transition: 'width .25s ease' }} />
        </div>
      </div>
    </div>
  </div>;
}
