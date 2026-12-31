'use client';
import CustomSelect from './custom-select';
import {useCallback, useRef, useState} from 'react';
import type {ZodTypeAny, z} from 'zod';
import {validate, validateField, type FieldErrors} from '@/lib/validation';
import styles from './form-validation.module.css';

/**
 * Client side of form validation, driven by the same zod schemas the API
 * uses (lib/validation.ts). Errors appear under each field on blur, clear
 * live while fixing them, all show on submit, and server `fieldErrors`
 * (from lib/validation-server.ts) map back onto the same fields.
 *
 *   const f = useValidatedForm(signupSchema, {name:'',email:'',password:''});
 *   <form noValidate onSubmit={f.onSubmit(async data => {
 *     const {r, d} = await post('/api/auth/signup', data);
 *     if (!r.ok) f.applyServerErrors(d);   // {error, fieldErrors}
 *   })}>
 *     <label>Name</label>
 *     <input className="input" {...f.inputProps('name')} />
 *     <FieldError error={f.errors.name} id="name-error" />
 *     ...
 *   </form>
 *
 * `inputProps(field, {describedBy: 'password-hint'})` keeps an existing hint
 * in aria-describedby alongside the error id (`${field}-error`) instead of
 * replacing it. `f.submitting` is true while the submit handler runs and
 * repeat submits are ignored, so a double-tap cannot fire two requests.
 */
