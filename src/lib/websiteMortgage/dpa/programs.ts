// src/dpa/programs.ts
export type AccentKey = 'phcd' | 'flAssist' | 'flHlp' | 'tamarac' | 'accessZero';

export type DpaProgramId =
  | 'PHCD'
  | 'MDEAT'
  | 'FL Assist 10k Bond'
  | 'FL Assist 10k TBA'
  | 'FL HLP 12,500 Bond'
  | 'FL HLP 12,500 TBA'
  | 'Hometown Heroes Bond'
  | 'Hometown Heroes TBA'
  | 'Broward County HPA'
  | 'FL Plus TBA 3% 4% 5%'
  | 'MIMA'
  | 'Tamarac DPA'
  | 'Access Zero 5%'
  | 'Access Zero 3.5%'
  | 'Custom DPA Amount';

export interface DpaProgramDef {
  id: DpaProgramId;
  label: string;
  accent: AccentKey;
  note?: string;
  assistanceAmount: string;
  assistanceSub?: string;
  terms: string[];
  eligibility: string[];
  tags: string[];
  gating?: {
    requiresFlorida?: boolean;
    countyRegex?: RegExp; // enable only if county matches
  };
  amiNote?: string; // show AMI tiers/info block if present
}

export const DPA_PROGRAMS: DpaProgramDef[] = [
  {
    id: 'PHCD',
    label: 'HCD',
    accent: 'phcd',
    note: 'Not limited to first-time buyers • Buyer min. 1% • Income up to 140% AMI',
    assistanceAmount: '$80,000 / $100,000 (Red Zone) + $35,000 DPA',
    assistanceSub: '2% at 30-yr amortization • 1% in Red Zone • DPA 0% deferred',
    terms: [
      'May be combined with HLP',
      'Amounts due upon sale, transfer, refi, payoff, or non-occupancy',
      'Estimated timeline ≥ 60 days',
    ],
    eligibility: [
      'Income ≤ 140% AMI (see table)',
      'Buyer minimum 1% contribution',
      'Not limited to first-time buyers',
    ],
    tags: ['140% AMI', '1% buyer', '0% deferred DPA', '≈60+ days'],
    gating: { countyRegex: /miami-?dade/i },
  },
  {
    id: 'MDEAT',
    label: 'MDEAT HAP',
    accent: 'phcd',
    note: 'Miami-Dade only • Forgivable after 20 years • Income up to 140% AMI • Recommended contribution, not required',
    assistanceAmount: '$28,000 • $14,000',
    assistanceSub: 'At or below 80% AMI • Above 80% through 140% AMI • 0% interest • No monthly payment',
    terms: [
      '0% interest, non-amortizing loan with no monthly payment',
      'Forgiven after 20 years of continuous owner occupancy without a change in title',
      'CLTV may not exceed 105%, using the lower of the purchase price and appraised value',
      'No cash back at closing; funds may be used only for down payment and closing costs',
      'Assistance amounts and the 105% CLTV cap are effective November 17, 2022',
    ],
    eligibility: [
      'Occupy an eligible home in Miami-Dade County',
      'Household income cannot exceed 140% AMI',
      'Single-family home, townhome, or condo; 2–4 family homes are ineligible',
      'Recommended (not required): 1% of the sales price at or below 100% AMI, or 3% from 100.01% through 140% AMI',
    ],
    tags: ['Miami-Dade', 'Up to 140% AMI', 'Forgivable 20 yrs', 'No monthly payment'],
    gating: { countyRegex: /miami-?dade/i },
  },
  {
    id: 'Broward County HPA',
    label: 'Broward County HPA',
    accent: 'tamarac',
    note: 'City/program-specific assistance • Buyer min. 3% contribution',
    assistanceAmount: 'City/program-specific: $40k–$120k',
    assistanceSub: '0% interest • Non-amortizing • Deferred • Forgiven after 15 years',
    terms: [
      'Forgiven after 15 years of continuous occupancy',
      'Repayment due upon sale, transfer, refinance, or non-occupancy',
      'City/program-specific assistance amounts',
    ],
    eligibility: [
      'First-time homebuyer required',
      'Buyer minimum 3% contribution',
      'Income and price limits vary by city/program option',
      'Ratios 38.4%/45.4% (Conv) and 38.4%/46.4% (FHA/VA). The front-end limit can be waived when there is no debt besides the housing payment.',
    ],
    tags: ['Broward', 'City/program-specific', '3% buyer', 'Forgivable 15 yrs'],
    gating: { countyRegex: /broward/i },
  },
  {
    id: 'FL Assist 10k Bond',
    label: 'FL Assist 10k Bond',
    accent: 'flAssist',
    note: 'Household income (all occupants) used to qualify • Works with FHA/VA/USDA/Conventional',
    assistanceAmount: 'Up to $10,000',
    assistanceSub: '0% interest • Non-amortizing • Deferred',
    terms: [
      'Repayment due upon sale, transfer, refinance, payoff, or non-occupancy',
      'County price & income limits apply',
    ],
    eligibility: [
      'Min credit score 640',
      'Homebuyer education required',
      'IRS first-time buyer: no owned-and-occupied primary in past 3 years',
      'Veterans are exempt from the first-time buyer requirement',
    ],
    tags: ['640+ score', 'Education req.', 'Deferred', 'County limits'],
    gating: { requiresFlorida: true },
  },
  {
    id: 'FL Assist 10k TBA',
    label: 'FL Assist 10k TBA',
    accent: 'flAssist',
    note: 'Application income used to qualify • Works with FHA/VA/USDA/Conventional',
    assistanceAmount: 'Up to $10,000',
    assistanceSub: '0% interest • Non-amortizing • Deferred',
    terms: [
      'Repayment due upon sale, transfer, refinance, payoff, or non-occupancy',
      'County price & income limits apply',
    ],
    eligibility: [
      'Min credit score 640',
      'Homebuyer education required',
      'IRS first-time buyer: no owned-and-occupied primary in past 3 years',
      'Veterans are exempt from the first-time buyer requirement',
    ],
    tags: ['640+ score', 'Education req.', 'Deferred', 'County limits'],
    gating: { requiresFlorida: true },
  },
  {
    id: 'FL HLP 12,500 Bond',
    label: 'FL HLP 12,500 Bond',
    accent: 'flHlp',
    note: 'Household income used  (all occupants) used to qualify • Works with FHA/VA/USDA/Conventional',
    assistanceAmount: 'Up to $12,500',
    assistanceSub: '3% • 30-year amortizing payment',
    terms: [
      '$53 Monthly payment; remaining UPB due upon sale/transfer/refi/payoff/non-occupancy',
      'County price & income limits apply',
    ],
    eligibility: [
      'Min credit score 640',
      'Homebuyer education required',
      'IRS first-time buyer rule (3-year)',
      'Veterans are exempt from the first-time buyer requirement',
    ],
    tags: ['640+ score', 'Education req.', 'Deferred', 'County limits'],
    gating: { requiresFlorida: true },
    amiNote: 'Varies by county — uses application income; no fixed HUD % tiers.',
  },
  {
    id: 'FL HLP 12,500 TBA',
    label: 'FL HLP 12,500 TBA',
    accent: 'flHlp',
    note: 'Application income used to qualify • Works with FHA/VA/USDA/Conventional',
    assistanceAmount: 'Up to $12,500',
    assistanceSub: '3% • 30-year amortizing payment',
    terms: [
      '$53 Monthly payment; remaining UPB due upon sale/transfer/refi/payoff/non-occupancy',
      'County price & income limits apply',
    ],
    eligibility: [
      'Min credit score 640',
      'Homebuyer education required',
      'IRS first-time buyer rule (3-year)',
      'Veterans are exempt from the first-time buyer requirement',
    ],
    tags: ['640+ score', 'Education req.', 'Deferred', 'County limits'],
    gating: { requiresFlorida: true },
    amiNote: 'Varies by county — uses application income; no fixed HUD % tiers.',
  },
  {
    id: 'Hometown Heroes Bond',
    label: 'Hometown Heroes Bond',
    accent: 'flAssist',
    note: 'Household income (all occupants) used to qualify • Works with FHA/VA/USDA/Conventional',
    assistanceAmount: '5% of loan amount ($10,000 min, $35,000 max)',
    assistanceSub: '0% interest • Non-amortizing • Deferred',
    terms: [
      'Repayment due upon sale, transfer, refinance, payoff, or non-occupancy',
      'County price & income limits apply',
    ],
    eligibility: [
      'Min credit score 640',
      'Homebuyer education required',
      'Borrower(s) must be employed full-time in an eligible occupation by a Florida-based employer with a physical Florida location, and must work from or report to that location.',
      'IRS first-time buyer: no owned-and-occupied primary in past 3 years',
      'Veterans are exempt from the first-time buyer requirement',
    ],
    tags: ['640+ score', 'Education req.', 'Deferred', 'County limits'],
    gating: { requiresFlorida: true },
  },
  {
    id: 'Hometown Heroes TBA',
    label: 'Hometown Heroes TBA',
    accent: 'flAssist',
    note: 'Application income used to qualify • Works with FHA/VA/USDA/Conventional',
    assistanceAmount: '5% of loan amount ($10,000 min, $35,000 max)',
    assistanceSub: '0% interest • Non-amortizing • Deferred',
    terms: [
      'Repayment due upon sale, transfer, refinance, payoff, or non-occupancy',
      'County price & income limits apply',
    ],
    eligibility: [
      'Min credit score 640',
      'Homebuyer education required',
      'Borrower(s) must be employed full-time in an eligible occupation by a Florida-based employer with a physical Florida location, and must work from or report to that location.',
      'IRS first-time buyer: no owned-and-occupied primary in past 3 years',
      'Veterans are exempt from the first-time buyer requirement',
    ],
    tags: ['640+ score', 'Education req.', 'Deferred', 'County limits'],
    gating: { requiresFlorida: true },
  },
  {
    id: 'FL Plus TBA 3% 4% 5%',
    label: 'FL Plus TBA 3% 4% 5%',
    accent: 'flAssist',
    note: 'Application income used to qualify • Works with Conventional ONLY',
    assistanceAmount: '3% • 4% • 5% of loan amount',
    assistanceSub: '0% interest • Non-amortizing • Forgiven 20% per year (fully forgiven after 5 years)',
    terms: [
      'Forgiven 20% per year; fully forgiven after 5 years',
      'County price & income limits apply',
    ],
    eligibility: [
      'Min credit score 640',
      'Homebuyer education required',
      'IRS first-time buyer: no owned-and-occupied primary in past 3 years',
      'Veterans are exempt from the first-time buyer requirement',
    ],
    tags: ['640+ score', 'Education req.', 'Forgivable 5 yrs', 'County limits'],
    gating: { requiresFlorida: true },
  },
  {
    id: 'MIMA',
    label: 'MIMA',
    accent: 'tamarac',
    note: 'City of Miramar, Broward County • 1% of the purchase price from the buyer • Household income up to $165,000',
    assistanceAmount: '10% of purchase price, up to $30,000',
    assistanceSub: '0% interest • Forgiven after 10 years',
    terms: [
      '0% interest grant, secured by a mortgage and note, for closing costs and the down payment.',
      'Forgiven in full after 10 years if the original buyer still holds title. There is no yearly write-down.',
      'Full repayment is due if the home is sold, title is transferred or conveyed, or the home stops being the primary residence of the applicant during the 10-year occupancy period.',
      'A refinance is allowed under the City subordination policy, which does not permit cash out to the homeowner.',
      'No cash to the buyer at closing.',
      'First mortgage maximum loan-to-value is 97%. Maximum combined loan-to-value is 105%.',
      'Purchase price may not exceed $636,806.',
    ],
    eligibility: [
      'Property must be in the City of Miramar, Broward County.',
      'Single-family detached home, condominium, townhouse, or villa, including a planned unit development. Pre-construction homes are not covered.',
      'Buyer minimum 1% of the purchase price from their own funds.',
      'Household annual income limit of $165,000.',
      'Do not currently own other residential real estate, and have not owned any in the past 3 years.',
      'If liquid assets are more than $40,000, the amount over $40,000 must be applied toward the purchase before assistance. Liquid assets include checking and savings balances, certificates of deposit, stocks, bonds, and similar holdings. Life insurance and tax-advantaged accounts are excluded, including retirement accounts (401(k), IRA, and pension), 529 plans, and health savings accounts.',
      'Maximum debt ratios are 38% front-end and 45% back-end. FHA loans may not exceed 50%.',
      'Complete a HUD-approved 8-hour homebuyer education class.',
    ],
    tags: ['Miramar', '10% up to $30,000', 'Income $165,000', '38% / 45% ratios'],
    gating: { requiresFlorida: true, countyRegex: /broward/i },
  },
  {
    id: 'Tamarac DPA',
    label: 'Tamarac DPA',
    accent: 'tamarac',
    note: 'City of Tamarac homes only • Buyer min. 1% own funds • Assistance based on income and need',
    assistanceAmount: '$85k • $75k • $40k',
    assistanceSub: 'Up to 50% AMI • Up to 80% AMI • Above 80% through 120% by exception',
    terms: [
      'Forgiven after 15 years, subject to City occupancy and repayment conditions',
      '0% interest and no monthly payment',
      '$2,000 processing fee deducted from assistance at closing',
      'Max price $568,577',
      'No cash back to buyer',
      'Repayment due on sale, transfer, rental, cash-out or non-approved refinance, or non-occupancy',
      'Above 80% through 120% AMI assistance is by City exception, based on need and available funding',
    ],
    eligibility: [
      'First-time homebuyer required; applicant and spouse must meet City rules',
      'Property must be within the City of Tamarac and owner-occupied',
      'Complete an 8-hour homebuyer class and one-on-one counseling',
      'Buyer minimum 1% from own funds; no gifts or borrowed funds',
      'Household savings and assets ≤ $40,000',
    ],
    tags: ['50/80/120% AMI tiers', '1% buyer', 'No cash back', 'Forgivable 15 yrs'],
    gating: { countyRegex: /broward/i },
  },
  {
    id: 'Access Zero 5%',
    label: 'Access Zero 5%',
    accent: 'accessZero',
    note: '5% of sales price as a 2nd lien • Rate = first-mortgage rate + 2%',
    assistanceAmount: '5% of sales price',
    assistanceSub: '120-month amortizing 2nd lien at (first rate + 2%)',
    terms: [
      'Repaid over 10 years (120 months)',
      '2nd lien interest = first mortgage note rate + 2%',
      'No state or county restriction',
    ],
    eligibility: [
      'Confirm current overlays with lender',
    ],
    tags: ['First rate + 2%', '120-mo amortizing', '$500 fee'],
  },
  {
    id: 'Access Zero 3.5%',
    label: 'Access Zero 3.5%',
    accent: 'accessZero',
    note: '3.5% of sales price as a 2nd lien • Rate = first-mortgage rate + 2%',
    assistanceAmount: '3.5% of sales price',
    assistanceSub: '120-month amortizing 2nd lien at (first rate + 2%)',
    terms: [
      'Repaid over 10 years (120 months)',
      '2nd lien interest = first mortgage note rate + 2%',
      'No state or county restriction',
    ],
    eligibility: [
      'Confirm current overlays with lender',
    ],
    tags: ['First rate + 2%', '120-mo amortizing', '$500 fee'],
  },
  {
    id: 'Custom DPA Amount',
    label: 'Custom DPA Amount',
    accent: 'flAssist',
    note: 'Enter a custom down payment assistance amount for other programs or scenarios',
    assistanceAmount: 'Custom',
    terms: [
      'User-defined assistance amount',
      'Respects 105% CLTV limit',
    ],
    eligibility: [
      'For programs not listed or special circumstances',
    ],
    tags: ['Custom', 'Flexible'],
  },
];

