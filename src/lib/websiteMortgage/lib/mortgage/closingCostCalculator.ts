import { calculateTemporaryBuydown, type TemporaryBuydownOptions } from './temporaryBuydown';
// src/lib/mortgage/closingCostCalculator.ts
// Closing cost and cash to close calculations for CRM Payment Calculator

import { getHometownHeroesAssistanceAmount, getMimaAssistanceAmount } from '../../dpa/programs';
import { roundMortgageAmount, mortgageRoundingCash } from '../../utils/mortgageRounding';
import type { LoanType } from '../../utils/calculateMI';
import { getFhaAprClosingCharges } from '../../utils/fhaApr';
import { FL } from '../../utils/states/FL';
import { tryGetStateModel, isStateSupported, SUPPORTED_GEO_STATES } from '../../utils/states/index';

const fl = new FL();

// States whose closing-cost math is implemented (FL legacy + ported GeoState models).
export const CLOSING_COST_SUPPORTED_STATES = ['FL', ...SUPPORTED_GEO_STATES] as const;
export type ClosingCostSupportedState = typeof CLOSING_COST_SUPPORTED_STATES[number];

export const REVIEWED_CLOSING_COST_STATES = ['FL', 'MD', 'TN', 'GA'] as const;
export const CLOSING_COST_FORMULA_REVIEWED_THROUGH = 'September 2026';
export type ClosingCostFormulaStatus = 'reviewed' | 'legacy' | 'fallback' | 'quoted';

/**
 * Title and government charges quoted by an outside fee service (LodeStar)
 * for a state other than Florida. The caller fetches the quote; the
 * calculator stays synchronous and only swaps these amounts in.
 */
export type ClosingCostFeeItem = { name: string; amount: number };

export type ExternalStateClosingCosts = {
  /** 2-letter state the quote was priced for. Ignored unless it matches the scenario. */
  state: string;
  transactionType: 'purchase' | 'refinance';
  /** Loan policy premium paid by the borrower. */
  lendersTitle: number;
  /** Owner's policy premium paid by the borrower. */
  ownersTitleBuyer: number;
  /** Mortgage, intangible and recordation taxes paid by the borrower. */
  mortgageTax: number;
  /** Deed and transfer taxes customarily paid by the buyer. */
  buyerTransferTax: number;
  /** Deed and transfer taxes customarily paid by the seller. */
  sellerTransferTax: number;
  /** Borrower title agent charges: settlement, search, endorsements and similar. */
  titleAgentFees?: number;
  /** County recording charges for the deed and mortgage. */
  recordingFees?: number;
  /** The named lines behind those two totals, for display. */
  titleAgentFeeItems?: ClosingCostFeeItem[];
  recordingFeeItems?: ClosingCostFeeItem[];
  /** The named tax lines behind the three tax totals above, for display. Each list adds up to its total. */
  mortgageTaxItems?: ClosingCostFeeItem[];
  buyerTransferTaxItems?: ClosingCostFeeItem[];
  sellerTransferTaxItems?: ClosingCostFeeItem[];
  /**
   * What the quote was priced on. When present, the quote is ignored unless the
   * scenario still has the same county, loan amount and sales price, so a saved
   * quote can never be applied to different numbers.
   */
  county?: string;
  loanAmount?: number;
  salesPrice?: number;
  retrievedAt?: string;
};

export type ClosingCostFormulaDisclosure = {
  status: ClosingCostFormulaStatus;
  label: string;
  detail: string;
  reviewedThrough: string | null;
};

const REVIEWED_CLOSING_COST_STATE_SET = new Set<string>(REVIEWED_CLOSING_COST_STATES);

export function getClosingCostFormulaDisclosure(
  state: string | null | undefined
): ClosingCostFormulaDisclosure {
  const normalizedState = state?.trim().toUpperCase() || '';
  if (REVIEWED_CLOSING_COST_STATE_SET.has(normalizedState)) {
    return {
      status: 'reviewed',
      label: `${normalizedState}-specific costs reviewed`,
      detail: `State title and transfer-tax formulas reviewed through ${CLOSING_COST_FORMULA_REVIEWED_THROUGH}.`,
      reviewedThrough: CLOSING_COST_FORMULA_REVIEWED_THROUGH,
    };
  }
  if (normalizedState && isStateSupported(normalizedState)) {
    return {
      status: 'legacy',
      label: `${normalizedState} state estimate available`,
      detail: 'Uses an older state schedule that has not been reviewed; actual title and government charges may differ.',
      reviewedThrough: null,
    };
  }
  return {
    status: 'fallback',
    label: normalizedState
      ? `${normalizedState} formula unavailable — Florida placeholder`
      : 'Property state missing — Florida placeholder',
    detail: 'Florida title and tax estimates are being used and may differ significantly from actual costs.',
    reviewedThrough: null,
  };
}

export type ClosingCostStateOptionGroup<T> = {
  status: ClosingCostFormulaStatus;
  label: string;
  options: T[];
};

export function groupClosingCostStateOptions<T extends { code: string; name: string }>(
  states: readonly T[],
  options: {
    /** True where purchases outside Florida use a live quote, so only Florida is listed under formulas. */
    quotedOutsideFlorida?: boolean;
  } = {}
): ClosingCostStateOptionGroup<T>[] {
  if (options.quotedOutsideFlorida) {
    const byName = (left: T, right: T) => left.name.localeCompare(right.name);
    return [
      { status: 'reviewed', label: 'Florida formulas', options: states.filter((state) => state.code === 'FL') },
      {
        status: 'quoted',
        label: 'Live quote for title and transfer taxes',
        options: states.filter((state) => state.code !== 'FL').sort(byName),
      },
    ];
  }
  const reviewedOrder = new Map<string, number>(
    REVIEWED_CLOSING_COST_STATES.map((code, index) => [code, index])
  );
  const groups: Array<{ status: ClosingCostFormulaStatus; label: string }> = [
    { status: 'reviewed', label: 'Reviewed state formulas' },
    { status: 'legacy', label: 'State estimates (not yet reviewed)' },
    { status: 'fallback', label: 'Not configured — Florida placeholder' },
  ];

  return groups.map((group) => ({
    ...group,
    options: states
      .filter((state) => getClosingCostFormulaDisclosure(state.code).status === group.status)
      .sort((left, right) => {
        if (group.status === 'reviewed') {
          return (reviewedOrder.get(left.code) ?? 999) - (reviewedOrder.get(right.code) ?? 999);
        }
        return left.name.localeCompare(right.name);
      }),
  }));
}

export function isClosingCostStateSupported(state: string | null | undefined): boolean {
  const normalizedState = state?.trim().toUpperCase();
  if (!normalizedState) return false;
  return normalizedState === 'FL' || isStateSupported(normalizedState);
}

export type ClosingCostFees = {
  underwritingFee: number;
  processingFee: number;
  appraisalFee: number;
  taxServiceFee: number;
  floodCertFee: number;
  surveyFee: number;
  titleClosingFee: number;
  ownersTitleFee: number;
  titleSearchFee: number;
  endorsements: number;
  recordingFee: number;
  creditReportFee: number;
  realtorFee: number;
  bufferFee: number;
};

export const DEFAULT_FEES: ClosingCostFees = {
  underwritingFee: 695,
  processingFee: 899,
  appraisalFee: 550,
  taxServiceFee: 68,
  floodCertFee: 5,
  surveyFee: 400,
  titleClosingFee: 795,
  ownersTitleFee: 450,
  titleSearchFee: 125,
  endorsements: 300,
  recordingFee: 250,
  creditReportFee: 250,
  realtorFee: 395,
  bufferFee: 250,
};

