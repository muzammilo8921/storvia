// Markets + shipping zones, one rule (parity 10 A10 / bug 1):
// - Default (home) market: zone rates / local delivery / pickup apply,
//   converted to the market currency; the market free-over threshold also
//   counts. No zones configured -> the market's flat fee (unchanged legacy).
// - Other markets: that market's flat fee + free-over + estimate only.
//   Pickup/local are physical home-market methods, never offered abroad.
// Shared by checkout UI, shipping-quote API and checkout API so the price
// shown is always the price charged. Amounts on options are base currency,
// except `feeMinor` (market-currency minor units, authoritative when set).
import { quoteOptions, normalizeZones, type ShippingOption, type QuoteOpts } from './shipping-zones';
import { toMarketMinor, minorToMajor, type Market } from './markets';

export type CheckoutShippingOption = ShippingOption & { feeMinor?: number };

const baseOf = (minor: number, market: Market) =>
  minorToMajor(minor, market.currency) / (market.exchangeRate || 1);

export function shippingOptionsFor(args: {
  settings: any; market: Market; configured: boolean; opts: QuoteOpts;
}): CheckoutShippingOption[] {
  const { settings, market, configured, opts } = args;
  const home = !configured || market.isDefault;
  if (home) {
    const hasZones = normalizeZones(settings?.shippingZones).some(z => z.active);
    const zonesCorrupt = settings?.shippingZones !== undefined && !Array.isArray(settings?.shippingZones);
    if (!configured || hasZones || zonesCorrupt
      || (Array.isArray(settings?.pickupLocations) && settings.pickupLocations.length > 0)) {
      return quoteOptions(settings, {
        ...opts,
        freeOverOverride: configured && market.freeShippingOverMinor != null
          ? baseOf(market.freeShippingOverMinor, market) : opts.freeOverOverride,
      });
    }
  }
  // Market flat fee (non-home market, or home market with no zones/pickup).
  if (opts.requiresShipping === false) return quoteOptions(settings, opts);
  const subtotalMinor = toMarketMinor(opts.subtotal, market);
  const free = market.freeShippingOverMinor != null && subtotalMinor >= market.freeShippingOverMinor;
  const feeMinor = free ? 0 : market.shippingFeeMinor;
  return [{
    id: 'market', kind: 'ship', fee: baseOf(feeMinor, market), feeMinor, free,
    zoneName: null, rateName: null, estimate: market.deliveryEstimate, info: '',
    freeOver: market.freeShippingOverMinor != null ? baseOf(market.freeShippingOverMinor, market) : 0,
    source: 'market',
  }];
}

/** Authoritative fee in market minor units for a chosen option. */
export function optionFeeMinor(opt: CheckoutShippingOption, market: Market): number {
  return opt.feeMinor != null ? opt.feeMinor : toMarketMinor(opt.fee, market);
}
