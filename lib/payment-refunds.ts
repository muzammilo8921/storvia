// Provider refunds to the original payment (jan refunds-import: "provider
// refund API via seller's connected provider, webhook confirms; never mark
// refunded from browser action alone"). Stripe is fully API-driven today.
// Safepay/PayFast/JazzCash/Easypaisa/Raast have no refund call wired in
// Storvia yet (no merchant docs/accounts to verify against), so those return
// a manual-payout fallback with an honest label instead of a fake success.
import { getCredentials } from './payment-connections';

export type ProviderRefundResult =
  | { ok: true; providerRef: string; status: 'processing' | 'paid' }
  | { ok: false; manual: true; error: string }
  | { ok: false; manual: false; error: string };

const MANUAL_ONLY = ['safepay', 'payfast', 'jazzcash', 'easypaisa', 'raast'];

export async function providerRefund(args: {
  storeId: string; provider: string; paymentRef: string;
  amountMinor: number; currency: string; idempotencyKey: string; reason: string;
  storeSlug?: string; orderNumber?: string;
}): Promise<ProviderRefundResult> {
  const provider = String(args.provider || '').toLowerCase();
  if (MANUAL_ONLY.includes(provider))
    return { ok: false, manual: true, error: `${provider} refunds are paid out manually for now — record the payout when sent.` };
  if (provider !== 'stripe')
    return { ok: false, manual: true, error: 'No provider refund for this payment method — pay out manually.' };
  // A failed credential read is NOT "Stripe not connected": telling the
  // seller to pay manually on a DB error invites a double refund when
  // Stripe is in fact connected. manual:false = retry, don't pay out.
  let creds: any;
  try { creds = await getCredentials(args.storeId, 'stripe'); }
  catch { return { ok: false, manual: false, error: 'Could not verify the Stripe connection — try again before paying out manually.' }; }
  if (!creds?.secretKey)
    return { ok: false, manual: true, error: 'Stripe is not connected — pay out manually.' };
  if (!args.paymentRef)
    return { ok: false, manual: true, error: 'No Stripe payment reference on this order — pay out manually.' };
  try {
    let paymentIntent = args.paymentRef;
    if (paymentIntent.startsWith('cs_')) {
      // Checkout session id stored at checkout; resolve its payment intent.
      const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(paymentIntent)}`,
        { headers: { Authorization: `Bearer ${creds.secretKey}` }, signal: AbortSignal.timeout(15_000) });
      const d: any = await r.json().catch(() => ({}));
      paymentIntent = String(d?.payment_intent || '');
      if (!r.ok || !paymentIntent)
        return { ok: false, manual: false, error: 'Stripe payment could not be found for this order.' };
    }
    const body = new URLSearchParams({
      payment_intent: paymentIntent,
      amount: String(Math.max(1, Math.floor(args.amountMinor))),
      'metadata[storviaRefund]': args.idempotencyKey,
      'metadata[reason]': String(args.reason || '').slice(0, 200),
      'metadata[storeSlug]': String(args.storeSlug || ''),
      'metadata[orderNumber]': String(args.orderNumber || ''),
    });
    const r = await fetch('https://api.stripe.com/v1/refunds', {
      method: 'POST',
      headers: { Authorization: `Bearer ${creds.secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': `storvia-refund-${args.idempotencyKey}` },
      body: body.toString(), signal: AbortSignal.timeout(15_000),
    });
    const d: any = await r.json().catch(() => ({}));
    if (!r.ok || !d.id)
      return { ok: false, manual: false, error: String(d?.error?.message || 'Stripe refund failed.').slice(0, 300) };
    // Stripe may return succeeded immediately; webhook still confirms. Only
    // a provider-returned succeeded state counts as paid — never the browser.
    return { ok: true, providerRef: String(d.id),
      status: d.status === 'succeeded' ? 'paid' : 'processing' };
  } catch {
    return { ok: false, manual: false, error: 'Stripe refund could not be sent. Try again.' };
  }
}
