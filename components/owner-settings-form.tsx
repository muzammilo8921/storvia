'use client';
import {useEffect, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import type {PlatformSettings} from '@/lib/owner-settings';
import {useConfirm} from './modal-drawer';
import {SaveStatus} from './save-status';
import styles from './owner-settings-form.module.css';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';

function Toggle({value, onChange, onLabel, offLabel, ariaLabel, disabled}: {
  value: string; onChange: (v: string) => void; onLabel: string; offLabel: string; ariaLabel: string; disabled?: boolean;
}) {
  return (
    <div className={styles.toggle} role="radiogroup" aria-label={ariaLabel}>
      {[['on', onLabel], ['off', offLabel]].map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} disabled={disabled}
          onClick={() => onChange(v)}
          className={`${styles.toggleBtn} ${value === v ? styles.toggleOn : ''}`}>{text}</button>
      ))}
    </div>
  );
}

const Count = ({value, max}: {value: string; max: number}) =>
  <span className={styles.count} aria-hidden="true">{value.length}/{max}</span>;

// Corrupt initial/echo (object siteName, null email, maintenance
// "FALSE") crashed Settings on .trim()/.length or showed a wrong
// toggle state; only exact 'on' is on, text fields text-only (next71).
function normSettings(x: any): PlatformSettings {
  const s = (v: any) => typeof v === 'string' ? v : '';
  return { siteName: s(x?.siteName), supportEmail: s(x?.supportEmail),
    maintenance: x?.maintenance === 'on' ? 'on' : 'off',
    maintenanceMessage: s(x?.maintenanceMessage),
    signupOpen: x?.signupOpen === 'on' ? 'on' : 'off',
    announcementBar: s(x?.announcementBar) };
}
export function OwnerSettingsForm({initial: rawInitial}: {initial: PlatformSettings}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [initial] = useState<PlatformSettings>(() => normSettings(rawInitial));
  const [v, setV] = useState<PlatformSettings>(initial);
  const [saved, setSaved] = useState<PlatformSettings>(initial);
  const [err, setErr] = useState('');
  const [fieldErr, setFieldErr] = useState<Record<string,string>>({}); const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(v) !== JSON.stringify(saved);
  // Warn before leaving with unsaved changes (tab close / reload / external nav).
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  // beforeunload never fires for in-app (Next.js) navigation, so clicking a
  // sidebar link used to discard edits silently. Intercept same-origin link
  // clicks in the capture phase (before Next's handler) and ask first.
  const leaving = useRef(false);
  useEffect(() => {
    if (!dirty) return;
    const onClick = async (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      let url: URL;
      try { url = new URL(a.href); } catch { return; }
      if (url.origin !== window.location.origin) return; // external: beforeunload covers it
      if (url.pathname === window.location.pathname && url.search === window.location.search) return; // hash-only
      e.preventDefault(); e.stopPropagation();
      if (leaving.current) return; // dialog already open
      leaving.current = true;
      try {
        if (await confirm({title: 'Leave without saving?', danger: true,
          description: 'You have unsaved platform settings. Leaving this page will discard them.',
          confirmLabel: 'Discard and leave', cancelLabel: 'Stay and keep editing'})) {
          router.push(url.pathname + url.search + url.hash);
        }
      } finally { leaving.current = false; }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty, confirm, router]);
  const set = (k: keyof PlatformSettings) => (val: string) => { setErr(''); setFieldErr(f=>({...f,[k]:''})); setV(prev => ({...prev, [k]: val})); };
  // Same-tick double submit queued a second maintenance confirm and
  // saved twice; busy was only set after the confirms.
  const submitLock = useRef(false);
  const vRef = useRef(v); vRef.current = v;
  const fe=(k:string)=>fieldErr[k]?<p id={`os-${k}-err`} role="alert" style={{margin:'6px 0 0',color:'#b91c1c',fontWeight:650,fontSize:13}}>{fieldErr[k]}</p>:null;

  return (
    <form className={styles.form} aria-busy={busy} noValidate onSubmit={async e => {
      e.preventDefault(); if (submitLock.current) return; setErr('');
      if (!v.siteName.trim()) { setFieldErr({siteName:'Site name cannot be blank — type a name, then save.'}); document.getElementById('os-site')?.focus(); return; }
      if (v.supportEmail.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.supportEmail.trim())) { setFieldErr({supportEmail:'Support email looks incomplete — check it, or leave it blank.'}); document.getElementById('os-support')?.focus(); return; }
      submitLock.current = true;
      const sent = v;
      // Glass confirm dialogs (ModalProvider) instead of native window.confirm.
      if (sent.maintenance === 'on' && saved.maintenance !== 'on' &&
          !await confirm({title: 'Turn maintenance mode ON?', danger: true,
            description: 'Visitors will see the maintenance message instead of the site until you turn it off.',
            confirmLabel: 'Turn maintenance on', cancelLabel: 'Keep site live'})) { submitLock.current = false; return; }
      if (sent.signupOpen === 'off' && saved.signupOpen !== 'off' &&
          !await confirm({title: 'Close new signups?', danger: true,
            description: 'New users will not be able to create an account until you reopen signups. Existing users can still log in.',
            confirmLabel: 'Close signups', cancelLabel: 'Keep signups open'})) { submitLock.current = false; return; }
      setBusy(true);
      try {
        const r = await fetch('/api/owner/settings', {
          method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({settings: sent}),
        });
        const d = await r.json().catch(() => ({}));
        // ok:'false' + settings echo read as Saved (next71).
        // Echo identity (next84): a ghost settings echo (other site
        // name/email, maintenance on) was adopted as Saved and ate
        // the typing. Echo must be what was sent, server-trimmed.
        const echoOk=d?.settings&&typeof d.settings==='object'
          &&['siteName','supportEmail','maintenanceMessage','announcementBar']
            .every(k=>d.settings[k]===sent[k as keyof PlatformSettings].trim())
          &&d.settings.maintenance===sent.maintenance
          &&d.settings.signupOpen===sent.signupOpen;
        if (!r.ok || d?.ok !== true || !echoOk) {
          setErr(r.ok ? 'Save could not be confirmed — your typing is kept and not saved yet. Try again.'
            : humanError({status:r.status,server:typeof d?.error==='string'?d.error:undefined,permissionFrom:'an owner account'})); return; }
        const echo = normSettings(d.settings);
        setSaved(echo);
        // Typing during the confirm/save was overwritten and called Saved.
        if (JSON.stringify(vRef.current) === JSON.stringify(sent)) setV(echo);
        else setErr('Saved — newer edits are not saved yet.');
        router.refresh(); // SaveStatus says Saved, once
      } catch { setErr(NETWORK_ERROR()); }
      finally { submitLock.current = false; setBusy(false); }
    }}>
      <label className={styles.label} htmlFor="os-site">Site name <Count value={v.siteName} max={60} /></label>
      <input id="os-site" className={styles.input} value={v.siteName} maxLength={60}
        onChange={e => set('siteName')(e.target.value)} required disabled={busy} aria-invalid={!!fieldErr.siteName} aria-describedby={fieldErr.siteName?'os-siteName-err':undefined} />{fe('siteName')}

      <label className={styles.label} htmlFor="os-support">Support email</label>
      {!v.supportEmail.trim() && <p className="muted" role="status" style={{margin:'0 0 6px',fontSize:13}}>
        Blank — people who cannot log in see no support email on the Support page.</p>}
      <input id="os-support" className={styles.input} type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={v.supportEmail}
        placeholder="support@example.com" autoComplete="off" /* dec30-next101: public support address, not personal autofill */
        onChange={e => set('supportEmail')(e.target.value)} disabled={busy} aria-invalid={!!fieldErr.supportEmail} aria-describedby={fieldErr.supportEmail?'os-supportEmail-err':undefined} />{fe('supportEmail')}

      <span className={styles.label} id="os-maint-label">Maintenance mode</span>
      <Toggle value={v.maintenance} onChange={set('maintenance')} ariaLabel="Maintenance mode"
        onLabel="On — site paused" offLabel="Off — site live" disabled={busy} />
      <div className={`${styles.expand} ${v.maintenance === 'on' ? styles.expandOpen : ''}`}
        aria-hidden={v.maintenance !== 'on'}>
        <div className={styles.expandInner}>
          <label className={styles.label} htmlFor="os-maint-msg">
            Maintenance message shown to visitors <Count value={v.maintenanceMessage} max={300} /></label>
          <textarea id="os-maint-msg" className={styles.input} rows={2} maxLength={300}
            tabIndex={v.maintenance === 'on' ? 0 : -1} value={v.maintenanceMessage}
            onChange={e => set('maintenanceMessage')(e.target.value)} disabled={busy} />
        </div>
      </div>

      <span className={styles.label}>New signups</span>
      <Toggle value={v.signupOpen} onChange={set('signupOpen')} ariaLabel="New signups"
        onLabel="Open" offLabel="Closed" disabled={busy} />

      <label className={styles.label} htmlFor="os-announce">
        Platform announcement bar (blank = hidden) <Count value={v.announcementBar} max={300} /></label>
      <input id="os-announce" className={styles.input} value={v.announcementBar} maxLength={300}
        placeholder="e.g. New themes are live!" onChange={e => set('announcementBar')(e.target.value)} disabled={busy} />

      <div className={styles.preview} aria-live="polite">
        <div className={styles.previewTitle}>{dirty ? 'Preview of your unsaved changes — visitors still see the saved version' : 'Live preview — what visitors see now'}</div>
        {v.announcementBar.trim()
          ? <div className={styles.announceBar}>{v.announcementBar}</div>
          : <div className={styles.previewEmpty}>No announcement bar (hidden).</div>}
        {v.maintenance === 'on' && (
          <div className={styles.maintenanceNote}>
            ⚠ {v.maintenanceMessage.trim() || 'Maintenance mode is on (no message set).'}
          </div>)}
      </div>

      {err && <div className="error" role="alert">{err}</div>}
      <div className={styles.bar}>
        <button className={styles.save} disabled={busy || !dirty}>
          {busy ? 'Saving…' : 'Save settings'}
        </button>
        {dirty && !busy && <button type="button" className={styles.discard}
            onClick={async () => { if (submitLock.current) return; submitLock.current = true;
              const ok = await confirm({title:'Discard your unsaved settings?',danger:true,
              description:'What you typed here has not been saved and will be lost.',
              confirmLabel:'Discard',cancelLabel:'Keep editing'})
              .finally(() => { submitLock.current = false; });
              if (ok) { setV(saved); setErr(''); document.getElementById('os-site')?.focus(); } }}>Discard changes</button>}
        <SaveStatus busy={busy} dirty={dirty} />
        <span className={styles.dirty}>Save = live on the site</span>
      </div>
    </form>
  );
}