// Recording charges that differ enough from the generic default to matter.
// Georgia: flat $25 per recorded instrument (O.C.G.A. 15-6-77, since January 1,
// 2020) plus the $10 Georgia Residential Mortgage Act per-loan fee. A purchase
// records a deed and a security deed; a refinance records the security deed.
// North Carolina: $26 for a deed (first 15 pages) and $64 for a deed of trust
// (first 35 pages) under G.S. 161-10(a)(1) and (a)(1a).
const STATE_RECORDING_FEE_DEFAULTS: Readonly<Record<string, { purchase: number; refinance: number }>> = {
  GA: { purchase: 60, refinance: 35 },
  NC: { purchase: 90, refinance: 64 },
};

export function getDefaultRecordingFee(
  state: string | null | undefined,
  transactionType: 'purchase' | 'refinance' = 'purchase'
): number {
  const stateDefaults = STATE_RECORDING_FEE_DEFAULTS[state?.trim().toUpperCase() || ''];
  return stateDefaults ? stateDefaults[transactionType] : DEFAULT_FEES.recordingFee;
}

/** Default fees for a property state: the generic defaults with that state's recording charge. */
export function getDefaultClosingCostFees(
  state: string | null | undefined,
  transactionType: 'purchase' | 'refinance' = 'purchase'
): ClosingCostFees {
  return { ...DEFAULT_FEES, recordingFee: getDefaultRecordingFee(state, transactionType) };
}

export type DpaProgram = 
  | 'PHCD'
  | 'MDEAT'
  | 'Broward County HPA'
  | 'FL Assist 10k Bond'
  | 'FL Assist 10k TBA'
  | 'FL HLP 12,500 Bond'
  | 'FL HLP 12,500 TBA'
  | 'Hometown Heroes Bond'
  | 'Hometown Heroes TBA'
  | 'FL Plus TBA 3% 4% 5%'
  | 'MIMA'
  | 'Tamarac DPA'
  | 'City of Homestead DPA'
  | 'City of Miami FTHB'
  | 'Access Zero 5%'
  | 'Access Zero 3.5%'
  | 'Custom DPA Amount'
  | '';

// FL DPA programs that are exempt from intangible tax
export const EXEMPT_FL_DPA_PROGRAMS: DpaProgram[] = [
  'FL Assist 10k Bond',
  'FL Assist 10k TBA',
  'FL HLP 12,500 Bond',
  'FL HLP 12,500 TBA',
  'Hometown Heroes Bond',
  'Hometown Heroes TBA',
  'FL Plus TBA 3% 4% 5%',
];

// Bond programs that have $675 fee (vs $500 for others)
export const BOND_PROGRAMS: DpaProgram[] = [
  'FL Assist 10k Bond',
  'FL Assist 10k TBA',
  'FL HLP 12,500 Bond',
  'FL HLP 12,500 TBA',
  'Hometown Heroes Bond',
  'Hometown Heroes TBA',
  'FL Plus TBA 3% 4% 5%',
];

function normalizeFinancedFeeRate(financedFeeRate?: number) {
  return typeof financedFeeRate === 'number' && Number.isFinite(financedFeeRate) && financedFeeRate > 0
    ? financedFeeRate
    : 0;
}

function roundCurrency(value: number): number {
  return parseFloat(value.toFixed(2));
}

export function getLoanAmountExcludingFinancedFee(loanAmount: number, financedFeeRate?: number): number {
  const safeLoanAmount = Math.max(0, Number.isFinite(loanAmount) ? loanAmount : 0);
  const rate = normalizeFinancedFeeRate(financedFeeRate);
  return rate > 0 ? safeLoanAmount / (1 + rate) : safeLoanAmount;
}

function getLoanAmountIncludingFinancedFee(loanAmount: number, financedFeeRate?: number): number {
  const safeLoanAmount = Math.max(0, Number.isFinite(loanAmount) ? loanAmount : 0);
  const rate = normalizeFinancedFeeRate(financedFeeRate);
  return rate > 0 ? safeLoanAmount * (1 + rate) : safeLoanAmount;
}

export type ClosingCostInput = TemporaryBuydownOptions & {
  /** Cash needed for the fraction excluded by FHA whole-dollar note rounding. */
  mortgageRoundingCash?: number;
  loanAmount: number;
  /** FHA purchase UFMIP is financed unless explicitly paid entirely at closing. */
  fhaFinanceUfmip?: boolean;
  downPaymentAmount?: number;
  discountPointsPct?: number;
  discountPointsBaseAmount?: number;
  miBuyoutEnabled?: boolean;
  miBuyoutCostType?: 'points' | 'dollars';
  miBuyoutCost?: number;
  salesPrice: number;
  county: string;
  /**
   * 2-letter USPS state code (e.g. 'FL', 'GA'). Optional for backward
   * compatibility — when omitted or unsupported, FL formulas are used
   * and the result will have stateIsSupported=false so the UI can warn.
   */
  state?: string;
  /** Purchase is the legacy default. Refinance suppresses purchase-only transfer taxes. */
  transactionType?: 'purchase' | 'refinance';
  /**
   * Quoted title and tax amounts for a state other than Florida. Used only when
   * its state and transaction type match the scenario; it then replaces the
   * built-in formula or the Florida placeholder. Florida always uses its formula.
   */
  externalStateCosts?: ExternalStateClosingCosts | null;
  /** Existing unpaid principal used for state refinance recordation-tax exemptions. */
  existingLoanBalance?: number;
  loanType: LoanType;
  noteRate: number;
  termYears: number;
  annualTax: number;
  annualIns: number;
  annualFloodIns?: number;
  waiveEscrows?: boolean;
  interestOnly?: boolean;
  buyerPaysSellerTransfer: boolean;
  fees?: ClosingCostFees;
  // DPA
  useDpa: boolean;
  dpaProgram: DpaProgram;
  dpaAmount: number;
  // Seller credit
  sellerCreditAmount: number;
  /** Florida seller tax proration; separate from negotiated seller concessions. */
  sellerTaxProrationCreditAmount?: number;
  earnestMoneyDepositAmount?: number;
  grantAmount?: number;
  // New construction: when true, prepaid tax months are calculated from the
  // tax due date relative to the first payment date (similar to refinance).
  // Otherwise, the standard 3 months of taxes are collected.
  isNewConstruction?: boolean;
  taxDueMonth?: number;       // 1-12, defaults to 11 (November)
  taxDueYear?: number;        // 4-digit year, defaults to current/next year
  firstPaymentMonth?: number; // 1-12
  firstPaymentYear?: number;  // 4-digit year
  /** Manual purchase override for property-tax months collected at closing. */
  prepaidTaxMonthsOverride?: number | null;
  /** Manual purchase override for total insurance months collected at closing. */
  prepaidInsuranceMonthsOverride?: number | null;
};

/**
 * Calculate prepaid tax months for a new-construction purchase using the
 * same approach as refinance: collect enough months so that the escrow
 * account has a 2-month cushion when the next tax bill is paid.
 */
