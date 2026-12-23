// Payment-method resolution for storefront checkout (COD-first platform).
// Single source of truth so API, form, email and confirmation agree.
export type PaymentMethod = 'cod'|'bank_transfer'|'safepay'|'payfast'|'jazzcash'|'easypaisa'|'raast'|'stripe';
const LABELS:Record<string,string>={cod:'Cash on Delivery',bank_transfer:'Bank transfer (advance payment)',
 safepay:'Safepay',payfast:'PayFast',jazzcash:'JazzCash',easypaisa:'Easypaisa',raast:'Raast',stripe:'Card (Stripe)'};
export const paymentLabel = (m: string) => LABELS[m] || 'Cash on Delivery';

/** Resolve the customer's chosen method against what the store enabled.
 *  No choice sent (older clients) -> COD if enabled, else bank transfer.
 *  Explicit choice the store disabled -> error, never silently switched. */
export function resolvePaymentMethod(
  requested: string | undefined,
  settings: { codEnabled?: unknown; bankTransferEnabled?: unknown },
): { method: PaymentMethod } | { error: string } {
  const cod = !!settings.codEnabled;
  const bank = !!settings.bankTransferEnabled;
  if (!cod && !bank) return { error: 'Checkout is closed right now.' };
  if (requested === 'cod')
    return cod ? { method: 'cod' } : { error: 'Cash on Delivery is not available at this store.' };
  if (requested === 'bank_transfer')
    return bank ? { method: 'bank_transfer' } : { error: 'Bank transfer is not available at this store.' };
  if (requested) return { error: 'Invalid payment method.' };
  return { method: cod ? 'cod' : 'bank_transfer' };
}
