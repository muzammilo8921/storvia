import { NextResponse } from 'next/server'; import { z } from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import { prisma } from '@/lib/prisma';
import { clientIp } from '@/lib/rate-limit';
import { sharedRateLimited } from '@/lib/auth-guard';
import { evaluateGiftCard, normalizeGiftCode, planGiftSpend } from '@/lib/gift-cards';
import { marketsFromSettings, marketForCountry, currencyExponent, minorToMajor } from '@/lib/markets';
import { parseJSON, defaultSettings } from '@/lib/utils';
import { assertStoreSellable } from '@/lib/tenant';
import {jsonRoute} from '@/lib/api-error';
import {parseCheckoutSettings} from '@/lib/checkout-settings';

// Storefront gift-card balance check / checkout preview (agent 75).
// Preview only — balance is spent in checkout's transaction, which
// re-validates and conditionally decrements, so concurrent orders cannot
// overdraw a card. The code itself is the bearer secret, so balance is only
// revealed to whoever presents a valid code; guessing is rate-limited per
// store + client IP, tighter than the discount preview.
const S = z.object({
  code: z.string().max(50).optional().default(''),
  codes: z.array(z.string().max(50)).max(10).optional().default([]),
  // Optional amount due: response then shows what would be applied and the
  // balance left after this order. Preview-only, never trusted at order time.
  total: z.number().min(0).max(100_000_000).optional(),
  marketCountry: z.string().max(2).optional().default(''),
});
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await prisma.store.findUnique({ where: { slug } });
  if (!store) return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  const sellable = assertStoreSellable(store as any);
  if (!sellable.ok) return NextResponse.json({ error: sellable.error }, { status: sellable.status });
  const p = S.safeParse(await readJsonCapped(req,16384));
  if (!p.success) return NextResponse.json({ error: 'Enter a gift card code.' }, { status: 400 });
  const codes = [...new Set([p.data.code, ...(p.data.codes || [])].map(normalizeGiftCode).filter(c => c.length >= 3))].slice(0, 10);
  // Charge the limiter per code, not per request: one request may carry
  // 10 codes, so per-request charging let one IP guess 100 codes/hour
  // against a 10/hour budget (batch amplification).
  const charges = await Promise.all(Array.from({ length: Math.max(1, codes.length) },
    () => sharedRateLimited(null, 'giftcard:' + slug, clientIp(req.headers), 10, 3600_000)));
  if (charges.some(Boolean))
    return NextResponse.json({ error: 'Too many tries. Try later.' }, { status: 429 });

  if (!parseCheckoutSettings(store.settings).allowGiftCards)
    return NextResponse.json({ ok: false, error: 'Gift cards are not accepted at this store.' }, { status: 400 });
  if (!codes.length) return NextResponse.json({ error: 'Enter a gift card code.' }, { status: 400 });
  const settings = { ...defaultSettings, ...parseJSON<any>(store.settings, {}) };
  // dec29-next74: preview must price like checkout — balance is in
  // card.currency, total is market-major. A card denominated in neither
  // base nor this market previews as uniformly invalid, exactly as
  // checkout refuses it (before, preview promised the raw balance and
  // checkout then repriced it by the exchange rate).
  const market = marketForCountry(marketsFromSettings(settings), p.data.marketCountry || undefined);
  const exp = currencyExponent(market.currency);
  const invalid = (code: string) => NextResponse.json(
    { ok: false, code, status: 'not_found', balance: 0, applied: 0, currency: market.currency, error: 'Gift card is not valid.' },
    { status: 400 },
  );
  const cards: any[] = [];
  for (const code of codes) {
    const card = await prisma.giftCard.findFirst({ where: { storeId: store.id, code } });
    if (!evaluateGiftCard(card).ok) return invalid(code);
    cards.push(card);
  }
  let remainingMinor = p.data.total == null ? Number.MAX_SAFE_INTEGER
    : Math.round(p.data.total * 10 ** exp);
  const appliedCards: any[] = [];
  for (let i = 0; i < cards.length; i++) {
    const spend = planGiftSpend(cards[i], { baseCurrency: settings.currency,
      marketCurrency: market.currency, exchangeRate: market.exchangeRate,
      exponent: exp, totalMinor: remainingMinor });
    if (!spend.ok) return invalid(codes[i]);
    remainingMinor -= spend.giftMinor;
    appliedCards.push({ code: codes[i],
      balance: minorToMajor(spend.balanceMinor, market.currency),
      applied: minorToMajor(spend.giftMinor, market.currency),
      remainingBalance: minorToMajor(spend.balanceMinor - spend.giftMinor, market.currency),
      expiresAt: cards[i].expiresAt, giftMinor: spend.giftMinor });
  }
  const totalApplied = minorToMajor(appliedCards.reduce((a, x) => a + x.giftMinor, 0), market.currency);
  return NextResponse.json({
    ok: true, code: codes[0], codes, status: 'active',
    balance: Math.round(appliedCards.reduce((a, x) => a + x.balance, 0) * 100) / 100,
    applied: totalApplied,
    remainingBalance: Math.round(appliedCards.reduce((a, x) => a + x.remainingBalance, 0) * 100) / 100,
    cards: appliedCards.map(({ giftMinor, ...x }) => x),
    currency: market.currency, expiresAt: cards[0].expiresAt,
    message: `Gift card${codes.length > 1 ? 's' : ''} applied: ${totalApplied}.`,
  });
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