export function computeNewConstructionTaxMonths(
  taxDueMonth?: number,
  taxDueYear?: number,
  firstPaymentMonth?: number,
  firstPaymentYear?: number
): number {
  const now = new Date();
  const defaultFirstPayment = new Date(now.getFullYear(), now.getMonth() + 2, 1);

  const fpm =
    typeof firstPaymentMonth === 'number' && Number.isFinite(firstPaymentMonth)
      ? Math.max(1, Math.min(12, Math.round(firstPaymentMonth)))
      : defaultFirstPayment.getMonth() + 1;
  const fpy =
    typeof firstPaymentYear === 'number' && Number.isFinite(firstPaymentYear)
      ? Math.round(firstPaymentYear)
      : defaultFirstPayment.getFullYear();
  const tdm =
    typeof taxDueMonth === 'number' && Number.isFinite(taxDueMonth)
      ? Math.max(1, Math.min(12, Math.round(taxDueMonth)))
      : 11;
  const tdy =
    typeof taxDueYear === 'number' && Number.isFinite(taxDueYear)
      ? Math.round(taxDueYear)
      : fpy;

  const firstPaymentDate = new Date(fpy, fpm - 1, 1);
  const taxDueDate = new Date(tdy, tdm - 1, 1);
  let monthsBetween =
    (taxDueDate.getFullYear() - firstPaymentDate.getFullYear()) * 12 +
    (taxDueDate.getMonth() - firstPaymentDate.getMonth()) +
    1;
  if (monthsBetween <= 0) monthsBetween += 12;
  return Math.max(0, 14 - monthsBetween);
}

function normalizePrepaidMonthOverride(
  value: number | null | undefined,
  minimum: number
): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.max(minimum, Math.round(value));
}

export function resolvePurchasePrepaidMonths(
  input: Pick<
    ClosingCostInput,
    | 'isNewConstruction'
    | 'taxDueMonth'
    | 'taxDueYear'
    | 'firstPaymentMonth'
    | 'firstPaymentYear'
    | 'prepaidTaxMonthsOverride'
    | 'prepaidInsuranceMonthsOverride'
    | 'waiveEscrows'
  >
): { taxMonths: number; insuranceMonths: number } {
  if (input.waiveEscrows === true) {
    return { taxMonths: 0, insuranceMonths: 12 };
  }

  const calculatedTaxMonths = input.isNewConstruction
    ? computeNewConstructionTaxMonths(
        input.taxDueMonth,
        input.taxDueYear,
        input.firstPaymentMonth,
        input.firstPaymentYear
      )
    : 3;

  return {
    taxMonths:
      normalizePrepaidMonthOverride(input.prepaidTaxMonthsOverride, 0) ??
      calculatedTaxMonths,
    insuranceMonths:
      normalizePrepaidMonthOverride(input.prepaidInsuranceMonthsOverride, 12) ??
      15,
  };
}

export type ClosingCostResult = {
  fhaCashUfmip?: number;
  usdaUpfrontFee?: number;
  usdaCashGuaranteeFee?: number;
  usdaTechnologyFee?: number;
  usdaFinancedClosingCosts?: number;
  // Closing costs breakdown
  lenderFees: number;
  titleFees: number;
  titleBaseFees: number;
  /** Set only when a quote supplied the title agent charges in titleBaseFees, with the named lines behind them. */
  quotedTitleAgentFees?: number;
  quotedTitleAgentFeeItems?: ClosingCostFeeItem[];
  /** Set only when a quote supplied the recording charges in titleBaseFees, with the named lines behind them. */
  quotedRecordingFees?: number;
  quotedRecordingFeeItems?: ClosingCostFeeItem[];
  /**
   * Set only when a quote named the tax lines and they add up to the total shown.
   * The transfer tax lines are the buyer's, plus the seller's when the buyer pays them.
   */
  quotedMortgageTaxItems?: ClosingCostFeeItem[];
  quotedTransferTaxItems?: ClosingCostFeeItem[];
  lendersTitle: number;
  ownersTitleBuyerSide: number;
  governmentFees: number;
  discountPointsAmount: number;
  miBuyoutAmount: number;
  intangibleTax: number;
  deedTax: number;
  sellerTransferTaxAmount: number;
  dpaProgramFee: number;
  closingCostsTotal: number;
  temporaryBuydownCost?: number;
  // Prepaids
  prepaidTaxes: number;
  prepaidInsurance: number;
  prepaidFloodInsurance: number;
  prepaidInterest: number;
  prepaidsTotal: number;
  prepaidTaxMonths: number;
  prepaidInsuranceMonths: number;
  // Credits
  sellerCredit: number;
  sellerTaxProrationCredit: number;
  dpaCredit: number;
  earnestMoneyDeposit: number;
  grant: number;
  totalCredits: number;
  // Cash to close
  downPayment: number;
  cashToClose: number;
  mortgageRoundingCash?: number;
  // State tax details
  isIntangibleExempt: boolean;
  isDeedExempt: boolean;
  /** Resolved state code used for the calculation. */
  stateUsed: string;
  /** True if `state` had real formulas; false if we fell back to FL. */
  stateIsSupported: boolean;
  /** Review status for explaining the quality/source of the state estimate. */
  formulaStatus: ClosingCostFormulaStatus;
  formulaStatusLabel: string;
  formulaStatusDetail: string;
  formulaReviewedThrough: string | null;
  // APR-relevant prepaid finance charges (Reg Z style, excluding bonafide 3rd-party
  // and government recording/transfer taxes). Used by aprCalculator.
  aprFees: number;
};

function resolveExternalStateCosts(
  costs: ExternalStateClosingCosts | null | undefined,
  requestedState: string,
  transactionType: 'purchase' | 'refinance',
  scenario: { county?: string | null; loanAmount: number; salesPrice: number }
): ExternalStateClosingCosts | null {
  // Florida keeps its own formula: it carries the DPA exemptions and the
  // county rules for who pays owner's title, which a quote does not know.
  // Quotes can come from saved calculator state, so the shape is not trusted.
  if (!costs || typeof costs !== 'object' || !requestedState || requestedState === 'FL') return null;
  if (typeof costs.state !== 'string' || costs.state.trim().toUpperCase() !== requestedState) return null;
  if (costs.transactionType !== transactionType) return null;
  const sameAmount = (quoted: unknown, current: number) =>
    quoted === undefined || (typeof quoted === 'number' && Number.isFinite(quoted) && Math.abs(quoted - current) < 1);
  if (!sameAmount(costs.loanAmount, scenario.loanAmount)) return null;
  if (transactionType === 'purchase' && !sameAmount(costs.salesPrice, scenario.salesPrice)) return null;
  if (
    costs.county !== undefined &&
    (typeof costs.county !== 'string' ||
      costs.county.trim().toLowerCase() !== (scenario.county || '').trim().toLowerCase())
  ) return null;
  const amount = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? roundCurrency(value) : 0;
  const feeItems = (value: unknown): ClosingCostFeeItem[] =>
    (Array.isArray(value) ? value : [])
      .filter((item): item is ClosingCostFeeItem =>
        Boolean(item) && typeof item === 'object' && typeof (item as ClosingCostFeeItem).name === 'string')
      .map((item) => ({ name: item.name.slice(0, 80), amount: amount(item.amount) }))
      .filter((item) => item.amount > 0)
      .slice(0, 40);
  return {
    state: requestedState,
    transactionType,
    lendersTitle: amount(costs.lendersTitle),
    ownersTitleBuyer: amount(costs.ownersTitleBuyer),
    mortgageTax: amount(costs.mortgageTax),
    buyerTransferTax: amount(costs.buyerTransferTax),
    sellerTransferTax: amount(costs.sellerTransferTax),
    titleAgentFees: amount(costs.titleAgentFees),
    recordingFees: amount(costs.recordingFees),
    titleAgentFeeItems: feeItems(costs.titleAgentFeeItems),
    recordingFeeItems: feeItems(costs.recordingFeeItems),
    mortgageTaxItems: feeItems(costs.mortgageTaxItems),
    buyerTransferTaxItems: feeItems(costs.buyerTransferTaxItems),
    sellerTransferTaxItems: feeItems(costs.sellerTransferTaxItems),
  };
}