export function useValidatedForm<T extends ZodTypeAny>(
  schema: T, initial: Record<string, any>,
) {
  const [values, setValuesState] = useState<Record<string, any>>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [touched, setTouchedState] = useState<Record<string, boolean>>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Refs mirror state so handlers compute the next state directly instead
  // of calling setState inside another setState updater (which React may
  // invoke twice in StrictMode, double-applying the side effects).
  const valuesRef = useRef(values);
  const touchedRef = useRef(touched);
  const errorsRef = useRef<FieldErrors>({});
  // Fields whose current message came from the server (e.g. "email already
  // registered"): local re-validation must not clear those when an
  // unrelated field is edited — only editing that field itself does.
  const serverFieldsRef = useRef<Set<string>>(new Set());
  const submittingRef = useRef(false);

  const updateErrors = useCallback((next: FieldErrors |
      ((prev: FieldErrors) => FieldErrors)) => {
    const resolved = typeof next === 'function'
      ? (next as (p: FieldErrors) => FieldErrors)(errorsRef.current)
      : next;
    errorsRef.current = resolved;
    setErrors(resolved);
  }, []);

  const setValues = useCallback((next: Record<string, any> |
      ((prev: Record<string, any>) => Record<string, any>)) => {
    const resolved = typeof next === 'function'
      ? (next as (p: Record<string, any>) => Record<string, any>)(valuesRef.current)
      : next;
    valuesRef.current = resolved;
    setValuesState(resolved);
  }, []);

  const setTouched = useCallback((next: Record<string, boolean>) => {
    touchedRef.current = next;
    setTouchedState(next);
  }, []);

  /** Set/clear one field's message; valid fields leave no empty-string key. */
  const setFieldError = useCallback((field: string, msg: string) => {
    updateErrors(e => {
      if (!msg && !(field in e)) return e;
      const next = {...e};
      if (msg) next[field] = msg; else delete next[field];
      return next;
    });
  }, [updateErrors]);

  const focusField = useCallback((field: string) => {
    if (typeof document === 'undefined') return;
    // Field names come from server error keys too — never splice one
    // raw into a selector (a quote in the key threw / matched wrongly).
    const esc = typeof CSS !== 'undefined' && CSS.escape
      ? CSS.escape(field) : field.replace(/["\\]/g, '\\$&');
    document.querySelector<HTMLElement>(`[name="${esc}"]`)?.focus();
  }, []);

  const setField = useCallback((field: string, value: any) => {
    const next = {...valuesRef.current, [field]: value};
    valuesRef.current = next;
    setValuesState(next);
    // A stale server banner should not outlive the edit that fixes it.
    setFormError('');
    // Editing a field retires any server message pinned to it.
    serverFieldsRef.current.delete(field);
    // Re-validate live only fields already touched / errored, so users are
    // not shouted at while first typing. Other touched fields are included
    // because cross-field rules (compare-at >= price, percent <= 100) can
    // be fixed by editing a *different* field — their error must clear
    // then, not linger until the next submit. Server-pinned messages on
    // other fields are left alone (local checks cannot re-judge them).
    const toCheck = new Set<string>([
      ...Object.keys(touchedRef.current).filter(k => touchedRef.current[k]),
      ...Object.keys(errorsRef.current),
    ]);
    toCheck.delete('_form');
    for (const k of [...toCheck])
      if (k !== field && serverFieldsRef.current.has(k)) toCheck.delete(k);
    if (!toCheck.size) return;
    updateErrors(e => {
      const out = {...e};
      for (const k of toCheck) {
        const msg = validateField(schema, k, next[k], next);
        if (msg) out[k] = msg; else delete out[k];
      }
      return out;
    });
  }, [schema, updateErrors]);

  const blurField = useCallback((field: string) => {
    if (!touchedRef.current[field])
      setTouched({...touchedRef.current, [field]: true});
    const current = valuesRef.current;
    // A server-pinned message survives a blur with no edit (setField is
    // what retires it); local checks cannot re-judge e.g. a taken email.
    if (serverFieldsRef.current.has(field)) return;
    setFieldError(field, validateField(schema, field, current[field], current));
  }, [schema, setFieldError, setTouched]);

  /** Full-form check; returns parsed (trimmed/lower-cased) data or null. */
  const validateAll = useCallback((): z.infer<T> | null => {
    const p = validate(schema, valuesRef.current);
    setTouched(Object.fromEntries(
      Object.keys(valuesRef.current).map(k => [k, true])));
    serverFieldsRef.current.clear();
    if (p.success) { updateErrors({}); setFormError(''); return p.data; }
    updateErrors(p.errors);
    // Inline messages + focus already say it; bannering the first error
    // too showed the same sentence twice (signup). Only a form-level
    // (_form) error banners — same rule as applyServerErrors.
    setFormError(p.errors._form || '');
    // Move focus to the first invalid field for keyboard/screen-reader users.
    const first = Object.keys(p.errors).find(k => k !== '_form');
    if (first) focusField(first);
    return null;
  }, [schema, setTouched, focusField, updateErrors]);

  /** Map an API error body {error, fieldErrors} back onto the fields. */
  const applyServerErrors = useCallback((d: any) => {
    // dec29-next53: corrupt/legacy error bodies (fieldErrors values as
    // objects/arrays, error as an object) crashed the whole form on
    // render. Only plain string messages reach the fields/banner.
    const rawFe = (d?.fieldErrors && typeof d.fieldErrors === 'object'
      && !Array.isArray(d.fieldErrors)) ? d.fieldErrors : null;
    const fe: FieldErrors | null = rawFe
      ? Object.fromEntries(Object.entries(rawFe)
          .filter(([, v]) => typeof v === 'string' && v)
          .map(([k, v]) => [k, v as string]))
      : null;
    if (fe && !Object.keys(fe).length) {
      setFormError(typeof d?.error === 'string' && d.error
        ? d.error : 'Kuch masla ho gaya — dobara try karein, likha hua yahin hai.');
      return;
    }
    if (fe) {
      for (const k of Object.keys(fe))
        if (k !== '_form') serverFieldsRef.current.add(k);
      updateErrors(e => ({...e, ...fe}));
      setTouched({...touchedRef.current,
        ...Object.fromEntries(Object.keys(fe).map(k => [k, true]))});
      const first = Object.keys(fe).find(k => k !== '_form');
      if (first) focusField(first);
      // Inline messages + focus already say it; a banner repeating the
      // first error is noise. Only a form-level (_form) error banners.
      setFormError(fe._form || '');
      return;
    }
    setFormError(typeof d?.error === 'string' && d.error ? d.error : 'Kuch masla ho gaya — dobara try karein, likha hua yahin hai.');
  }, [setTouched, focusField, updateErrors]);

  const onSubmit = useCallback(
    (handler: (data: z.infer<T>) => void | Promise<void>) =>
      async (e: React.FormEvent) => {
        e.preventDefault();
        if (submittingRef.current) return; // ignore double-tap / Enter spam
        const data = validateAll();
        if (!data) return;
        submittingRef.current = true;
        setSubmitting(true);
        try { await handler(data); }
        catch {
          // A throwing handler used to vanish silently — no Saved, no
          // error, seller taps again. Say it near the form instead.
          setFormError('Kuch masla ho gaya — dobara try karein, likha hua yahin hai.');
        }
        finally { submittingRef.current = false; setSubmitting(false); }
      }, [validateAll]);

  /** Spread onto an <input>/<CustomSelect>/<textarea>: value, handlers, ARIA. */
  const inputProps = useCallback((field: string,
      opts?: {describedBy?: string}) => {
    const describedBy = [opts?.describedBy,
      errors[field] ? `${field}-error` : undefined].filter(Boolean).join(' ');
    return {
      name: field,
      value: (typeof values[field]==='string'||typeof values[field]==='number')?values[field]:'', // dec30-next82: object value '[object Object]'
      onChange: (e: React.ChangeEvent<HTMLInputElement |
        HTMLSelectElement | HTMLTextAreaElement>) =>
        setField(field, e.target.value),
      onBlur: () => blurField(field),
      'aria-invalid': errors[field] ? true : undefined,
      'aria-describedby': describedBy || undefined,
    };
  }, [values, errors, setField, blurField]);

  return {values, setValues, errors, touched, formError, setFormError,
    submitting, hasErrors: Object.keys(errors).length > 0,
    setField, blurField, validateAll, applyServerErrors, onSubmit, inputProps};
}

/** Inline message under a field; renders nothing when the field is valid.
 *  Pass id={`${field}-error`} so inputProps' aria-describedby resolves. */
export function FieldError({error:rawError, id}: {error?: string; id?: string}) {
  // dec30-next82: object error poora form gira deta tha.
  const error=(typeof rawError==='string'&&rawError)?rawError
    :(typeof rawError==='number'&&Number.isFinite(rawError))?String(rawError):'';
  if (!error) return null;
  return <div id={id} role="alert" className={styles.fieldError}>{error}</div>;
}