export function getProgramById(id?: string | null): DpaProgramDef | undefined {
  if (!id) return undefined;
  return DPA_PROGRAMS.find(p => p.id === id);
}

export function isProgramEnabled(p: DpaProgramDef, countyState: string, countyName: string): boolean {
  if (p.gating?.requiresFlorida && countyState !== 'FL') return false;
  if (p.gating?.countyRegex && !p.gating.countyRegex.test(countyName)) return false;
  return true;
}


/** MIMA application: assistance is capped at 10% of purchase price or $30,000. */
export function getMimaAssistanceAmount(purchasePrice?: number): number {
  const safePrice = purchasePrice != null && Number.isFinite(purchasePrice) ? Math.max(0, purchasePrice) : 0;
  return Math.min(safePrice * 0.1, 30000);
}

export const HOMETOWN_HEROES_MIN_ASSISTANCE = 10000;
export const HOMETOWN_HEROES_MAX_ASSISTANCE = 35000;

/** Hometown Heroes: 5% of the first mortgage loan amount, at least $10,000 and at most $35,000. */
export function getHometownHeroesAssistanceAmount(loanAmount?: number): number {
  const safeLoan = loanAmount != null && Number.isFinite(loanAmount) ? Math.max(0, loanAmount) : 0;
  if (safeLoan <= 0) return 0;
  return Math.min(
    Math.max(Math.round(safeLoan * 0.05), HOMETOWN_HEROES_MIN_ASSISTANCE),
    HOMETOWN_HEROES_MAX_ASSISTANCE,
  );
}

/** Explains when the Hometown Heroes minimum or maximum replaces the plain 5% amount. */
export function getHometownHeroesLimitNote(loanAmount?: number): string | null {
  const safeLoan = loanAmount != null && Number.isFinite(loanAmount) ? Math.max(0, loanAmount) : 0;
  if (safeLoan <= 0) return null;
  const fivePercent = Math.round(safeLoan * 0.05);
  const money = (value: number) => `$${value.toLocaleString('en-US')}`;
  if (fivePercent < HOMETOWN_HEROES_MIN_ASSISTANCE) {
    return `5% of the ${money(safeLoan)} loan is ${money(fivePercent)}, so the ${money(HOMETOWN_HEROES_MIN_ASSISTANCE)} program minimum applies.`;
  }
  if (fivePercent > HOMETOWN_HEROES_MAX_ASSISTANCE) {
    return `5% of the ${money(safeLoan)} loan is ${money(fivePercent)}, so the ${money(HOMETOWN_HEROES_MAX_ASSISTANCE)} program maximum applies.`;
  }
  return null;
}