/** True when a quote would be applied to this scenario. */
export function isExternalStateCostsCurrent(
  costs: ExternalStateClosingCosts | null | undefined,
  scenario: { state?: string | null; county?: string | null; transactionType?: 'purchase' | 'refinance'; loanAmount: number; salesPrice: number }
) {
  return resolveExternalStateCosts(
    costs,
    (scenario.state || '').trim().toUpperCase(),
    scenario.transactionType ?? 'purchase',
    scenario
  ) !== null;
}

export function calculateClosingCosts(input: ClosingCostInput): ClosingCostResult {
  const transactionType = input.transactionType ?? 'purchase';
  const fees = input.fees || getDefaultClosingCostFees(input.state, transactionType);
  const requestedDiscountPointsBaseAmount =
    typeof input.discountPointsBaseAmount === 'number' && Number.isFinite(input.discountPointsBaseAmount)
      ? input.discountPointsBaseAmount
      : input.loanAmount;
  const discountPointsCalculationAmount =
    input.loanType === 'FHA' || input.loanType === 'VA'
      ? input.loanAmount
      : requestedDiscountPointsBaseAmount;
  const discountPointsPct =
    typeof input.discountPointsPct === 'number' && Number.isFinite(input.discountPointsPct)
      ? input.discountPointsPct
      : 0;
  const discountPointsAmount = discountPointsCalculationAmount * (discountPointsPct / 100);
  const miBuyoutCost =
    typeof input.miBuyoutCost === 'number' && Number.isFinite(input.miBuyoutCost)
      ? Math.max(0, input.miBuyoutCost)
      : 0;
  const miBuyoutAmount = input.loanType === 'Conventional' && input.miBuyoutEnabled === true
    ? input.miBuyoutCostType === 'dollars'
      ? miBuyoutCost
      : discountPointsCalculationAmount * (miBuyoutCost / 100)
    : 0;
  
  // Check if using exempt FL DPA program
  const usesExemptFlDpaProgram = input.useDpa && EXEMPT_FL_DPA_PROGRAMS.includes(input.dpaProgram);
  
  // Lender fees
  const lenderFees = 
    fees.underwritingFee + 
    fees.processingFee + 
    fees.appraisalFee + 
    fees.taxServiceFee + 
    fees.floodCertFee + 
    fees.creditReportFee +
    fees.realtorFee +
    fees.bufferFee;
  
  // Resolve state model. Anything not in SUPPORTED_GEO_STATES (including
  // empty/undefined) falls back to FL and flags stateIsSupported=false.
  const requestedState = (input.state || '').trim().toUpperCase();
  const stateIsSupported = requestedState === 'FL' || isStateSupported(requestedState);
  const useFl = requestedState === '' || requestedState === 'FL' || !isStateSupported(requestedState);
  const stateModel = useFl ? null : tryGetStateModel(requestedState, input.county);
  const stateUsed = useFl ? 'FL' : requestedState;
  const quotedCosts = resolveExternalStateCosts(input.externalStateCosts, requestedState, transactionType, {
    county: input.county,
    loanAmount: input.loanAmount,
    salesPrice: input.salesPrice,
  });
  const formulaDisclosure: ClosingCostFormulaDisclosure = quotedCosts
    ? {
        status: 'quoted',
        label: `${requestedState} title and transfer taxes quoted`,
        detail: 'Title premium, title agent and recording fees and transfer taxes come from a live quote for this county; actual charges may differ.',
        reviewedThrough: null,
      }
    : getClosingCostFormulaDisclosure(requestedState);
  const isExemptFlDpa = useFl && usesExemptFlDpaProgram;
  const requireStateModel = () => {
    if (!stateModel) throw new Error(`State "${requestedState}" does not have a closing-cost model.`);
    return stateModel;
  };

  // Title fees
  const lendersTitle = input.loanAmount <= 0
    ? 0
    : quotedCosts
      ? quotedCosts.lendersTitle
    : useFl
      ? fl.getLendersTitle(input.loanAmount)
      : requireStateModel().getLendersTitle(input.loanAmount, input.salesPrice, transactionType);
  // Owner's title buyer-side currently only modeled for FL (Miami-Dade / Broward).
  const ownersTitleBuyerSide = quotedCosts
    ? quotedCosts.ownersTitleBuyer
    : useFl && fl.buyerPaysOwnersTitle(input.county) ? fees.ownersTitleFee : 0;
  // A quote's title agent and recording charges replace those fee settings. A
  // quote that carries none leaves the settings in place, so the lines never drop
  // to zero. The survey is never part of a quote.
  const quotedTitleAgentFees = quotedCosts?.titleAgentFees || undefined;
  const quotedRecordingFees = quotedCosts?.recordingFees || undefined;
  const titleAgentFees = quotedTitleAgentFees ?? fees.titleClosingFee + fees.titleSearchFee + fees.endorsements;
  const recordingFees = quotedRecordingFees ?? fees.recordingFee;
  const titleBaseFees = fees.surveyFee + titleAgentFees + recordingFees;
  const titleFees = titleBaseFees + ownersTitleBuyerSide + lendersTitle;
  
  // Government/State fees
  // Intangible Tax - Exempt for FL DPA programs (FL-only rule).
  const existingLoanBalance =
    typeof input.existingLoanBalance === 'number' && Number.isFinite(input.existingLoanBalance)
      ? Math.max(0, input.existingLoanBalance)
      : 0;
  const stateTaxBasis = requestedState === 'MD'
    ? transactionType === 'refinance'
      ? Math.max(0, input.loanAmount - existingLoanBalance)
      : input.salesPrice
    : input.loanAmount;
  const calculatedIntangibleTax = quotedCosts
    ? quotedCosts.mortgageTax
    : useFl
    ? (isExemptFlDpa ? 0 : fl.getIntangibleTax(input.loanAmount))
    : requireStateModel().getIntangibleTax(stateTaxBasis);
  // Maryland presumes an even buyer/seller split for purchase recordation tax.
  // The seller-transfer option below applies only to state/local transfer tax.
  // A quote already reports the borrower's share.
  const intangibleTax = !quotedCosts && requestedState === 'MD' && transactionType === 'purchase'
    ? roundCurrency(calculatedIntangibleTax * 0.5)
    : roundCurrency(calculatedIntangibleTax);

  // Transfer Taxes
  // For FL DPA programs: Buyer transfer tax is ALWAYS exempt;
  // Seller transfer tax is included only if checkbox is checked.
  const calculateDeedTax = (includeSellerTransfer: boolean) => {
    if (quotedCosts) {
      return quotedCosts.buyerTransferTax + (includeSellerTransfer ? quotedCosts.sellerTransferTax : 0);
    }
    if (transactionType === 'refinance' && !useFl) return 0;
    if (useFl) {
      if (isExemptFlDpa) {
        return includeSellerTransfer
          ? fl.getDeedTax(0, true, input.salesPrice, input.county)
          : 0;
      }
      return fl.getDeedTax(
        input.loanAmount,
        transactionType === 'purchase' && includeSellerTransfer,
        transactionType === 'purchase' ? input.salesPrice : 0,
        input.county
      );
    }
    if (requestedState === 'MD') {
      const totalTransferTax =
        requireStateModel().getDeedTax(input.loanAmount, includeSellerTransfer, input.salesPrice) +
        requireStateModel().getStateTransferTax(input.salesPrice);
      return roundCurrency(totalTransferTax * (includeSellerTransfer ? 1 : 0.5));
    }
    return requireStateModel().getDeedTax(input.loanAmount, includeSellerTransfer, input.salesPrice);
  };
  const deedTax = roundCurrency(calculateDeedTax(input.buyerPaysSellerTransfer));
  const sellerTransferTaxAmount = roundCurrency(
    Math.max(0, calculateDeedTax(true) - calculateDeedTax(false))
  );
  
  const governmentFees = intangibleTax + deedTax;

  // The named tax lines, shown only when they add up to the totals above, so a
  // quote without names (or with more lines than are kept) shows the single rows.
  const namedTaxLines = (items: ClosingCostFeeItem[], total: number) =>
    items.length > 0 && Math.abs(items.reduce((sum, item) => sum + item.amount, 0) - total) < 0.05 ? items : undefined;
  const quotedMortgageTaxItems = quotedCosts
    ? namedTaxLines(quotedCosts.mortgageTaxItems ?? [], intangibleTax)
    : undefined;
  const quotedTransferTaxItems = quotedCosts
    ? namedTaxLines(
        [
          ...(quotedCosts.buyerTransferTaxItems ?? []),
          ...(input.buyerPaysSellerTransfer ? quotedCosts.sellerTransferTaxItems ?? [] : []),
        ],
        deedTax
      )
    : undefined;
  
  // DPA Program Fee
  const dpaProgramFee = input.useDpa && input.dpaProgram
    ? (BOND_PROGRAMS.includes(input.dpaProgram) ? 675 : 500)
    : 0;
  
  const fhaCashUfmip = input.loanType === 'FHA' && transactionType === 'purchase' && input.fhaFinanceUfmip === false
    ? Math.max(0, input.discountPointsBaseAmount ?? input.loanAmount) * 0.0175
    : 0;
  const closingCostsTotal = lenderFees + titleFees + governmentFees + dpaProgramFee + fhaCashUfmip;

  // Prepaid finance charges that typically factor into APR under Reg Z.
  // Excludes bonafide 3rd-party (appraisal, flood cert, credit report),
  // government recording/transfer taxes, and owner's title.
  const aprFees = input.loanType === 'FHA'
    ? getFhaAprClosingCharges({ fees, discountPointsAmount, dpaProgramFee, cashUfmip: fhaCashUfmip })
    :
    fees.underwritingFee +
    fees.processingFee +
    fees.taxServiceFee +
    fees.realtorFee +
    fees.titleClosingFee +
    discountPointsAmount +
    miBuyoutAmount +
    dpaProgramFee + fhaCashUfmip;
  
  // Prepaids (taxes, 15 mo insurance, 15 days interest).
  // If escrows are waived, we still collect the 12-month insurance policy;
  // only the tax/insurance escrow reserves are removed.
  // Default tax collection is 3 months. For new construction we collect based
  // on the property tax due date relative to the first payment date (same
  // approach as refinance) so the escrow has the standard 2-month cushion
  // when the bill is paid.
  const monthlyTax = input.annualTax / 12;
  const monthlyIns = input.annualIns / 12;
  const prepaidMonths = resolvePurchasePrepaidMonths(input);
  const prepaidTaxes = monthlyTax * prepaidMonths.taxMonths;
  const prepaidInsurance = monthlyIns * prepaidMonths.insuranceMonths;
  const prepaidInterest = input.loanAmount * (input.noteRate / 100 / 365) * 15;
  const prepaidFloodInsurance = Math.max(0, input.annualFloodIns ?? 0) / 12 * prepaidMonths.insuranceMonths;
  const buydown = calculateTemporaryBuydown({ ...input, noteRatePct: input.noteRate });
  const temporaryBuydownCost = buydown.totalSubsidy;
  const prepaidsTotal = prepaidTaxes + prepaidInsurance + prepaidFloodInsurance + prepaidInterest + temporaryBuydownCost;
  
  // Credits
  const sellerCredit = input.sellerCreditAmount;
  const sellerTaxProrationCredit = Math.max(0, input.sellerTaxProrationCreditAmount ?? 0);
  const dpaCredit = input.useDpa && input.dpaAmount > 0 ? input.dpaAmount : 0;
  const earnestMoneyDeposit = Math.max(0, input.earnestMoneyDepositAmount ?? 0);
  const grant = Number.isFinite(input.grantAmount) ? Math.max(0, input.grantAmount ?? 0) : 0;
  const totalCredits = sellerCredit + sellerTaxProrationCredit + dpaCredit + earnestMoneyDeposit + grant;
  
  // Cash to close
  const downPayment =
    typeof input.downPaymentAmount === 'number' && Number.isFinite(input.downPaymentAmount)
      ? input.downPaymentAmount
      : input.salesPrice - input.loanAmount;
  const cashToClose =
    downPayment + closingCostsTotal + discountPointsAmount + miBuyoutAmount + prepaidsTotal + (input.mortgageRoundingCash ?? 0) - totalCredits;
  
  return {
    ...(fhaCashUfmip > 0 ? { fhaCashUfmip } : {}),
    lenderFees,
    titleFees,
    titleBaseFees,
    // Present only when a quote supplied them, so results without a quote keep their shape.
    ...(quotedTitleAgentFees !== undefined
      ? { quotedTitleAgentFees, quotedTitleAgentFeeItems: quotedCosts?.titleAgentFeeItems ?? [] }
      : {}),
    ...(quotedRecordingFees !== undefined
      ? { quotedRecordingFees, quotedRecordingFeeItems: quotedCosts?.recordingFeeItems ?? [] }
      : {}),
    ...(quotedMortgageTaxItems ? { quotedMortgageTaxItems } : {}),
    ...(quotedTransferTaxItems ? { quotedTransferTaxItems } : {}),
    lendersTitle,
    ownersTitleBuyerSide,
    governmentFees,
    discountPointsAmount,
    miBuyoutAmount,
    intangibleTax,
    deedTax,
    sellerTransferTaxAmount,
    dpaProgramFee,
    closingCostsTotal,
    prepaidTaxes,
    prepaidInsurance,
    prepaidFloodInsurance,
    prepaidInterest,
    prepaidsTotal,
    temporaryBuydownCost,
    prepaidTaxMonths: prepaidMonths.taxMonths,
    prepaidInsuranceMonths: prepaidMonths.insuranceMonths,
    sellerCredit,
    sellerTaxProrationCredit,
    dpaCredit,
    earnestMoneyDeposit,
    grant,
    totalCredits,
    downPayment,
    cashToClose,
    mortgageRoundingCash: input.mortgageRoundingCash ?? 0,
    isIntangibleExempt: isExemptFlDpa,
    isDeedExempt:
      (isExemptFlDpa && !input.buyerPaysSellerTransfer) ||
      (transactionType === 'refinance' && !useFl),
    stateUsed: quotedCosts ? requestedState : stateUsed,
    stateIsSupported: stateIsSupported || quotedCosts !== null,
    formulaStatus: formulaDisclosure.status,
    formulaStatusLabel: formulaDisclosure.label,
    formulaStatusDetail: formulaDisclosure.detail,
    formulaReviewedThrough: formulaDisclosure.reviewedThrough,
    aprFees,
  };
}

