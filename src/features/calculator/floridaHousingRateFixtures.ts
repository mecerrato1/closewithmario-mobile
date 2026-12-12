// Made-up Florida Housing rate sheets for the tests. Not real published rates.
import { EXPECTED_RATE_KEYS } from '../../lib/websiteMortgage/lib/mortgage/floridaHousingRates';
import type { FloridaHousingRateSnapshot, RateKey } from './floridaHousingRate';

/** Every offering published at 6.000%, except the ones given. */
export function sheetOf(publishedOn: string, rates: Partial<Record<RateKey, number | null>> = {}, checkedAt?: string): FloridaHousingRateSnapshot {
  return {
    publishedOn,
    ...(checkedAt ? { checkedAt } : {}),
    rates: Object.fromEntries(EXPECTED_RATE_KEYS.map((key) => [key, key in rates ? rates[key]! : 6])) as FloridaHousingRateSnapshot['rates'],
  };
}
