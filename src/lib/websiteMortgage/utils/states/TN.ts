import { GeoState } from './GeoState';

type TitleRateTier = {
  limit: number;
  ratePerThousand: number;
};

type TennesseeTitleSchedule = {
  initialPremium?: number;
  minimumPremium: number;
  tiers: TitleRateTier[];
};

const DAVIDSON_AND_NORTH_CENTRAL_COUNTIES = new Set([
  'Davidson',
  'Montgomery',
  'Rutherford',
  'Sumner',
  'Williamson',
]);

const DAVIDSON_TITLE_SCHEDULE: TennesseeTitleSchedule = {
  initialPremium: 210,
  minimumPremium: 210,
  tiers: [
    { limit: 100_000, ratePerThousand: 6.83 },
    { limit: 500_000, ratePerThousand: 5.04 },
    { limit: 1_000_000, ratePerThousand: 3.31 },
    { limit: 5_000_000, ratePerThousand: 2.21 },
    { limit: 10_000_000, ratePerThousand: 1.68 },
    { limit: 15_000_000, ratePerThousand: 1.42 },
    { limit: Number.POSITIVE_INFINITY, ratePerThousand: 1.1 },
  ],
};

const HAMILTON_KNOX_TITLE_SCHEDULE: TennesseeTitleSchedule = {
  initialPremium: 210,
  minimumPremium: 210,
  tiers: [
    { limit: 100_000, ratePerThousand: 6.83 },
    { limit: 1_000_000, ratePerThousand: 3.36 },
    { limit: 5_000_000, ratePerThousand: 2.21 },
    { limit: 10_000_000, ratePerThousand: 1.68 },
    { limit: 15_000_000, ratePerThousand: 1.42 },
    { limit: Number.POSITIVE_INFINITY, ratePerThousand: 1.1 },
  ],
};

const SHELBY_TITLE_SCHEDULE: TennesseeTitleSchedule = {
  initialPremium: 231,
  minimumPremium: 231,
  tiers: [
    { limit: 100_000, ratePerThousand: 4.62 },
    { limit: 1_000_000, ratePerThousand: 3.47 },
    { limit: Number.POSITIVE_INFINITY, ratePerThousand: 1.16 },
  ],
};

const OTHER_COUNTY_TITLE_SCHEDULE: TennesseeTitleSchedule = {
  minimumPremium: 175,
  tiers: [
    { limit: 50_000, ratePerThousand: 4.75 },
    { limit: 100_000, ratePerThousand: 3.95 },
    { limit: 1_000_000, ratePerThousand: 2.8 },
    { limit: 5_000_000, ratePerThousand: 2.2 },
    { limit: 10_000_000, ratePerThousand: 1.7 },
    { limit: 15_000_000, ratePerThousand: 1.4 },
    { limit: Number.POSITIVE_INFINITY, ratePerThousand: 1.1 },
  ],
};

function normalizeTennesseeCounty(county: string): string {
  return (county.split(',')[0]?.trim() || '')
    .replace(/\s+County$/i, '')
    .trim();
}

function getTitleSchedule(county: string): TennesseeTitleSchedule {
  if (DAVIDSON_AND_NORTH_CENTRAL_COUNTIES.has(county)) return DAVIDSON_TITLE_SCHEDULE;
  if (county === 'Hamilton' || county === 'Knox') return HAMILTON_KNOX_TITLE_SCHEDULE;
  if (county === 'Shelby') return SHELBY_TITLE_SCHEDULE;
  return OTHER_COUNTY_TITLE_SCHEDULE;
}

function roundCurrency(value: number): number {
  return Math.round((value + 1e-9) * 100) / 100;
}

function calculateBaseTitlePremium(loanAmount: number, schedule: TennesseeTitleSchedule): number {
  const roundedLoanAmount = Math.ceil(Math.max(0, loanAmount) / 1_000) * 1_000;
  if (roundedLoanAmount === 0) return 0;

  let remaining = roundedLoanAmount;
  let previousLimit = 0;
  let premium = schedule.initialPremium ?? 0;

  // All-inclusive county schedules charge a fixed first-$1,000 premium.
  if (schedule.initialPremium != null) {
    remaining = Math.max(0, remaining - 1_000);
    previousLimit = 1_000;
  }

  for (const tier of schedule.tiers) {
    if (remaining <= 0) break;
    const tierCapacity = tier.limit - previousLimit;
    const amountInTier = Math.min(remaining, tierCapacity);
    premium += (amountInTier / 1_000) * tier.ratePerThousand;
    remaining -= amountInTier;
    previousLimit = tier.limit;
  }

  return Math.max(schedule.minimumPremium, premium);
}

export class TN extends GeoState {
  private county: string;

  constructor(county = '') {
    super();
    this.county = normalizeTennesseeCounty(county);
  }

  public getLendersTitle(
    loanAmount: number,
    _salesPrice?: number,
    transactionType: 'purchase' | 'refinance' = 'purchase'
  ): number {
    const basePremium = calculateBaseTitlePremium(loanAmount, getTitleSchedule(this.county));
    return roundCurrency(basePremium * (transactionType === 'refinance' ? 0.7 : 1));
  }

  public getIntangibleTax(loanAmount: number): number {
    // Tennessee indebtedness tax: exact taxable debt less the first $2,000, at $0.115 per $100.
    const taxableAmount = Math.max(0, loanAmount - 2_000);
    return roundCurrency((taxableAmount / 100) * 0.115);
  }

  public getDeedTax(_loanAmount: number, includeSellerDeed = false, salesPrice = 0): number {
    void includeSellerDeed;
    // Tennessee realty transfer tax: exact consideration/value at $0.37 per $100.
    return roundCurrency((Math.max(0, salesPrice) / 100) * 0.37);
  }
}