/** City of Homestead DPA: up to $30,000 (minimum $1,000), 0% deferred, forgiven after 10 years. */
export const HOMESTEAD_DPA_MAX_ASSISTANCE = 30000;

/** City of Miami FTHB: HUD Basic Subsidy limits by bedroom count; the City sets the amount by need. */
export const CITY_OF_MIAMI_FTHB_BEDROOM_LIMITS = [
  { label: 'Studio', amount: 72088 },
  { label: '1 bed', amount: 82638 },
  { label: '2 bed', amount: 100490 },
  { label: '3 bed', amount: 130002 },
  { label: '4 bed', amount: 142701 },
] as const;

export const CITY_OF_MIAMI_FTHB_MIN_BUYER_FUNDS = 500;

/** HUD HOME purchase price limit used by both city programs (effective 12/1/2025). */
const CITY_DPA_PRICE_LIMITS: Partial<Record<DpaProgram, { cap: number; name: string }>> = {
  'City of Homestead DPA': { cap: 494000, name: 'City of Homestead' },
  'City of Miami FTHB': { cap: 494000, name: 'City of Miami' },
};

/** Warning text when the price is over a city program's limit; the assistance stays in the numbers. */
export function getDpaPriceLimitWarning(program: DpaProgram | null | undefined, salesPrice: number): string | null {
  const limit = program ? CITY_DPA_PRICE_LIMITS[program] : undefined;
  if (!limit || !Number.isFinite(salesPrice) || salesPrice <= limit.cap) return null;
  const money = (value: number) => `$${Math.round(value).toLocaleString('en-US')}`;
  return `The ${money(salesPrice)} price is over the ${money(limit.cap)} ${limit.name} limit. This buyer doesn't qualify for this program unless the price comes down.`;
}

