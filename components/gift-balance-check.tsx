'use client';
import { useState } from 'react';
import { GiftCardApply, type AppliedGiftCard } from './gift-card-apply';
export function GiftBalanceCheck({ slug, currency, disabled: rawDisabled }: { slug: string; currency: string; disabled?: boolean }) {
  const [code, setCode] = useState('');
  const [, setApplied] = useState<AppliedGiftCard | null>(null);
  // dec29-next68: gift band store par balance form + "checkout par
  // lagayein" wada jhoot tha — API bhi check reject karta hai.
  const disabled = rawDisabled === true; // dec30-next80: 'false' par gift band ka jhoot
  if (disabled) return <div className="error" role="alert">Is store par gift card abhi nahi chalta — balance check nahi hoga aur checkout par bhi gift card nahi lagega. Baghair gift card ke order ho jayega, paisay nahi katay.</div>;
  return <GiftCardApply slug={slug} currency={currency} value={code} onChange={setCode} onApplied={setApplied} />;
}
