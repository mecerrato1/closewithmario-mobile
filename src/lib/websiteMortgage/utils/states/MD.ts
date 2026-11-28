import { GeoState } from './GeoState';

type CountyRates = {
  transferTaxRate: number; // County transfer tax (decimal, e.g. 0.015 = 1.5%)
  recordationTaxPer500: number;
};

const countyRates: Record<string, CountyRates> = {
  Allegany: { transferTaxRate: 0.005, recordationTaxPer500: 3.5 },
  'Anne Arundel': { transferTaxRate: 0.01, recordationTaxPer500: 3.5 },
  'Baltimore City': { transferTaxRate: 0.015, recordationTaxPer500: 5 },
  'Baltimore County': { transferTaxRate: 0.015, recordationTaxPer500: 2.5 },
  Calvert: { transferTaxRate: 0, recordationTaxPer500: 5 },
  Caroline: { transferTaxRate: 0.005, recordationTaxPer500: 5 },
  Carroll: { transferTaxRate: 0, recordationTaxPer500: 6.5 },
  Cecil: { transferTaxRate: 0.005, recordationTaxPer500: 4.1 },
  Charles: { transferTaxRate: 0.005, recordationTaxPer500: 7 },
  Dorchester: { transferTaxRate: 0.0075, recordationTaxPer500: 5 },
  Frederick: { transferTaxRate: 0, recordationTaxPer500: 7 },
  Garrett: { transferTaxRate: 0.01, recordationTaxPer500: 3.5 },
  Harford: { transferTaxRate: 0.01, recordationTaxPer500: 3.3 },
  Howard: { transferTaxRate: 0.0125, recordationTaxPer500: 2.5 },
  Kent: { transferTaxRate: 0.005, recordationTaxPer500: 3.3 },
  Montgomery: { transferTaxRate: 0.01, recordationTaxPer500: 4.45 },
  "Prince George's": { transferTaxRate: 0.014, recordationTaxPer500: 2.75 },
  "Queen Anne's": { transferTaxRate: 0.005, recordationTaxPer500: 4.95 },
  "St. Mary's": { transferTaxRate: 0.01, recordationTaxPer500: 4 },
  Somerset: { transferTaxRate: 0, recordationTaxPer500: 4.3 },
  Talbot: { transferTaxRate: 0.01, recordationTaxPer500: 6 },
  Washington: { transferTaxRate: 0.005, recordationTaxPer500: 3.8 },
  Wicomico: { transferTaxRate: 0, recordationTaxPer500: 3.5 },
  Worcester: { transferTaxRate: 0.005, recordationTaxPer500: 3.3 },
};

const STATE_TRANSFER_TAX_RATE = 0.005; // 0.5% MD state transfer tax
const DEFAULT_COUNTY = 'Baltimore County';

type TitleRateTier = {
  limit: number;
  ratePerThousand: number;
};

const PURCHASE_TITLE_RATE_TIERS: TitleRateTier[] = [
  { limit: 250_000, ratePerThousand: 3.36 },
  { limit: 500_000, ratePerThousand: 3.05 },
  { limit: 1_000_000, ratePerThousand: 2.75 },
  { limit: 5_000_000, ratePerThousand: 1.9 },
  { limit: Number.POSITIVE_INFINITY, ratePerThousand: 1.26 },
];

const REFINANCE_TITLE_RATE_TIERS: TitleRateTier[] = [
  { limit: 250_000, ratePerThousand: 2.05 },
  { limit: 500_000, ratePerThousand: 1.9 },
  { limit: 1_000_000, ratePerThousand: 1.65 },
  { limit: 5_000_000, ratePerThousand: 1.3 },
  { limit: Number.POSITIVE_INFINITY, ratePerThousand: 0.9 },
];

