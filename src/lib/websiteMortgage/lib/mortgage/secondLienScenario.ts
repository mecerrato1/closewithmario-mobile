// src/lib/mortgage/secondLienScenario.ts
//
// The 2nd lien (HELOC or closed-end second) math: combined loan balance, CLTV, the second
// lien payment, the monthly housing total and the closing cost sheet with its APR. The CRM
// Scenario Builder and the mobile app both run it, so a second lien reads the same on both.
//
// Plain numbers in, plain data out. React-free with relative imports only: the app's sync
// script follows every import of this file and copies it.

import { FL } from '../../utils/states/FL';
import { calculateAPR } from './aprCalculator';

export type SecondLienPaymentType = 'amortizing' | 'interest_only';
export type SecondLienInvestor = 'none' | 'quorum' | 'symmetry' | 'springeq' | 'deephaven' | 'loanDepot';

export type SecondLienFeePreset = {
  originationFee: number;
  processingFee: number;
  creditReportFee: number;
  floodCertFee: number;
  appraisalFee: number;
  taxServiceFee: number;
  titleSearchFee: number;
  titleClosingFee: number;
  recordingFee: number;
  intangibleTaxOverride?: number | null;
};

export const SECOND_LIEN_INVESTOR_OPTIONS: { value: SecondLienInvestor; label: string }[] = [
  { value: 'none', label: 'No Investor (Default Fees)' },
  { value: 'deephaven', label: 'DeepHaven' },
  { value: 'loanDepot', label: 'loanDepot' },
  { value: 'quorum', label: 'Quorum' },
  { value: 'symmetry', label: 'Symmetry' },
  { value: 'springeq', label: 'SpringEQ' },
];

export const SECOND_LIEN_DEFAULT_FEES: SecondLienFeePreset = {
  originationFee: 495,
  processingFee: 799,
  creditReportFee: 144,
  floodCertFee: 5,
  appraisalFee: 28,
  taxServiceFee: 68,
  titleSearchFee: 125,
  titleClosingFee: 495,
  recordingFee: 200,
  intangibleTaxOverride: null,
};

export function getSecondLienInvestorValue(value: unknown): SecondLienInvestor {
  return SECOND_LIEN_INVESTOR_OPTIONS.some((option) => option.value === value)
    ? (value as SecondLienInvestor)
    : 'none';
}

export function getSecondLienInvestorLabel(value: SecondLienInvestor) {
  return SECOND_LIEN_INVESTOR_OPTIONS.find((option) => option.value === value)?.label ?? 'No Investor (Default Fees)';
}

/** The fee sheet an investor's second lien starts from. The amount only matters to Quorum's appraisal. */
export function getSecondLienInvestorPreset(investor: SecondLienInvestor, secondLienAmount: number): SecondLienFeePreset {
  const base = { ...SECOND_LIEN_DEFAULT_FEES };

  switch (investor) {
    case 'quorum':
      return {
        ...base,
        processingFee: 100,
        floodCertFee: 6,
        creditReportFee: 87,
        appraisalFee: secondLienAmount < 400000 ? 0 : 550,
        intangibleTaxOverride: 0,
      };
    case 'symmetry':
      return {
        ...base,
        originationFee: 625,
      };
    case 'springeq':
      return {
        ...base,
        creditReportFee: 26,
        floodCertFee: 8,
        processingFee: 40,
        taxServiceFee: 25,
        appraisalFee: 45,
        recordingFee: 80,
        titleClosingFee: 290,
      };
    case 'deephaven':
      return {
        ...base,
        floodCertFee: 0,
        appraisalFee: 65,
      };
    case 'loanDepot':
      return {
        ...base,
        originationFee: 995,
        creditReportFee: 225,
        floodCertFee: 8,
        taxServiceFee: 23.7,
        titleSearchFee: 80,
        titleClosingFee: 375,
      };
    case 'none':
    default:
      return base;
  }
}

