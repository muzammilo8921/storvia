'use client';
import {useState} from 'react';
import styles from './login-password-field.module.css';

/**
 * Login password field with show/hide + Caps Lock warning (improve100 r4-071).
 *
 * The login form was a plain masked input: a typo or an accidentally-on
 * Caps Lock meant a failed login with only a generic server error to go on,
 * and no way to check what was actually typed. This field keeps every
 * attribute the old input had (id, .input glass class, required,
 * autoComplete="current-password" so password managers still fill it) and
 * adds:
 *  - a Show/Hide pill inside the field (type=button, aria-pressed,
 *    aria-controls; mousedown is prevented so clicking it never steals
 *    focus or moves the caret out of the password);
 *  - a live "Caps Lock is on" hint, read from the keyboard event's
 *    modifier state on key down/up and cleared on blur, wired to the
 *    input with aria-describedby while it is showing;
 *  - autoCapitalize/autoCorrect/spellCheck off, so revealing the password
 *    on a phone can never autocapitalise or "correct" it.
 * The label lives here too (same htmlFor/text) because the wrapper div
 * would otherwise break login-white.css's `label:has(+ .input:focus)`
 * warming rule; the module CSS reproduces that warming via :focus-within.
 * Value/onChange are controlled by LoginForm exactly as before — no
 * submit, validation or auth behaviour changes.
 */
export function LoginPasswordField({value,onChange,id='login-password',label='Password',autoComplete='current-password',name,describedBy,onBlur,ariaInvalid}:{
 value:string;onChange:(value:string)=>void;id?:string;label?:string;
 autoComplete?:string;name?:string;describedBy?:string;onBlur?:()=>void;ariaInvalid?:boolean}){
 const [show,setShow]=useState(false);
 const [caps,setCaps]=useState(false);
 function trackCaps(e:React.KeyboardEvent<HTMLInputElement>){
  if(typeof e.getModifierState==='function')setCaps(e.getModifierState('CapsLock'));
 }
 return <div className={styles.wrap}>
  <label className={styles.label} htmlFor={id}>{label}</label>
  <div className={styles.fieldWrap}>
   <input
    id={id}
    name={name}
    className="input"
    style={{paddingRight:84}}
    type={show?'text':'password'}
    required
    autoComplete={autoComplete}
    placeholder="Password"
    autoCapitalize="none"
    autoCorrect="off"
    spellCheck={false}
    aria-invalid={ariaInvalid||undefined}
    aria-describedby={[caps?`${id}-caps-hint`:null,describedBy].filter(Boolean).join(' ')||undefined}
    value={value}
    onChange={e=>onChange(e.target.value)}
    onKeyDown={trackCaps}
    onKeyUp={trackCaps}
    onBlur={()=>{setCaps(false);onBlur?.()}}
   />
   <button
    type="button"
    className={styles.toggle}
    aria-pressed={show}
    aria-controls={id}
    aria-label={show?'Password chhupayein':'Password dikhayein'}
    onMouseDown={e=>e.preventDefault()}
    onClick={()=>setShow(s=>!s)}
   >{show?'Chhupayein':'Dikhayein'}</button>
  </div>
  {caps&&<p className={styles.capsHint} id={`${id}-caps-hint`} role="status">Caps Lock on hai — password mein bare/chhote haroof ka farq parta hai.</p>}
 </div>;
}
