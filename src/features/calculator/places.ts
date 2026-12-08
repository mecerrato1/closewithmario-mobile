// States, counties and townships for the calculator, and the live quote for title
// and government charges outside Florida. The rules follow the website's
// locationData.ts and closing-costs/lodestarQuote.ts. No React, so it can be tested.
import {
  getClosingCostFormulaDisclosure,
  type ExternalStateClosingCosts,
} from '../../lib/websiteMortgage/lib/mortgage/closingCostCalculator';

export const US_STATES: { code: string; name: string }[] = [
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'],
  ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'],
  ['FL', 'Florida'], ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'],
  ['IN', 'Indiana'], ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'],
  ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'],
  ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'],
  ['NH', 'New Hampshire'], ['NJ', 'New Jersey'], ['NM', 'New Mexico'], ['NY', 'New York'],
  ['NC', 'North Carolina'], ['ND', 'North Dakota'], ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'],
  ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'], ['SC', 'South Carolina'], ['SD', 'South Dakota'],
  ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virginia'],
  ['WA', 'Washington'], ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'], ['PR', 'Puerto Rico'],
].map(([code, name]) => ({ code, name }));

export const isStateCode = (value: unknown): value is string =>
  typeof value === 'string' && US_STATES.some((state) => state.code === value);

/** A state typed as a code or a name ("ga", "Georgia"), as its code. Null when it is neither. */
export function stateCodeOf(value?: string | null): string | null {
  const text = (value || '').trim().toLowerCase();
  if (!text) return null;
  return US_STATES.find((state) => state.code.toLowerCase() === text || state.name.toLowerCase() === text)?.code ?? null;
}

export const stateName = (code: string) => US_STATES.find((state) => state.code === code)?.name ?? code;

/**
 * "Mecklenburg County, North Carolina" reads as "Mecklenburg", like the Florida list.
 * Other endings stay, so Virginia's "Richmond city" is never confused with Richmond County.
 */
export const shortCountyName = (value: string) => value.replace(/,[^,]*$/, '').replace(/\s+County$/i, '').trim();

/**
 * Live quotes are off unless the build sets EXPO_PUBLIC_LODESTAR_QUOTES_ENABLED=true,
 * the same switch the website has (VITE_LODESTAR_QUOTES_ENABLED). The quote
 * service caps searches per month.
 */
export const quotesEnabled = (value: string | undefined = process.env.EXPO_PUBLIC_LODESTAR_QUOTES_ENABLED) =>
  value?.trim().toLowerCase() === 'true';

/** How title and government charges are worked out for a state, in a few words. */
export function stateCostNote(code: string, quotes: boolean): { text: string; tone: 'good' | 'warn' } {
  if (code === 'FL') return { text: 'Florida formulas', tone: 'good' };
  if (quotes) return { text: 'Live quote', tone: 'good' };
  const status = getClosingCostFormulaDisclosure(code).status;
  if (status === 'reviewed') return { text: 'Reviewed formulas', tone: 'good' };
  if (status === 'legacy') return { text: 'Estimate, not reviewed', tone: 'warn' };
  return { text: 'Uses Florida formulas', tone: 'warn' };
}

/**
 * What to add to the quote note while no live quote is applied and the state has
 * no formula of its own, so the title and tax lines on screen are Florida's.
 * The website says the same in its closing-cost banner.
 */
export function floridaStandInNote(status: string, state: string): string {
  if (getClosingCostFormulaDisclosure(state).status !== 'fallback') return '';
  if (status === 'loading' || status === 'needs_county' || status === 'needs_township') {
    return ' Until then, title and taxes are Florida estimates.';
  }
  if (status === 'unavailable') return ' Title and taxes are Florida estimates and may be well off.';
  return '';
}

export type QuoteScenario = {
  state: string;
  county: string;
  /** The lead's city, used when it is on the quote service's list for the county. */
  city?: string | null;
  /** Township picked by the user. */
  township?: string | null;
  loanAmount: number;
  salesPrice: number;
  loanType: string;
  /** A refinance is priced on the loan alone. Purchase when left out. */
  transactionType?: 'purchase' | 'refinance';
};

export type QuoteRequest = {
  state: string;
  county: string;
  transactionType: 'purchase' | 'refinance';
  loanAmount: number;
  purchasePrice: number;
  loanType: 'Conventional' | 'FHA' | 'VA' | 'USDA';
};

const QUOTE_LOAN_TYPES = ['Conventional', 'FHA', 'VA', 'USDA'];
const COUNTY_WIDE = 'all townships';