export function calculateAmortizedPayment(loanAmount: number, ratePct: number, termYears: number) {
  const safeLoanAmount = Math.max(0, loanAmount || 0);
  const termMonths = Math.max(1, Math.round((termYears || 0) * 12));
  if (!safeLoanAmount) return 0;
  const monthlyRate = ratePct > 0 ? ratePct / 100 / 12 : 0;
  if (monthlyRate <= 0) return safeLoanAmount / termMonths;
  return (
    safeLoanAmount *
    (monthlyRate * Math.pow(1 + monthlyRate, termMonths)) /
    (Math.pow(1 + monthlyRate, termMonths) - 1)
  );
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

/** The loan being asked for, as numbers: parse typed text before calling. */
export type SecondLienLoanInput = {
  propertyValue: number;
  firstMortgageBalance: number;
  firstMortgagePayment: number;
  secondLienAmount: number;
  /** Note rate as a percent, e.g. 9.5 */
  secondLienRate: number;
  secondLienTermYears: number;
  secondLienPaymentType: SecondLienPaymentType;
  /** Highest combined loan to value the lender allows, as a percent. 0 means no limit. */
  maxCltv: number;
};

export type SecondLienPropertyInput = {
  annualTax: number;
  annualIns: number;
  annualFloodIns: number;
  monthlyHoa: number;
  county: string;
};

/** The fee sheet and the choices on it. Overrides are null while the formula is in use. */
export type SecondLienClosingInput = {
  investor: SecondLienInvestor;
  originationFee: number;
  processingFee: number;
  creditReportFee: number;
  floodCertFee: number;
  appraisalFee: number;
  taxServiceFee: number;
  titleSearchFee: number;
  titleClosingFee: number;
  recordingFee: number;
  discountPoints: number;
  prepaidInterestDays: number;
  debtsPaidOff: number;
  lendersTitleOverride: number | null;
  intangibleTaxOverride: number | null;
  deedTaxOverride: number | null;
};

export type SecondLienScenarioInputs = {
  loan: SecondLienLoanInput;
  property: SecondLienPropertyInput;
  closing: SecondLienClosingInput;
};

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------

export type SecondLienClosingFees = {
  investor: SecondLienInvestor;
  investorLabel: string;
  originationFee: number;
  processingFee: number;
  creditReportFee: number;
  floodCertFee: number;
  appraisalFee: number;
  taxServiceFee: number;
  titleSearchFee: number;
  titleClosingFee: number;
  recordingFee: number;
  discountPoints: number;
  discountPointsAmount: number;
  prepaidInterestDays: number;
  prepaidInterest: number;
  lendersTitleCalculated: number;
  lendersTitleOverride: number | null;
  lendersTitle: number;
  intangibleTaxCalculated: number;
  intangibleTaxOverride: number | null;
  intangibleTax: number;
  deedTaxCalculated: number;
  deedTaxOverride: number | null;
  deedTax: number;
  stateSpecificTotal: number;
  closingCosts: number;
  aprFees: number;
  aprRate: number;
  debtsPaidOff: number;
  cashToBorrower: number;
  cashToClose: number;
  isCashToClose: boolean;
};

export type SecondLienScenarioResult = {
  propertyValue: number;
  firstMortgageBalance: number;
  firstMortgagePayment: number;
  /** The second lien amount. */
  amount: number;
  rate: number;
  maxCltv: number;
  secondLienPayment: number;
  combinedLoanBalance: number;
  cltv: number;
  availableSecondLien: number;
  remainingEquity: number;
  overMaxCltvAmount: number;
  totalMortgagePayment: number;
  totalHousingPayment: number;
  isWithinMaxCltv: boolean;
  closingFees: SecondLienClosingFees;
};

const floridaFees = new FL();

function computeClosingFees(
  figures: { amount: number; propertyValue: number; rate: number },
  closing: SecondLienClosingInput,
  termYears: number,
  county: string
): SecondLienClosingFees {
  const { amount } = figures;
  const lenderTitleCalculated =
    amount >= 250000 || closing.investor === 'deephaven'
      ? floridaFees.getLendersTitle(amount)
      : 0;
  const intangibleTaxCalculated = floridaFees.getIntangibleTax(amount);
  const deedTaxCalculated = floridaFees.getDeedTax(amount, false, figures.propertyValue, county);
  const lendersTitle = closing.lendersTitleOverride ?? lenderTitleCalculated;
  const intangibleTax = closing.intangibleTaxOverride ?? intangibleTaxCalculated;
  const deedTax = closing.deedTaxOverride ?? deedTaxCalculated;
  const stateSpecificTotal = lendersTitle + intangibleTax + deedTax;
  const discountPointsAmount = amount * (closing.discountPoints / 100);
  const prepaidInterest = amount * (Math.max(0, figures.rate) / 100) / 365 * Math.max(0, closing.prepaidInterestDays);
  const closingCosts =
    closing.originationFee +
    discountPointsAmount +
    prepaidInterest +
    closing.creditReportFee +
    closing.floodCertFee +
    closing.titleSearchFee +
    closing.taxServiceFee +
    closing.appraisalFee +
    closing.titleClosingFee +
    closing.recordingFee +
    closing.processingFee +
    stateSpecificTotal;
  const cashToBorrower = amount - closingCosts - Math.max(0, closing.debtsPaidOff);

  // APR-eligible prepaid finance charges per Reg Z §1026.4.
  // Included: origination, processing, tax service (MERS), lender's title,
  // discount points, prepaid interest. Excluded: credit report, appraisal,
  // flood cert, lien/title search, title closing, recording, intangible tax,
  // deed tax (government recording charges and bona-fide third-party fees).
  const aprFees =
    closing.originationFee +
    closing.processingFee +
    closing.taxServiceFee +
    lendersTitle +
    discountPointsAmount +
    prepaidInterest;

  const termMonths = Math.max(1, Math.round((termYears || 30) * 12));
  const aprRate =
    amount > 0 && figures.rate > 0
      ? calculateAPR({
          loanAmount: amount,
          noteRatePct: figures.rate,
          termMonths,
          annualMiRatePct: 0,
          aprFees,
          loanType: 'Jumbo',
        })
      : figures.rate;

  return {
    investor: closing.investor,
    investorLabel: getSecondLienInvestorLabel(closing.investor),
    originationFee: closing.originationFee,
    processingFee: closing.processingFee,
    creditReportFee: closing.creditReportFee,
    floodCertFee: closing.floodCertFee,
    appraisalFee: closing.appraisalFee,
    taxServiceFee: closing.taxServiceFee,
    titleSearchFee: closing.titleSearchFee,
    titleClosingFee: closing.titleClosingFee,
    recordingFee: closing.recordingFee,
    discountPoints: closing.discountPoints,
    discountPointsAmount,
    prepaidInterestDays: closing.prepaidInterestDays,
    prepaidInterest,
    lendersTitleCalculated: lenderTitleCalculated,
    lendersTitleOverride: closing.lendersTitleOverride,
    lendersTitle,
    intangibleTaxCalculated,
    intangibleTaxOverride: closing.intangibleTaxOverride,
    intangibleTax,
    deedTaxCalculated,
    deedTaxOverride: closing.deedTaxOverride,
    deedTax,
    stateSpecificTotal,
    closingCosts,
    aprFees,
    aprRate,
    debtsPaidOff: Math.max(0, closing.debtsPaidOff),
    cashToBorrower,
    cashToClose: Math.max(0, -cashToBorrower),
    isCashToClose: cashToBorrower < 0,
  };
}

/**
 * CLTV, payments and the closing cost sheet for a second lien. The monthly housing total
 * adds the escrowed items (annual tax, insurance and flood insurance over 12) and the HOA.
 */
export function computeSecondLienScenario(inputs: SecondLienScenarioInputs): SecondLienScenarioResult {
  const { loan, property, closing } = inputs;
  const propertyValue = loan.propertyValue;
  const firstMortgageBalance = loan.firstMortgageBalance;
  const firstMortgagePayment = loan.firstMortgagePayment;
  const amount = loan.secondLienAmount;
  const rate = loan.secondLienRate;
  const maxCltv = loan.maxCltv;
  const secondLienPayment =
    loan.secondLienPaymentType === 'interest_only'
      ? amount * Math.max(0, rate) / 100 / 12
      : calculateAmortizedPayment(amount, rate, loan.secondLienTermYears);
  const combinedLoanBalance = firstMortgageBalance + amount;
  const cltv = propertyValue > 0 ? (combinedLoanBalance / propertyValue) * 100 : 0;
  const availableSecondLien = propertyValue > 0 ? Math.max(0, propertyValue * (maxCltv / 100) - firstMortgageBalance) : 0;
  const remainingEquity = Math.max(0, propertyValue - combinedLoanBalance);
  const overMaxCltvAmount = Math.max(0, amount - availableSecondLien);
  const totalMortgagePayment = firstMortgagePayment + secondLienPayment;
  const totalHousingPayment =
    totalMortgagePayment +
    property.annualTax / 12 +
    property.annualIns / 12 +
    Math.max(0, property.annualFloodIns) / 12 +
    property.monthlyHoa;

  return {
    propertyValue,
    firstMortgageBalance,
    firstMortgagePayment,
    amount,
    rate,
    maxCltv,
    secondLienPayment,
    combinedLoanBalance,
    cltv,
    availableSecondLien,
    remainingEquity,
    overMaxCltvAmount,
    totalMortgagePayment,
    totalHousingPayment,
    isWithinMaxCltv: maxCltv <= 0 || cltv <= maxCltv,
    closingFees: computeClosingFees(
      { amount, propertyValue, rate },
      closing,
      loan.secondLienTermYears,
      property.county
    ),
  };
}