/** Minimum buyer contribution in dollars, for programs whose minimum is not a percentage of price. */
export function getMinBuyerContributionAmount(program: DpaProgram, salesPrice: number, customPct = 0): number {
  const safePrice = Number.isFinite(salesPrice) ? Math.max(0, salesPrice) : 0;
  if (program === 'City of Miami FTHB') return Math.min(CITY_OF_MIAMI_FTHB_MIN_BUYER_FUNDS, safePrice);
  const pct = program === 'Custom DPA Amount' ? customPct : getMinBuyerContributionPct(program);
  return safePrice * (pct / 100);
}

export function getSalesPriceDerivedDpaAmount(program: DpaProgram | null | undefined, salesPrice?: number): number | null {
  const safeSalesPrice = Number.isFinite(salesPrice) && salesPrice != null ? Math.max(0, salesPrice) : 0;
  switch (program) {
    case 'MIMA':
      return getMimaAssistanceAmount(salesPrice);
    case 'Access Zero 5%':
      return Math.round(safeSalesPrice * 0.05);
    case 'Access Zero 3.5%':
      return Math.round(safeSalesPrice * 0.035);
    default:
      return null;
  }
}

export function resolveDpaAssistanceAmount(
  program: DpaProgram | null | undefined,
  amount: number,
  salesPrice?: number,
  loanAmount?: number
): number {
  if ((program === 'Hometown Heroes Bond' || program === 'Hometown Heroes TBA') && loanAmount != null) {
    const safeLoanAmount = Number.isFinite(loanAmount) ? Math.max(0, loanAmount) : 0;
    return getDpaAssistanceOptions(program, safeLoanAmount, salesPrice)[0];
  }
  return getSalesPriceDerivedDpaAmount(program, salesPrice) ?? Math.max(0, amount);
}

// Calculate DPA assistance amounts based on program and loan amount
export function getDpaAssistanceOptions(program: DpaProgram, loanAmount: number, salesPrice?: number): number[] {
  switch (program) {
    case 'PHCD':
      return [35000, 80000, 115000, 135000]; // Standalone DPA/HLP or $80k+$35k / $100k+$35k packages
    case 'MDEAT':
      return [14000, 28000];
    case 'FL Assist 10k Bond':
    case 'FL Assist 10k TBA':
      return [10000];
    case 'FL HLP 12,500 Bond':
    case 'FL HLP 12,500 TBA':
      return [12500];
    case 'Hometown Heroes Bond':
    case 'Hometown Heroes TBA':
      return [getHometownHeroesAssistanceAmount(loanAmount)];
    case 'FL Plus TBA 3% 4% 5%':
      return [
        Math.round(loanAmount * 0.03),
        Math.round(loanAmount * 0.04),
        Math.round(loanAmount * 0.05),
      ];
    case 'MIMA':
      return [getMimaAssistanceAmount(salesPrice)];
    case 'Tamarac DPA':
      return [85000, 75000, 40000];
    case 'City of Homestead DPA':
      return [HOMESTEAD_DPA_MAX_ASSISTANCE];
    case 'City of Miami FTHB':
      return CITY_OF_MIAMI_FTHB_BEDROOM_LIMITS.map(limit => limit.amount);
    case 'Access Zero 5%':
    case 'Access Zero 3.5%':
      return [getSalesPriceDerivedDpaAmount(program, salesPrice) ?? 0];
    case 'Broward County HPA':
    case 'Custom DPA Amount':
      return []; // User selects city or enters custom amount
    default:
      return [];
  }
}

// Get minimum buyer contribution percentage for DPA program
export function getMinBuyerContributionPct(program: DpaProgram): number {
  switch (program) {
    case 'PHCD':
    case 'MIMA':
    case 'Tamarac DPA':
      return 1; // 1%
    case 'Broward County HPA':
    case 'City of Homestead DPA':
      return 3; // 3%
    case 'Custom DPA Amount':
      return 0; // User can set
    default:
      return 0; // No minimum
  }
}

export function getStrictestDpaAdjustmentProgram(primaryProgram: DpaProgram, secondaryProgram?: DpaProgram): DpaProgram {
  const programs = [primaryProgram, secondaryProgram].filter(Boolean) as DpaProgram[];

  if (programs.includes('Broward County HPA')) return 'Broward County HPA';
  if (programs.includes('City of Homestead DPA')) return 'City of Homestead DPA';
  if (programs.includes('PHCD')) return 'PHCD';
  if (programs.includes('MIMA')) return 'MIMA';
  if (programs.includes('Tamarac DPA')) return 'Tamarac DPA';
  if (programs.includes('City of Miami FTHB')) return 'City of Miami FTHB';

  return primaryProgram || secondaryProgram || '';
}

// Calculate FL HLP monthly payment (3% over 30 years)
export function calculateFlHlpPayment(dpaAmount: number): number {
  if (dpaAmount <= 0) return 0;
  const rate = 0.03 / 12; // 3% annual
  const months = 30 * 12;
  return dpaAmount * (rate * Math.pow(1 + rate, months)) / (Math.pow(1 + rate, months) - 1);
}