/** The quote service lists counties by bare name: no state, no "County" or "Parish". */
export const toQuoteCounty = (county: string) =>
  county.split(',')[0].trim().replace(/\s+(county|parish|borough|census area|municipality)$/i, '').trim();

/**
 * The request for a scenario, or null when a quote does not apply: Florida keeps
 * its own formula, and a quote needs a state, a county, a loan amount and, for a
 * purchase, a price.
 */
export function buildQuoteRequest(scenario: QuoteScenario): QuoteRequest | null {
  const state = (scenario.state || '').trim().toUpperCase();
  const county = toQuoteCounty(scenario.county || '');
  const loanAmount = Math.round(scenario.loanAmount);
  const transactionType = scenario.transactionType ?? 'purchase';
  const purchasePrice = transactionType === 'purchase' ? Math.round(scenario.salesPrice) : 0;
  if (!/^[A-Z]{2}$/.test(state) || state === 'FL' || !county) return null;
  if (!Number.isFinite(loanAmount) || loanAmount <= 0) return null;
  if (transactionType === 'purchase' && (!Number.isFinite(purchasePrice) || purchasePrice <= 0)) return null;
  return {
    state,
    county,
    transactionType,
    loanAmount,
    purchasePrice,
    // Jumbo, Non-QM and other programs price title and taxes like a conventional loan.
    loanType: (QUOTE_LOAN_TYPES.includes(scenario.loanType) ? scenario.loanType : 'Conventional') as QuoteRequest['loanType'],
  };
}

export const quoteKey = (request: QuoteRequest, township: string | null) =>
  JSON.stringify([
    request.state, request.county.toLowerCase(), (township || '').toLowerCase(), request.transactionType,
    request.loanAmount, request.purchasePrice, request.loanType,
  ]);

/**
 * The township to price. Taxes can differ by township, so when nothing is picked,
 * the city is not on the list and there is no county-wide entry, no quote is asked for.
 */
export function chooseTownship(townships: readonly string[], city?: string | null, picked?: string | null): string | null {
  const find = (wanted?: string | null) => {
    const name = (wanted || '').trim().toLowerCase();
    return name ? townships.find((item) => item.trim().toLowerCase() === name) : undefined;
  };
  return find(picked) ?? find(city) ?? find(COUNTY_WIDE) ?? (townships.length === 1 ? townships[0] : null);
}

const amount = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
const feeItems = (value: unknown) =>
  Array.isArray(value)
    ? value
        .filter((item) => item && typeof item.name === 'string' && amount(item.amount) != null)
        .slice(0, 40)
        .map((item) => ({ name: String(item.name).slice(0, 80), amount: item.amount as number }))
    : undefined;

/**
 * The quote the website's endpoint returned as the calculator's input, tied to the
 * scenario it was priced on. Null when the reply is not a quote this app can read.
 */
export function readQuote(
  quote: unknown,
  scenario: Pick<QuoteScenario, 'county' | 'loanAmount' | 'salesPrice' | 'transactionType'>,
): ExternalStateClosingCosts | null {
  if (!quote || typeof quote !== 'object') return null;
  const q = quote as Record<string, unknown>;
  const required = [q.lendersTitle, q.ownersTitleBuyer, q.mortgageTax, q.buyerTransferTax, q.sellerTransferTax,
    q.recordingFees, q.titleAgentFeesBuyer].map(amount);
  const transactionType = scenario.transactionType ?? 'purchase';
  if (typeof q.state !== 'string' || q.state.length !== 2 || q.transactionType !== transactionType || required.includes(null)) return null;
  const [lendersTitle, ownersTitleBuyer, mortgageTax, buyerTransferTax, sellerTransferTax, recordingFees, titleAgentFees] =
    required as number[];
  return {
    state: q.state,
    transactionType,
    lendersTitle,
    ownersTitleBuyer,
    mortgageTax,
    titleAgentFees,
    recordingFees,
    titleAgentFeeItems: feeItems(q.titleAgentFeeItems),
    recordingFeeItems: feeItems(q.recordingFeeItems),
    // The named lines behind the three tax totals, so a mansion tax is shown as one.
    mortgageTaxItems: feeItems(q.mortgageTaxItems),
    buyerTransferTaxItems: feeItems(q.buyerTransferTaxItems),
    sellerTransferTaxItems: feeItems(q.sellerTransferTaxItems),
    buyerTransferTax,
    sellerTransferTax,
    county: scenario.county || '',
    loanAmount: Math.round(scenario.loanAmount),
    salesPrice: Math.round(scenario.salesPrice),
    retrievedAt: typeof q.retrievedAt === 'string' ? q.retrievedAt : new Date().toISOString(),
  };
}
