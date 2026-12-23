'use client';
import { useState } from 'react';
import { GiftCardApply, type AppliedGiftCard } from './gift-card-apply';
export function GiftBalanceCheck({ slug, currency }: { slug: string; currency: string }) {
  const [code, setCode] = useState('');
  const [, setApplied] = useState<AppliedGiftCard | null>(null);
  return <GiftCardApply slug={slug} currency={currency} value={code} onChange={setCode} onApplied={setApplied} />;
}