function calculateTitlePremium(
  loanAmount: number,
  transactionType: 'purchase' | 'refinance'
): number {
  const roundedLoanAmount = Math.ceil(Math.max(0, loanAmount) / 1_000) * 1_000;
  if (roundedLoanAmount === 0) return 0;

  const tiers = transactionType === 'refinance'
    ? REFINANCE_TITLE_RATE_TIERS
    : PURCHASE_TITLE_RATE_TIERS;
  let remaining = roundedLoanAmount;
  let previousLimit = 0;
  let premium = 0;

  for (const tier of tiers) {
    if (remaining <= 0) break;
    const tierCapacity = tier.limit - previousLimit;
    const amountInTier = Math.min(remaining, tierCapacity);
    premium += (amountInTier / 1_000) * tier.ratePerThousand;
    remaining -= amountInTier;
    previousLimit = tier.limit;
  }

  const minimumPremium = transactionType === 'refinance' ? 275 : 300;
  return Math.max(minimumPremium, Math.ceil(premium));
}

function calculateMontgomeryRecordationTax(amount: number): number {
  const tiers = [
    { limit: 500_000, ratePer500: 4.45 },
    { limit: 600_000, ratePer500: 6.75 },
    { limit: 750_000, ratePer500: 10.2 },
    { limit: 1_000_000, ratePer500: 10.78 },
    { limit: Number.POSITIVE_INFINITY, ratePer500: 11.35 },
  ];
  let remaining = Math.max(0, amount);
  let previousLimit = 0;
  let tax = 0;

  for (const tier of tiers) {
    if (remaining <= 0) break;
    const tierCapacity = tier.limit - previousLimit;
    const taxableInTier = Math.min(remaining, tierCapacity);
    tax += Math.ceil(taxableInTier / 500) * tier.ratePer500;
    remaining -= taxableInTier;
    previousLimit = tier.limit;
  }

  return parseFloat(tax.toFixed(2));
}

function normalizeMarylandCounty(county: string): string {
  const withoutState = county.split(',')[0]?.trim() || '';
  const candidates = [
    withoutState,
    withoutState.replace(/\s+County$/i, '').trim(),
  ];

  if (/^Baltimore County$/i.test(withoutState)) {
    candidates.unshift('Baltimore County');
  } else if (/^Baltimore City$/i.test(withoutState)) {
    candidates.unshift('Baltimore City');
  }

  return Object.keys(countyRates).find((key) =>
    candidates.some((candidate) => candidate.toLowerCase() === key.toLowerCase())
  ) ?? withoutState;
}

export class MD extends GeoState {
  private county: string;

  constructor(county: string = DEFAULT_COUNTY) {
    super();
    this.county = normalizeMarylandCounty(county || DEFAULT_COUNTY);
  }

  public getLendersTitle(
    loanAmount: number,
    _salesPrice?: number,
    transactionType: 'purchase' | 'refinance' = 'purchase'
  ): number {
    return calculateTitlePremium(loanAmount, transactionType);
  }

  // Recordation tax applies to the purchase consideration or taxable refinance debt.
  public getIntangibleTax(taxableAmount: number): number {
    if (this.county === 'Montgomery') {
      return calculateMontgomeryRecordationTax(taxableAmount);
    }
    const ratePer500 = countyRates[this.county]?.recordationTaxPer500 || 0;
    return parseFloat((Math.ceil(Math.max(0, taxableAmount) / 500) * ratePer500).toFixed(2));
  }

  // County transfer tax — based on sales price (3rd arg from GeoState signature)
  public getDeedTax(_loanAmount: number, includeSellerDeed = false, salesPrice = 0): number {
    void includeSellerDeed;
    let rate = countyRates[this.county]?.transferTaxRate || 0;
    if (this.county === 'Anne Arundel' && salesPrice >= 1_000_000) {
      rate = 0.015;
    } else if (this.county === 'Baltimore City' && salesPrice > 1_000_000) {
      rate = 0.021;
    } else if (this.county === 'Montgomery') {
      rate = salesPrice < 40_000 ? 0.0025 : salesPrice < 70_000 ? 0.005 : 0.01;
    }
    return parseFloat((salesPrice * rate).toFixed(2));
  }

  // MD-specific: state transfer tax (separate line item)
  public getStateTransferTax(salesPrice: number): number {
    return parseFloat((salesPrice * STATE_TRANSFER_TAX_RATE).toFixed(2));
  }
}
