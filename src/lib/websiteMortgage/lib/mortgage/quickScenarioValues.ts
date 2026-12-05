// Quick-option parsing and scenario naming shared by the CRM Scenario Builder and the
// mobile app. Relative imports only: the app's sync script copies this file.

/** The options table and its shared copies hold at most this many columns. */
export const MAX_QUICK_OPTIONS = 7;

const MIN_PRICE = 10_000;
const MAX_PRICE = 50_000_000;
const MIN_RATE = 0.5;
const MAX_RATE = 20;

export type QuickOptionListResult = { values: number[]; error: string | null };

/**
 * Splits "425k, 450k 475,000", "250k,256k" or "6.875, 7" into tokens. A comma between a
 * digit and exactly three digits that end the group ("475,000", "1,250.50") is a thousands
 * separator; any other comma, including one after k or m, separates values.
 */
function splitList(text: string) {
  return text
    .replace(/,(?!(?<=\d,)\d{3}(?![\dkm]))/gi, ' ')
    .split(/[\s;/]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function dedupe(values: number[]) {
  return values.filter((value, index) => values.indexOf(value) === index);
}

/** Sales prices: "425k", "$425,000", "1.2m", or a bare "425" meaning $425,000. */
export function parseQuickOptionPrices(text: string): QuickOptionListResult {
  const values: number[] = [];
  for (const token of splitList(text)) {
    const match = /^\$?(\d+(?:,\d{3})*(?:\.\d+)?)(k|m)?$/i.exec(token);
    if (!match) return { values: [], error: `“${token}” is not a price. Use amounts like 425k, 450,000 or 1.2m.` };
    let value = Number(match[1].replace(/,/g, ''));
    const suffix = match[2]?.toLowerCase();
    if (suffix === 'k') value *= 1_000;
    else if (suffix === 'm') value *= 1_000_000;
    else if (value < MIN_PRICE) value *= 1_000;
    value = Math.round(value);
    if (!Number.isFinite(value) || value < MIN_PRICE || value > MAX_PRICE) {
      return { values: [], error: `“${token}” is outside the price range. Separate prices with a comma and space, like 425k, 450k.` };
    }
    values.push(value);
  }
  return { values: dedupe(values), error: null };
}

/** Note rates in percent: "6.875", "7%". */
export function parseQuickOptionRates(text: string): QuickOptionListResult {
  const values: number[] = [];
  for (const token of splitList(text)) {
    const match = /^(\d+(?:\.\d+)?)%?$/.exec(token);
    const value = match ? Number(match[1]) : NaN;
    if (!Number.isFinite(value) || value < MIN_RATE || value > MAX_RATE) {
      return { values: [], error: `“${token}” is not a rate. Use rates like 6.875 or 7%.` };
    }
    values.push(Math.round(value * 1000) / 1000);
  }
  return { values: dedupe(values), error: null };
}

const formatPriceLabel = (price: number) =>
  price >= 1_000_000 && price % 10_000 === 0
    ? `$${(price / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`
    : price % 1_000 === 0
      ? `$${(price / 1_000).toLocaleString('en-US')}k`
      : price.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export function getQuickOptionName(price: number, ratePct: number) {
  return `${formatPriceLabel(price)} at ${ratePct.toFixed(3)}%`;
}

/** Default rise in property taxes for each higher listed price. */
export const DEFAULT_TAX_STEP_PCT = 5;
export const MAX_TAX_STEP_PCT = 25;

/**
 * Annual taxes for each distinct price, lowest first: the lowest keeps the base taxes and
 * each higher price adds stepPct on top of the one before ($6,000 → $6,300 → $6,615).
 */
export function getSteppedAnnualTaxes(baseAnnualTax: number, prices: number[], stepPct: number) {
  const ascending = [...new Set(prices)].sort((left, right) => left - right);
  return new Map(ascending.map((price, step) => [
    price,
    Math.round(baseAnnualTax * (1 + stepPct / 100) ** step * 100) / 100,
  ]));
}

/** The name a purchase scenario gets from its price when the loan officer has not named it: 425k, 1.2M. */
export function formatGeneratedPurchaseScenarioName(price: number) {
  if (!Number.isFinite(price) || price <= 0) {
    return '';
  }

  if (price >= 1000000) {
    return `${(price / 1000000).toFixed(2).replace(/\.?0+$/, '')}M`;
  }

  return `${Math.round(price / 1000)}k`;
}

export function isGeneratedPurchaseScenarioName(name: string) {
  return /^(\d+k|\d+(?:\.\d+)?m)$/i.test(name.trim());
}