// Calculate Access Zero monthly payment.
// 2nd lien is amortized over 120 months at (first-mortgage rate + 2%).
// Pass firstNoteRatePct as a percentage (e.g. 6.5 for 6.5%).
export function calculateAccessZeroPayment(dpaAmount: number, firstNoteRatePct: number): number {
  if (dpaAmount <= 0) return 0;
  const months = 120;
  const annualRate = (firstNoteRatePct + 2) / 100;
  if (annualRate <= 0) return dpaAmount / months;
  const r = annualRate / 12;
  return dpaAmount * (r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
}

// Effective interest rate Access Zero uses for its 2nd lien (first rate + 2%)
export function getAccessZeroRatePct(firstNoteRatePct: number): number {
  return firstNoteRatePct + 2;
}

export function calculateDpaMonthlyPayment(
  program: DpaProgram | null | undefined,
  dpaAmount: number,
  firstNoteRatePct: number,
  customMonthlyPayment = 0
): number {
  if (dpaAmount <= 0) return 0;
  if (program === 'Custom DPA Amount') return Number.isFinite(customMonthlyPayment) ? Math.max(0, customMonthlyPayment) : 0;
  if (program === 'FL HLP 12,500 Bond' || program === 'FL HLP 12,500 TBA') {
    return calculateFlHlpPayment(dpaAmount);
  }
  if (program === 'PHCD') {
    return calculatePhcdPayment(dpaAmount);
  }
  if (program === 'Access Zero 5%' || program === 'Access Zero 3.5%') {
    return calculateAccessZeroPayment(dpaAmount, firstNoteRatePct);
  }

  return 0;
}

export function getDpaSecondLienTerms(
  program: DpaProgram | null | undefined,
  dpaAmount: number,
  firstNoteRatePct: number
): { ratePct: number | null; termYears: number | null } {
  if (dpaAmount <= 0) {
    return { ratePct: null, termYears: null };
  }
  if (program === 'FL HLP 12,500 Bond' || program === 'FL HLP 12,500 TBA') {
    return { ratePct: 3, termYears: 30 };
  }
  if (program === 'PHCD') {
    const ratePct = dpaAmount === 135000 ? 1 : dpaAmount === 80000 || dpaAmount === 115000 ? 2 : null;
    return { ratePct, termYears: ratePct != null ? 30 : null };
  }
  if (program === 'Access Zero 5%' || program === 'Access Zero 3.5%') {
    return { ratePct: getAccessZeroRatePct(firstNoteRatePct), termYears: 10 };
  }

  return { ratePct: null, termYears: null };
}

// Calculate PHCD monthly payment
export function calculatePhcdPayment(dpaAmount: number): number {
  if (dpaAmount <= 0) return 0;
  
  let principal = 0;
  let rate = 0;
  
  if (dpaAmount === 80000 || dpaAmount === 115000) {
    principal = 80000;
    rate = 0.02 / 12; // 2% annual
  } else if (dpaAmount === 135000) {
    principal = 100000;
    rate = 0.01 / 12; // 1% annual
  }
  
  if (principal > 0 && rate > 0) {
    const months = 30 * 12;
    return principal * (rate * Math.pow(1 + rate, months)) / (Math.pow(1 + rate, months) - 1);
  }
  
  return 0;
}

// Calculate DPA-adjusted loan amount based on CLTV limits and min contribution requirements
export type DpaAdjustmentInput = {
  closingCostInput?: ClosingCostInput | ((loanAmount: number) => ClosingCostInput);
  dpaSelection?: unknown;
  salesPrice: number;
  baseLoanAmount: number; // Loan amount before DPA adjustment (may include financed UFMIP / VA funding fee)
  financedFeeRate?: number;
  dpaAmount: number;
  dpaProgram: DpaProgram;
  sellerCreditAmount: number;
  grantAmount?: number;
  estimatedClosingCosts: number;
  estimatedPrepaids: number;
  customMinContributionPct?: number; // For Custom DPA Amount
};

export type DpaAdjustmentResult = {
  sellerCreditTowardContribution?: number;
  grantTowardContribution?: number;
  adjustedLoanAmount: number;
  dpaForCosts: number;
  dpaForLoanReduction: number;
  minBuyerContribution: number;
  appliedSellerCredit: number;
  hasMinContributionReq: boolean;
  isCltvLimited: boolean;
  finalCltv: number;
  finalLtv: number;
};

export function calculateDpaAdjustment(input: DpaAdjustmentInput): DpaAdjustmentResult {
  const {
    salesPrice,
    baseLoanAmount,
    financedFeeRate,
    dpaAmount,
    dpaProgram,
    sellerCreditAmount,
    estimatedClosingCosts,
    estimatedPrepaids,
    customMinContributionPct = 0,
    dpaSelection,
    closingCostInput,
  } = input;

  if (dpaAmount <= 0) {
    const baseLoanForLtv = getLoanAmountExcludingFinancedFee(baseLoanAmount, financedFeeRate);
    return {
      adjustedLoanAmount: baseLoanAmount,
      dpaForCosts: 0,
      dpaForLoanReduction: 0,
      minBuyerContribution: 0,
      appliedSellerCredit: sellerCreditAmount,
      hasMinContributionReq: false,
      isCltvLimited: false,
      finalCltv: salesPrice > 0 ? (baseLoanForLtv / salesPrice) * 100 : 0,
      finalLtv: salesPrice > 0 ? (baseLoanForLtv / salesPrice) * 100 : 0,
    };
  }

  const grantAmount = Number.isFinite(input.grantAmount) ? Math.max(0, input.grantAmount ?? 0) : 0;
  const estimatedTotalCosts = estimatedClosingCosts + estimatedPrepaids;

  // Check if program has minimum buyer contribution requirements
  const isPhcdProgram = dpaProgram === 'PHCD';
  const isCustomDpa = dpaProgram === 'Custom DPA Amount' && customMinContributionPct > 0;
  const isBrowardHpa = dpaProgram === 'Broward County HPA';
  const isMima = dpaProgram === 'MIMA';
  const isTamaracDpa = dpaProgram === 'Tamarac DPA';
  const isHomesteadDpa = dpaProgram === 'City of Homestead DPA';
  const isCityOfMiamiFthb = dpaProgram === 'City of Miami FTHB';
  const hasMinContributionReq = isPhcdProgram || isCustomDpa || isBrowardHpa || isTamaracDpa || isMima
    || isHomesteadDpa || isCityOfMiamiFthb;

  let minBuyerContribution = 0;
  let sellerCreditTowardContribution = 0;
  let grantTowardContribution = 0;
  let appliedSellerCredit = sellerCreditAmount;
  let adjustedLoan = baseLoanAmount;
  let isCltvLimited = false;
  let dpaForCosts = 0;
  let dpaForLoanReduction = 0;

  if (hasMinContributionReq) {
    // Programs WITH minimum contribution requirements
    const minContributionPct = isPhcdProgram ? 0.01
      : (isBrowardHpa || isHomesteadDpa) ? 0.03
      : (isTamaracDpa || isMima) ? 0.01
      : isCityOfMiamiFthb ? 0
      : (customMinContributionPct / 100);

    // City of Miami requires a fixed $500 of the buyer's own money, not a percentage.
    minBuyerContribution = isCityOfMiamiFthb
      ? Math.min(CITY_OF_MIAMI_FTHB_MIN_BUYER_FUNDS, salesPrice)
      : salesPrice * minContributionPct;
    const selection = dpaSelection && typeof dpaSelection === 'object'
      ? dpaSelection as Record<string, unknown> : {};
    const browardCities = [
      ...(selection.dpaProgram === 'Broward County HPA' ? [selection.selectedBrowardCity] : []),
      ...(selection.useSecondDpa === true && selection.secondDpaProgram === 'Broward County HPA'
        ? [selection.selectedSecondBrowardCity] : []),
    ];
    const isHollywood = isBrowardHpa && browardCities.length > 0 &&
      browardCities.every(city => typeof city === 'string' && city.trim().toLowerCase() === 'hollywood');
    if (isHollywood) {
      sellerCreditTowardContribution = Math.max(0, Math.min(sellerCreditAmount, salesPrice * 0.02, estimatedTotalCosts));
      minBuyerContribution -= sellerCreditTowardContribution;
    }

    // Grants count toward the required contribution and are credited once in cash to close.
    // Hollywood reserves 1% for the buyer even when seller credit and grants
    // satisfy the rest of its 3% requirement.
    const ownFundsFloor = isHollywood ? salesPrice * 0.01 : 0;
    grantTowardContribution = Math.min(grantAmount, Math.max(0, minBuyerContribution - ownFundsFloor));
    minBuyerContribution -= grantTowardContribution;

    // Calculate maximum loan based on CLTV limit (105%)
    const maxLoanByCltv = getLoanAmountIncludingFinancedFee(
      (salesPrice * 1.05) - dpaAmount,
      financedFeeRate
    );

    // Apply the credit once to costs; Hollywood also counts up to 2% toward
    // its 3% contribution requirement, while the buyer still supplies at least 1%.
    appliedSellerCredit = sellerCreditAmount;
    
    // Calculate target loan that brings cash to close to min contribution
    // Cash to Close = (Sales Price - Loan) + Costs - DPA - Seller Credit - Grant = minBuyerContribution
    // Loan = Sales Price + Costs - DPA - Seller Credit - Grant - minBuyerContribution
    const targetLoan = getLoanAmountIncludingFinancedFee(
      salesPrice + estimatedTotalCosts - dpaAmount - appliedSellerCredit - grantAmount - minBuyerContribution,
      financedFeeRate
    );
    
    // Use the target loan, but cap by CLTV and the user's entered base loan.
    // DPA rules can reduce the first mortgage, but they should not silently
    // increase it above the loan amount implied by the Inputs tab.
    adjustedLoan = Math.min(targetLoan, maxLoanByCltv, baseLoanAmount);
    adjustedLoan = Math.max(0, adjustedLoan); // Don't go negative

    // Loan-dependent fees and prepaid interest change after the first reduction.
    // Enforce every program's remaining buyer contribution using final costs.
    // Earnest money already paid counts toward the minimum; other credits do not.
    // Reduce principal rather than padding the displayed cash to close.
    if (closingCostInput) {
      const contributionSurplusForLoan = (loan: number) => {
        const costInput = typeof closingCostInput === 'function' ? closingCostInput(loan) : closingCostInput;
        const roundedLoan = roundMortgageAmount(loan, costInput.loanType);
        const principal = getLoanAmountExcludingFinancedFee(loan, financedFeeRate);
        const costs = calculateClosingCosts({
          ...costInput,
          loanAmount: roundedLoan,
          downPaymentAmount: Math.max(0, salesPrice - principal),
          discountPointsBaseAmount: principal,
          mortgageRoundingCash: mortgageRoundingCash(loan, costInput.loanType),
          sellerCreditAmount: appliedSellerCredit,
        });
        const remainingContribution = Math.max(0, minBuyerContribution - costs.earnestMoneyDeposit);
        return costs.cashToClose - remainingContribution;
      };
      if (contributionSurplusForLoan(adjustedLoan) < 0) {
        let low = 0;
        let high = adjustedLoan;
        for (let iteration = 0; iteration < 48; iteration += 1) {
          const middle = (low + high) / 2;
          if (contributionSurplusForLoan(middle) >= 0) low = middle;
          else high = middle;
        }
        adjustedLoan = Math.floor(low * 100) / 100;
      }
    }
    
    // Check if we hit the CLTV limit
    const finalCltvLoan = getLoanAmountExcludingFinancedFee(adjustedLoan, financedFeeRate);
    const finalCltv = salesPrice > 0 ? ((finalCltvLoan + dpaAmount) / salesPrice) * 100 : 0;
    isCltvLimited = finalCltv >= 104.9; // Close to 105%
    
    // Calculate DPA allocation
    const netCosts = Math.max(0, estimatedTotalCosts - appliedSellerCredit - grantAmount);
    dpaForCosts = Math.min(dpaAmount, netCosts);
    dpaForLoanReduction = dpaAmount - dpaForCosts;

  } else {
    // Programs WITHOUT minimum contribution requirements
    // Only reduce loan if it would result in cash back (negative cash to close)

    const baseLoanForCashToClose = getLoanAmountExcludingFinancedFee(baseLoanAmount, financedFeeRate);
    const baseDownPayment = salesPrice - baseLoanForCashToClose;
    const baseCashToClose = baseDownPayment + estimatedTotalCosts - dpaAmount - sellerCreditAmount - grantAmount;

    if (baseCashToClose < 0) {
      // Would result in cash back, so reduce loan to prevent this
      const excessDpa = Math.abs(baseCashToClose);
      adjustedLoan = getLoanAmountIncludingFinancedFee(baseLoanForCashToClose - excessDpa, financedFeeRate);
      dpaForLoanReduction = excessDpa;
      dpaForCosts = dpaAmount - excessDpa;
    } else {
      // No cash back issue, keep original loan amount
      adjustedLoan = baseLoanAmount;
      dpaForCosts = Math.min(dpaAmount, estimatedTotalCosts);
      dpaForLoanReduction = 0;
    }

    // Check CLTV limit
    const currentCltvLoan = getLoanAmountExcludingFinancedFee(adjustedLoan, financedFeeRate);
    const currentCltv = salesPrice > 0 ? ((currentCltvLoan + dpaAmount) / salesPrice) * 100 : 0;
    if (currentCltv > 105) {
      const maxLoanByCltv = getLoanAmountIncludingFinancedFee(
        (salesPrice * 1.05) - dpaAmount,
        financedFeeRate
      );
      if (adjustedLoan > maxLoanByCltv) {
        adjustedLoan = maxLoanByCltv;
        isCltvLimited = true;
      }
    }
  }

  // Ensure loan doesn't go negative
  adjustedLoan = Math.max(0, adjustedLoan);

  // Calculate final CLTV and LTV
  const adjustedLoanForLtv = getLoanAmountExcludingFinancedFee(adjustedLoan, financedFeeRate);
  const finalCltv = salesPrice > 0 ? ((adjustedLoanForLtv + dpaAmount) / salesPrice) * 100 : 0;
  const finalLtv = salesPrice > 0 ? (adjustedLoanForLtv / salesPrice) * 100 : 0;

  return {
    adjustedLoanAmount: adjustedLoan,
    sellerCreditTowardContribution,
    grantTowardContribution,
    dpaForCosts,
    dpaForLoanReduction,
    minBuyerContribution,
    appliedSellerCredit,
    hasMinContributionReq,
    isCltvLimited: isCltvLimited || finalCltv > 105,
    finalCltv,
    finalLtv,
  };
}

// Get available DPA programs for a county
export function getAvailableDpaPrograms(county: string): DpaProgram[] {
  const programs: DpaProgram[] = [];
  
  // County-specific programs
  if (/miami-?dade/i.test(county)) {
    programs.push('PHCD', 'MDEAT', 'City of Homestead DPA', 'City of Miami FTHB');
  }
  if (/broward/i.test(county)) {
    programs.push('Broward County HPA');
    programs.push('Tamarac DPA', 'MIMA');
  }
  
  // Statewide FL programs
  programs.push(
    'FL Assist 10k Bond',
    'FL Assist 10k TBA',
    'FL HLP 12,500 Bond',
    'FL HLP 12,500 TBA',
    'Hometown Heroes Bond',
    'Hometown Heroes TBA',
    'FL Plus TBA 3% 4% 5%',
  );
  
  // Access Zero (available statewide; +2% rate offset and $500 fee apply)
  programs.push('Access Zero 5%', 'Access Zero 3.5%');

  // Custom always available
  programs.push('Custom DPA Amount');
  
  return programs;
}
