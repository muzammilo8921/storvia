// Basic refunds / returns (no schema change): the order status becomes
// 'refunded' or 'returned', an audit line is appended to the order note and
// the activity log, and items can be restocked. Money itself moves outside
// Storvia (COD / bank transfer), so this records the decision honestly —
// it never claims a payment gateway refunded anything.

export type RefundKind = 'refund' | 'return';

export function validateRefund(input: {
  kind: unknown; amount: unknown; reason: unknown;
  orderStatus: string; orderTotal: number;
}): { ok: true; kind: RefundKind; amount: number; reason: string; nextStatus: string }
  | { ok: false; error: string } {
  const kind = input.kind === 'return' ? 'return' : input.kind === 'refund' ? 'refund' : null;
  if (!kind) return { ok: false, error: 'Choose refund or return.' };
  if (input.orderStatus === 'draft')
    return { ok: false, error: 'This is a draft order — convert or delete it instead of refunding.' };
  if (['cancelled', 'refunded', 'returned'].includes(input.orderStatus))
    return { ok: false, error: `This order is already ${input.orderStatus}.` };
  if (kind === 'return' && !['shipped', 'delivered'].includes(input.orderStatus))
    return { ok: false, error: 'Only shipped or delivered orders can be returned. Cancel or refund instead.' };
  const amount = Math.round(Number(input.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0)
    return { ok: false, error: 'Enter a refund amount greater than 0.' };
  if (amount > Math.round(input.orderTotal * 100) / 100)
    return { ok: false, error: `Amount cannot exceed the order total (${input.orderTotal}).` };
  const reason = String(input.reason || '').trim().slice(0, 300);
  if (!reason) return { ok: false, error: 'Add a short reason (shown in the order note).' };
  return { ok: true, kind, amount, reason, nextStatus: kind === 'return' ? 'returned' : 'refunded' };
}

export function refundNoteLine(kind: RefundKind, amount: number, reason: string, actor: string, restocked: boolean): string {
  const label = kind === 'return' ? 'Return' : 'Refund';
  return `[${label} ${amount} on ${new Date().toISOString().slice(0, 10)} by ${actor}${restocked ? ', items restocked' : ''}: ${reason}]`;
}

// Depth build: per-item partial/multiple refunds, RMA cases, exchanges and
// store credit live in lib/returns.ts (pure) + lib/returns-server.ts. The
// legacy validateRefund above stays for the old whole-order endpoint shape,
// which now delegates to the ledger instead of flipping status in one shot.
export * from './returns';
