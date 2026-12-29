// Payment-method labels + resolution for storefront checkout.
// Availability itself (business country, market, connected provider, live
// integration) is decided by lib/markets methodAvailability — this file
// must never invent availability the markets layer did not grant.
export type PaymentMethod = 'cod'|'bank_transfer'|'safepay'|'payfast'|'jazzcash'|'easypaisa'|'raast'|'stripe';
const LABELS:Record<string,string>={cod:'Cash on Delivery',bank_transfer:'Bank transfer (advance payment)',
 safepay:'Safepay (card / wallet)',payfast:'PayFast (card / wallet)',jazzcash:'JazzCash',easypaisa:'Easypaisa',raast:'Raast',stripe:'Card (Stripe)'};
export const paymentLabel = (m: string) => LABELS[m] || 'Online payment';
export const ONLINE_PAYMENT_METHODS = ['stripe','safepay','payfast'] as const;
export const isOnlinePaymentMethod = (m: string) =>
  (ONLINE_PAYMENT_METHODS as readonly string[]).includes(m);

/** Resolve the customer's chosen method against the available list from
 *  methodAvailability. Explicit choice that is unavailable -> error,
 *  never silently switched to another method. */
export function resolvePaymentMethod(
  requested: string | undefined,
  settings: { codEnabled?: unknown; bankTransferEnabled?: unknown; availableMethods?: string[] },
): { method: PaymentMethod } | { error: string } {
  if (settings.availableMethods) {
    const available = settings.availableMethods;
    if (!available.length) return { error: 'Checkout is closed right now.' };
    if (requested)
      return available.includes(requested)
        ? { method: requested as PaymentMethod }
        : { error: 'Payment method not available.' };
    return { method: available[0] as PaymentMethod };
  }
  // True-ish only: codEnabled:"false" must not enable COD (truthy string).
  const on=(v:unknown)=>v===true||v==='true'||v===1;
  const cod = on(settings.codEnabled);
  const bank = on(settings.bankTransferEnabled);
  if (!cod && !bank) return { error: 'Checkout is closed right now.' };
  if (requested === 'cod')
    return cod ? { method: 'cod' } : { error: 'Cash on Delivery is not available at this store.' };
  if (requested === 'bank_transfer')
    return bank ? { method: 'bank_transfer' } : { error: 'Bank transfer is not available at this store.' };
  if (requested) return { error: 'Invalid payment method.' };
  return { method: cod ? 'cod' : 'bank_transfer' };
}
