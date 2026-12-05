import { supportsTemporaryBuydown } from '../lib/mortgage/temporaryBuydown';
import { calculateMI, type LoanType } from './calculateMI';
import { normalizeUsdaOptions, type UsdaScenarioOptions } from './usda';
import { calculateUsdaStudentLoanPayment, getUsdaRatioCaps } from './usdaQualification';
import { computeScenario, type ScenarioCalculatorState } from '../lib/mortgage/computeScenario';
import {
  DEFAULT_FEES,
  calculateClosingCosts,
  calculateDpaAdjustment,
  getStrictestDpaAdjustmentProgram,
  type ClosingCostFees,
  type DpaProgram,
} from '../lib/mortgage/closingCostCalculator';
import type { RealtorShareUpdateStatus } from '../lib/realtorShareUpdates';
import type { SiteBrand } from '../config/siteBrandType';

export type QualificationLinkStatus = 'active' | 'revoked' | 'expired' | 'completed';
export type QualificationLinkRecipientType = 'borrower' | 'co_borrower' | 'realtor' | 'key_contact';

export type QualificationScenarioData = {
  usda?: UsdaScenarioOptions;
  scenarioName?: string | null;
  loanType: LoanType;
  salesPrice: number;
  downPaymentPct: number;
  interestRate: number;
  apr?: number | null;
  termYears: number;
  creditScore: number;
  annualTax: number;
  annualIns: number;
  annualFloodIns?: number;
  monthlyHoa: number;
  financedFeeRate: number;
  customMiFactorPct?: number | null;
  extraMonthlyHousingPayment: number;
  maxHousingRatio: number;
  maxDti: number;
  interestOnly?: boolean;
  waiveEscrows?: boolean;
  allowWaiveEscrowsWithMi?: boolean;
  county?: string | null;
  propertyState?: string | null;
  propertyCity?: string | null;
  propertyFolioId?: string | null;
  propertyTaxLookupMode?: 'city' | 'folio';
  propertyTaxEntryMode?: 'city' | 'folio' | 'address';
  propertyTaxAddressLookupInput?: string | null;
  propertyTaxFolioMode?: 'estimate' | 'current';
  homesteadExemption?: boolean;
  propertyTaxEstimateMode?: 'auto' | 'manual';
  propertyTaxEstimate?: Record<string, unknown> | null;
  calculatorState?: Record<string, unknown> | null;
};

export type QualificationBorrowerInputs = {
  salesPrice: number;
  downPaymentAmount: number;
  propertyCity?: string | null;
  propertyFolioId?: string | null;
  propertyTaxLookupMode?: 'city' | 'folio';
  propertyTaxFolioMode?: 'estimate' | 'current';
  homesteadExemption?: boolean;
  propertyTaxEstimateMode?: 'auto' | 'manual';
  propertyTaxEstimate?: Record<string, unknown> | null;
  annualTax: number;
  annualIns: number;
  annualFloodIns?: number;
  monthlyHoa: number;
  sellerCredit: number;
  sellerCreditType: 'percentage' | 'dollar';
  earnestMoneyDeposit?: number;
  grant?: number;
  carPayment: number;
  creditCardPayment: number;
  studentLoanPayment: number;
  otherDebtPayment: number;
  monthlyDebts: number;
};

export type QualificationResult = {
  usdaUpfrontFee?: number;
  usdaCashGuaranteeFee?: number;
  usdaTechnologyFee?: number;
  usdaErrors?: string[];
  loanAmount: number;
  baseLoanAmount: number;
  financedFeeAmount: number;
  ltv: number;
  monthlyPI: number;
  monthlyMI: number;
  miRatePct: number;
  monthlyTax: number;
  monthlyIns: number;
  monthlyFloodIns?: number;
  monthlyHoa: number;
  monthlyDebts: number;
  extraMonthlyHousingPayment: number;
  totalHousingPayment: number;
  totalDebtPayment: number;
  housingRatio: number;
  dtiRatio: number;
  maxHousingPayment: number;
  maxDebtPayment: number;
  housingRatioOverage: number;
  dtiRatioOverage: number;
  housingPaymentOverage: number;
  totalDebtPaymentOverage: number;
  maxHousingRatio: number;
  maxDti: number;
  interestOnly: boolean;
  housingWithinLimit: boolean;
  dtiWithinLimit: boolean;
  overallWithinLimit: boolean;
  /** Broward HPA only: the 38.4% front-end cap is not applied because housing is the only debt. */
  frontEndWaived?: boolean;
  summary: string;
};

export type QualificationLinkSummary = {
  id: string;
  scenarioId: string | null;
  recipientType: QualificationLinkRecipientType;
  recipientKey: string;
  status: QualificationLinkStatus;
  publicUrl: string | null;
  siteBrand?: SiteBrand;
  borrowerName: string | null;
  borrowerEmail: string | null;
  borrowerPhone: string | null;
  recipientName: string | null;
  recipientEmail: string | null;
  recipientPhone: string | null;
  lockedMonthlyIncome: number;
  openCount: number;
  sentAt: string;
  expiresAt: string;
  firstOpenedAt: string | null;
  lastOpenedAt: string | null;
  lastActivityAt: string | null;
  lastCalculatedAt: string | null;
  revokedAt: string | null;
  completedAt: string | null;
  realtorUpdateStatus?: RealtorShareUpdateStatus | null;
  realtorNextStep?: string | null;
  realtorUpdatePublishedAt?: string | null;
  scenarioData: QualificationScenarioData | Record<string, unknown>;
  borrowerInputs: Record<string, unknown>;
  latestResult: Record<string, unknown>;
};

export type QualificationPublicLink = {
  id: string;
  recipientType: QualificationLinkRecipientType;
  status: QualificationLinkStatus;
  borrowerName: string | null;
  additionalBorrowerNames: string[];
  borrowerEmail: string | null;
  borrowerPhone: string | null;
  recipientName: string | null;
  recipientEmail: string | null;
  recipientPhone: string | null;
  recipientPhotoUrl: string | null;
  loanOfficerName: string | null;
  loanOfficerEmail: string | null;
  loanOfficerPhone: string | null;
  lockedMonthlyIncome: number;
  scenarioData: QualificationScenarioData | Record<string, unknown>;
  borrowerInputs: Record<string, unknown>;
  latestResult: Record<string, unknown>;
  sentAt: string;
  expiresAt: string;
  firstOpenedAt: string | null;
  lastOpenedAt: string | null;
  lastActivityAt: string | null;
  lastCalculatedAt: string | null;
  openCount: number;
  realtorStatus?: string | null;
  realtorNextStep?: string | null;
  realtorUpdatePublishedAt?: string | null;
  realtorShares?: QualificationRealtorShareOption[];
};

export type QualificationRealtorShareOption = {
  id: string;
  borrowerName: string | null;
  scenarioName: string | null;
  expiresAt: string | null;
  lastActivityAt: string | null;
  openCount: number;
  isCurrent: boolean;
};

export type QualificationVerificationLink = {
  id: string;
  recipientType: QualificationLinkRecipientType;
  borrowerName: string | null;
  additionalBorrowerNames: string[];
  recipientName: string | null;
  recipientEmail: string | null;
  loanOfficerName: string | null;
  loanOfficerEmail: string | null;
  loanOfficerPhone: string | null;
  maskedRecipientPhone: string | null;
};

export function getDefaultRatioCaps(loanType: LoanType) {
  if (loanType === 'Conventional') return { maxHousingRatio: 50, maxDti: 50 };
  if (loanType === 'USDA') return { maxHousingRatio: 29, maxDti: 41 };
  if (loanType === 'FHA') return { maxHousingRatio: 47, maxDti: 55 };
  if (loanType === 'VA') return { maxHousingRatio: 50, maxDti: 55 };
  return { maxHousingRatio: 45, maxDti: 50 };
}

export function getBrowardHpaRatioCaps(loanType: LoanType) {
  if (loanType === 'Conventional') return { maxHousingRatio: 38.4, maxDti: 45.4 };
  if (loanType === 'FHA' || loanType === 'VA') return { maxHousingRatio: 38.4, maxDti: 46.4 };
  return getDefaultRatioCaps(loanType);
}

function sameRatioCap(left: number, right: number) {
  return Math.abs(left - right) < 0.005;
}

/** The published 38.4% front-end cap can be waived when housing is the only debt, because front-end and DTI are the same number. A custom housing cap stays in force. */
export function browardHpaFrontEndWaived(
  loanType: LoanType,
  calculatorState: unknown,
  monthlyDebts: number,
  ratioCaps: { maxHousingRatio: number; maxDti: number },
) {
  if (Math.round(monthlyDebts * 100) > 0) return false;
  if (!hasBrowardHpaDpa(calculatorState)) return false;
  if (loanType !== 'Conventional' && loanType !== 'FHA' && loanType !== 'VA') return false;
  const programCaps = getBrowardHpaRatioCaps(loanType);
  if (!sameRatioCap(ratioCaps.maxHousingRatio, programCaps.maxHousingRatio)) return false;
  return ratioCaps.maxDti > ratioCaps.maxHousingRatio + 0.005;
}

export function getMinimumDownPaymentPct(loanType: LoanType) {
  if (loanType === 'USDA') return 0;
  if (loanType === 'FHA') return 3.5;
  if (loanType === 'VA') return 0;
  if (loanType === 'DSCR') return 20;
  if (loanType === 'Jumbo') return 0;
  return 3;
}

export function sanitizeCurrencyInput(value: string) {
  return value.replace(/[^0-9.]/g, '');
}

function parseIncomeToken(value: string) {
  const match = value.match(/(\d+(?:\.\d+)?)\s*(k)?/i);
  if (!match) return null;

  const numeric = parseFloat(match[1]);
  if (Number.isNaN(numeric) || numeric <= 0) return null;

  return match[2] ? numeric * 1000 : numeric;
}

export function parseMonthlyIncomeValue(value: string | number | null | undefined) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }

  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim().toLowerCase().replace(/,/g, '');
  if (!normalized) {
    return null;
  }

  const pieces = normalized
    .split(/(?:-|to|\/|,|;|\s)+/g)
    .map((piece) => parseIncomeToken(piece))
    .filter((piece): piece is number => piece != null && piece > 0);

  if (pieces.length === 0) {
    return null;
  }

  return Math.min(...pieces);
}

export function parseCurrencyInput(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== 'string') {
    return 0;
  }

  const parsed = Number(value.replace(/[^0-9.]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatCurrency(amount: number, digits = 0) {
  return amount.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatPercent(value: number, digits = 1) {
  return `${value.toFixed(digits)}%`;
}

export function getTotalMonthlyDebts(borrowerInputs: QualificationBorrowerInputs) {
  return (
    Number(borrowerInputs.carPayment || 0) +
    Number(borrowerInputs.creditCardPayment || 0) +
    Number(borrowerInputs.studentLoanPayment || 0) +
    Number(borrowerInputs.otherDebtPayment || 0)
  );
}

function getCalculatorStateRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function getScenarioCalculatorState(value: unknown) {
  const record = getCalculatorStateRecord(value);
  const nestedScenario = getCalculatorStateRecord(record?.scenario);
  const nestedCalculatorState = getCalculatorStateRecord(nestedScenario?.calculatorState);

  return nestedCalculatorState || record;
}

function getCalculatorNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function hasBrowardHpaDpa(calculatorState: unknown) {
  const state = getScenarioCalculatorState(calculatorState);
  if (!state) return false;

  const useDpa = state.useDpa === true || getBoolean(state.useDpa) === true;
  if (!useDpa) return false;

  const hasPrimaryBrowardHpa = state.dpaProgram === 'Broward County HPA';
  const useSecondDpa = state.useSecondDpa === true || getBoolean(state.useSecondDpa) === true;
  const hasSecondBrowardHpa = useSecondDpa && state.secondDpaProgram === 'Broward County HPA';

  return hasPrimaryBrowardHpa || hasSecondBrowardHpa;
}

function hasBrowardHpaRatioCapsOverrideInRecord(record: Record<string, unknown> | null) {
  return getBoolean(record?.browardHpaRatioCapsOverridden) === true;
}

export function hasBrowardHpaRatioCapsOverride(calculatorState: unknown) {
  const record = getCalculatorStateRecord(calculatorState);
  const state = getScenarioCalculatorState(calculatorState);
  const qualificationState = getCalculatorStateRecord(record?.qualification);

  return (
    hasBrowardHpaRatioCapsOverrideInRecord(record) ||
    hasBrowardHpaRatioCapsOverrideInRecord(state) ||
    hasBrowardHpaRatioCapsOverrideInRecord(qualificationState)
  );
}

function getPositiveRatioCap(value: unknown, fallback: number) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
}

export function getMimaRatioCaps(loanType: LoanType, calculatorState: unknown) {
  const state = getScenarioCalculatorState(calculatorState);
  if (getBoolean(state?.useDpa) !== true || (loanType !== 'Conventional' && loanType !== 'FHA')) return null;
  const selected = state?.dpaProgram === 'MIMA' ||
    (getBoolean(state?.useSecondDpa) === true && state?.secondDpaProgram === 'MIMA');
  if (!selected) return null;
  const maxDti = loanType === 'FHA' ? 50 : 45;
  return {
    maxHousingRatio: 38,
    maxDti: hasBrowardHpaDpa(calculatorState) ? Math.min(maxDti, getBrowardHpaRatioCaps(loanType).maxDti) : maxDti,
  };
}

export function getRatioCapsForCalculatorState(
  loanType: LoanType,
  calculatorState: unknown,
  fallbackCaps = getDefaultRatioCaps(loanType)
) {
  const mimaCaps = getMimaRatioCaps(loanType, calculatorState);
  if (mimaCaps) return mimaCaps;
  if (loanType === 'USDA') {
    const state = getScenarioCalculatorState(calculatorState);
    // Public links receive only resolved caps, never the private credit and
    // compensating-factor details used by the LO to choose those caps.
    const publicCaps = getCalculatorStateRecord(state?.usdaRatioCaps);
    if (publicCaps) {
      return {
        maxHousingRatio: Math.min(100, getPositiveRatioCap(publicCaps.maxHousingRatio, 29)),
        maxDti: Math.min(100, getPositiveRatioCap(publicCaps.maxDti, 41)),
      };
    }
    return getUsdaRatioCaps(normalizeUsdaOptions(state?.usda), fallbackCaps,
      state?.scenarioKind === 'refinance' ? 'refinance' : 'purchase');
  }
  if (!hasBrowardHpaDpa(calculatorState)) {
    return fallbackCaps;
  }

  const browardCaps = getBrowardHpaRatioCaps(loanType);

  if (hasBrowardHpaRatioCapsOverride(calculatorState)) {
    return {
      maxHousingRatio: getPositiveRatioCap(fallbackCaps.maxHousingRatio, browardCaps.maxHousingRatio),
      maxDti: getPositiveRatioCap(fallbackCaps.maxDti, browardCaps.maxDti),
    };
  }

  return browardCaps;
}

function getBoolean(value: unknown) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.trim().toLowerCase() === 'true';
  return null;
}

function isInterestOnlyEligibleLoanType(loanType: LoanType) {
  return loanType === 'Conventional' || loanType === 'Jumbo' || loanType === 'DSCR';
}

export function getScenarioInterestOnlyActive(scenarioData: QualificationScenarioData) {
  const calculatorState = getScenarioCalculatorState(scenarioData.calculatorState);
  const interestOnly =
    scenarioData.interestOnly === true ||
    calculatorState?.interestOnly === true ||
    getBoolean(calculatorState?.interestOnly) === true;

  return interestOnly && isInterestOnlyEligibleLoanType(scenarioData.loanType);
}

function hasMortgageInsurance(monthlyMI = 0, miRatePct = 0) {
  return monthlyMI > 0.005 || miRatePct > 0.0001;
}

export function getScenarioEscrowWaiverActive(
  scenarioData: QualificationScenarioData,
  monthlyMI = 0,
  miRatePct = 0
) {
  if (scenarioData.loanType === 'USDA') return false;
  const calculatorState = getScenarioCalculatorState(scenarioData.calculatorState);
  const waiveEscrows =
    scenarioData.waiveEscrows === true ||
    calculatorState?.waiveEscrows === true ||
    getBoolean(calculatorState?.waiveEscrows) === true;
  const allowWaiveEscrowsWithMi =
    scenarioData.allowWaiveEscrowsWithMi === true ||
    getBoolean(scenarioData.allowWaiveEscrowsWithMi) === true ||
    calculatorState?.allowWaiveEscrowsWithMi === true ||
    getBoolean(calculatorState?.allowWaiveEscrowsWithMi) === true ||
    calculatorState?.allowWaiveWithMI === true ||
    getBoolean(calculatorState?.allowWaiveWithMI) === true;

  return waiveEscrows && (!hasMortgageInsurance(monthlyMI, miRatePct) || allowWaiveEscrowsWithMi);
}

function normalizeClosingCostFees(value: unknown): ClosingCostFees {
  const raw = getCalculatorStateRecord(value) || {};

  return {
    underwritingFee: Number(raw.underwritingFee) || DEFAULT_FEES.underwritingFee,
    processingFee: Number(raw.processingFee) || DEFAULT_FEES.processingFee,
    appraisalFee: Number(raw.appraisalFee) || DEFAULT_FEES.appraisalFee,
    taxServiceFee: Number(raw.taxServiceFee) || DEFAULT_FEES.taxServiceFee,
    floodCertFee: Number(raw.floodCertFee) || DEFAULT_FEES.floodCertFee,
    surveyFee: Number(raw.surveyFee) || DEFAULT_FEES.surveyFee,
    titleClosingFee: Number(raw.titleClosingFee) || DEFAULT_FEES.titleClosingFee,
    ownersTitleFee: Number(raw.ownersTitleFee) || DEFAULT_FEES.ownersTitleFee,
    titleSearchFee: Number(raw.titleSearchFee) || DEFAULT_FEES.titleSearchFee,
    endorsements: Number(raw.endorsements) || DEFAULT_FEES.endorsements,
    recordingFee: Number(raw.recordingFee) || DEFAULT_FEES.recordingFee,
    creditReportFee: Number(raw.creditReportFee) || DEFAULT_FEES.creditReportFee,
    realtorFee: Number(raw.realtorFee) || DEFAULT_FEES.realtorFee,
    bufferFee: Number(raw.bufferFee) || DEFAULT_FEES.bufferFee,
  };
}

function getDpaAdjustedLoanAmount(params: {
  scenarioData: QualificationScenarioData;
  borrowerInputs: QualificationBorrowerInputs;
  loanAmount: number;
  baseLoanAmount: number;
}) {
  const { scenarioData, borrowerInputs, loanAmount, baseLoanAmount } = params;
  const calculatorState = getScenarioCalculatorState(scenarioData.calculatorState);
  if (!calculatorState?.useDpa) {
    return loanAmount;
  }

  const dpaAmount = Math.max(0, Number(calculatorState.dpaAmount) || 0);
  const secondDpaAmount =
    calculatorState.useSecondDpa ? Math.max(0, Number(calculatorState.secondDpaAmount) || 0) : 0;
  const totalDpaAmount = dpaAmount + secondDpaAmount;
  if (totalDpaAmount <= 0) {
    return loanAmount;
  }

  const sellerCreditBase = parseCurrencyInput(borrowerInputs.sellerCredit);
  const sellerCreditAmount =
    borrowerInputs.sellerCreditType === 'percentage'
      ? borrowerInputs.salesPrice * (sellerCreditBase / 100)
      : sellerCreditBase;
  const earnestMoneyDepositAmount = parseCurrencyInput(
    borrowerInputs.earnestMoneyDeposit ?? calculatorState.earnestMoneyDeposit ?? 0
  );
  const grantAmount = parseCurrencyInput(
    borrowerInputs.grant ?? calculatorState.grant ?? 0
  );

  const dpaProgram = (typeof calculatorState.dpaProgram === 'string' ? calculatorState.dpaProgram : '') as DpaProgram;
  const secondDpaProgram = (
    typeof calculatorState.secondDpaProgram === 'string' ? calculatorState.secondDpaProgram : ''
  ) as DpaProgram;
  const effectiveProgram = getStrictestDpaAdjustmentProgram(
    dpaProgram,
    calculatorState.useSecondDpa ? secondDpaProgram : ''
  );

  const estimateLtv = borrowerInputs.salesPrice > 0 ? (loanAmount / borrowerInputs.salesPrice) * 100 : 0;
  const estimateMi = calculateMI(scenarioData.loanType, loanAmount, estimateLtv, {
    creditScore: scenarioData.creditScore,
    termYears: scenarioData.termYears,
    noteRatePct: scenarioData.interestRate,
  });
  const dpaClosingCostInput: Parameters<typeof calculateClosingCosts>[0] = {
    loanAmount,
    downPaymentAmount: borrowerInputs.downPaymentAmount,
    discountPointsBaseAmount: baseLoanAmount,
    salesPrice: borrowerInputs.salesPrice,
    county: scenarioData.county || 'Broward',
    state: scenarioData.propertyState || undefined,
    transactionType: 'purchase',
    loanType: scenarioData.loanType,
    noteRate: scenarioData.interestRate,
    termYears: scenarioData.termYears,
    annualTax: borrowerInputs.annualTax,
    annualIns: borrowerInputs.annualIns,
    annualFloodIns: borrowerInputs.annualFloodIns,
    waiveEscrows: getScenarioEscrowWaiverActive(
      scenarioData,
      estimateMi.monthlyMI,
      estimateMi.annualRatePct
    ),
    buydownPlan: calculatorState.buydownPlan as ScenarioCalculatorState['buydownPlan'],
    interestOnly: getScenarioInterestOnlyActive(scenarioData),
    discountPointsPct: Number(calculatorState.discountPoints) || 0,
    buyerPaysSellerTransfer: Boolean(calculatorState.buyerPaysSellerTransfer),
    fees: normalizeClosingCostFees(calculatorState.customFees),
    useDpa: true,
    dpaProgram,
    dpaAmount: totalDpaAmount,
    sellerCreditAmount,
    earnestMoneyDepositAmount,
    grantAmount,
    isNewConstruction: getBoolean(calculatorState.isNewConstruction) === true,
    taxDueMonth: getCalculatorNumber(calculatorState.taxDueMonth),
    taxDueYear: getCalculatorNumber(calculatorState.taxDueYear),
    firstPaymentMonth: getCalculatorNumber(calculatorState.firstPaymentMonth),
    firstPaymentYear: getCalculatorNumber(calculatorState.firstPaymentYear),
  };
  const dpaCostEstimate = calculateClosingCosts(dpaClosingCostInput);

  const dpaAdjustment = calculateDpaAdjustment({
    grantAmount,
    customMinContributionPct: getCalculatorNumber(calculatorState.customMinContributionPct),
    closingCostInput: dpaClosingCostInput ?? undefined,
    dpaSelection: calculatorState,
    salesPrice: borrowerInputs.salesPrice,
    baseLoanAmount: loanAmount,
    dpaAmount: totalDpaAmount,
    dpaProgram: effectiveProgram,
    sellerCreditAmount,
    estimatedClosingCosts: dpaCostEstimate.closingCostsTotal + dpaCostEstimate.discountPointsAmount,
    estimatedPrepaids: dpaCostEstimate.prepaidsTotal,
  });

  return dpaAdjustment.adjustedLoanAmount;
}

export function getDefaultBorrowerInputs(
  scenarioData: QualificationScenarioData,
  borrowerInputs?: Record<string, unknown> | null
): QualificationBorrowerInputs {
  const hasBorrowerPropertyFolioId =
    borrowerInputs != null && Object.prototype.hasOwnProperty.call(borrowerInputs, 'propertyFolioId');
  const fallbackMonthlyDebts = Number(borrowerInputs?.monthlyDebts ?? 0);
  const calculatorState = getScenarioCalculatorState(scenarioData.calculatorState);
  const defaultSellerCredit = parseCurrencyInput(
    borrowerInputs?.sellerCredit ?? calculatorState?.sellerCredit ?? 0
  );
  const defaultSellerCreditType =
    borrowerInputs?.sellerCreditType === 'percentage' || calculatorState?.sellerCreditType === 'percentage'
      ? 'percentage'
      : 'dollar';

  return {
    salesPrice: Number(borrowerInputs?.salesPrice ?? scenarioData.salesPrice ?? 0),
    downPaymentAmount: Number(
      borrowerInputs?.downPaymentAmount ??
        ((Number(borrowerInputs?.salesPrice ?? scenarioData.salesPrice ?? 0) || 0) *
          Number(scenarioData.downPaymentPct || 0)) /
          100
    ),
    propertyCity:
      typeof borrowerInputs?.propertyCity === 'string' && borrowerInputs.propertyCity.trim()
        ? borrowerInputs.propertyCity.trim()
        : scenarioData.propertyCity ?? null,
    propertyFolioId:
      hasBorrowerPropertyFolioId
        ? typeof borrowerInputs?.propertyFolioId === 'string'
          ? borrowerInputs.propertyFolioId.trim()
          : null
        : scenarioData.propertyFolioId ?? null,
    propertyTaxLookupMode:
      borrowerInputs?.propertyTaxLookupMode === 'folio'
        ? 'folio'
        : borrowerInputs?.propertyTaxLookupMode === 'city'
          ? 'city'
          : scenarioData.propertyTaxLookupMode,
    propertyTaxFolioMode:
      borrowerInputs?.propertyTaxFolioMode === 'current'
        ? 'current'
        : borrowerInputs?.propertyTaxFolioMode === 'estimate'
          ? 'estimate'
          : scenarioData.propertyTaxFolioMode,
    homesteadExemption:
      getBoolean(borrowerInputs?.homesteadExemption) ??
      getBoolean(scenarioData.homesteadExemption) ??
      true,
    propertyTaxEstimateMode:
      borrowerInputs?.propertyTaxEstimateMode === 'manual'
        ? 'manual'
        : borrowerInputs?.propertyTaxEstimateMode === 'auto'
          ? 'auto'
          : scenarioData.propertyTaxEstimateMode,
    propertyTaxEstimate:
      borrowerInputs?.propertyTaxEstimate && typeof borrowerInputs.propertyTaxEstimate === 'object'
        ? (borrowerInputs.propertyTaxEstimate as Record<string, unknown>)
        : scenarioData.propertyTaxEstimate ?? null,
    annualTax: Number(borrowerInputs?.annualTax ?? scenarioData.annualTax ?? 0),
    annualIns: Number(borrowerInputs?.annualIns ?? scenarioData.annualIns ?? 0),
    annualFloodIns: Number(borrowerInputs?.annualFloodIns ?? scenarioData.annualFloodIns ?? 0),
    monthlyHoa: Number(borrowerInputs?.monthlyHoa ?? scenarioData.monthlyHoa ?? 0),
    sellerCredit: defaultSellerCredit,
    sellerCreditType: defaultSellerCreditType,
    earnestMoneyDeposit: parseCurrencyInput(
      borrowerInputs?.earnestMoneyDeposit ?? calculatorState?.earnestMoneyDeposit ?? 0
    ),
    grant: parseCurrencyInput(
      borrowerInputs?.grant ?? calculatorState?.grant ?? 0
    ),

    carPayment: Number(borrowerInputs?.carPayment ?? 0),
    creditCardPayment: Number(borrowerInputs?.creditCardPayment ?? 0),
    studentLoanPayment: Number(borrowerInputs?.studentLoanPayment ?? 0),
    otherDebtPayment: Number(
      borrowerInputs?.otherDebtPayment ??
        ((borrowerInputs?.carPayment ?? borrowerInputs?.creditCardPayment ?? borrowerInputs?.studentLoanPayment) == null
          ? fallbackMonthlyDebts
          : 0)
    ),
    monthlyDebts: fallbackMonthlyDebts,
  };
}

export function computeUsdaQualificationScenario(
  scenarioData: QualificationScenarioData,
  borrowerInputs: QualificationBorrowerInputs,
) {
  if (scenarioData.loanType !== 'USDA') return null;
  const state = getScenarioCalculatorState(scenarioData.calculatorState);
  const salesPrice = Math.max(0, borrowerInputs.salesPrice || 0);
  const downPaymentAmount = Math.min(Math.max(0, borrowerInputs.downPaymentAmount || 0), salesPrice);
  return computeScenario({
    loanType: 'USDA',
    usda: normalizeUsdaOptions(scenarioData.usda ?? state?.usda),
    salesPrice,
    downPaymentPct: salesPrice > 0 ? downPaymentAmount / salesPrice * 100 : 0,
    noteRatePct: scenarioData.interestRate,
    termYears: 30,
    creditScore: scenarioData.creditScore,
    annualTax: borrowerInputs.annualTax,
    annualIns: borrowerInputs.annualIns,
    annualFloodIns: borrowerInputs.annualFloodIns,
    monthlyHoa: borrowerInputs.monthlyHoa,
    county: scenarioData.county || 'Broward',
    state: scenarioData.propertyState || undefined,
    calculatorState: {
      ...state as ScenarioCalculatorState,
      sellerCredit: borrowerInputs.sellerCredit,
      sellerCreditType: borrowerInputs.sellerCreditType,
      earnestMoneyDeposit: borrowerInputs.earnestMoneyDeposit,
      grant: borrowerInputs.grant,
      interestOnly: false,
      waiveEscrows: false,
    },
  });
}

/** Recompute FHA and buydown purchase inputs with the builder's note, costs, and APR. */
function computePurchaseQualificationScenario(
  scenarioData: QualificationScenarioData,
  borrowerInputs: QualificationBorrowerInputs,
) {
  const state = getScenarioCalculatorState(scenarioData.calculatorState);
  const salesPrice = Math.max(0, borrowerInputs.salesPrice || 0);
  const downPaymentAmount = Math.min(Math.max(0, borrowerInputs.downPaymentAmount || 0), salesPrice);
  return computeScenario({
    loanType: scenarioData.loanType, salesPrice,
    downPaymentPct: salesPrice > 0 ? downPaymentAmount / salesPrice * 100 : 0,
    noteRatePct: scenarioData.interestRate, termYears: scenarioData.termYears,
    customMiFactorPct: scenarioData.customMiFactorPct,
    creditScore: scenarioData.creditScore, annualTax: borrowerInputs.annualTax,
    annualIns: borrowerInputs.annualIns,
    annualFloodIns: borrowerInputs.annualFloodIns, monthlyHoa: borrowerInputs.monthlyHoa,
    county: scenarioData.county || 'Broward', state: scenarioData.propertyState || undefined,
    calculatorState: { ...state as ScenarioCalculatorState,
      waiveEscrows: scenarioData.waiveEscrows ?? state?.waiveEscrows === true,
      allowWaiveEscrowsWithMi: scenarioData.allowWaiveEscrowsWithMi
        ?? (state?.allowWaiveEscrowsWithMi === true || state?.allowWaiveWithMI === true),
      sellerCredit: borrowerInputs.sellerCredit, sellerCreditType: borrowerInputs.sellerCreditType,
      earnestMoneyDeposit: borrowerInputs.earnestMoneyDeposit, grant: borrowerInputs.grant },
  });
}

export function computeFhaQualificationScenario(scenarioData: QualificationScenarioData, borrowerInputs: QualificationBorrowerInputs) {
  return scenarioData.loanType === 'FHA' ? computePurchaseQualificationScenario(scenarioData, borrowerInputs) : null;
}

export function computeBuydownQualificationScenario(scenarioData: QualificationScenarioData, borrowerInputs: QualificationBorrowerInputs) {
  const state = getScenarioCalculatorState(scenarioData.calculatorState);
  return state?.buydownPlan && supportsTemporaryBuydown(scenarioData.loanType)
    ? computePurchaseQualificationScenario(scenarioData, borrowerInputs) : null;
}

export function calculateQualificationResult(params: {
  lockedMonthlyIncome: number;
  scenarioData: QualificationScenarioData;
  borrowerInputs: QualificationBorrowerInputs;
}) {
  const { lockedMonthlyIncome, scenarioData, borrowerInputs } = params;
  const programComputed = computeUsdaQualificationScenario(scenarioData, borrowerInputs)
    ?? computeFhaQualificationScenario(scenarioData, borrowerInputs)
    ?? computeBuydownQualificationScenario(scenarioData, borrowerInputs);
  const calculatorState = getScenarioCalculatorState(scenarioData.calculatorState);
  const usdaOptions = normalizeUsdaOptions(scenarioData.usda ?? calculatorState?.usda);
  const salesPrice = Math.max(0, borrowerInputs.salesPrice || 0);
  const downPaymentAmount = Math.min(Math.max(0, borrowerInputs.downPaymentAmount || 0), salesPrice);
  const baseLoanAmount = programComputed
    ? Math.max(0, programComputed.effectiveLoan - programComputed.financedFee)
    : Math.max(0, salesPrice - downPaymentAmount);
  const financedFeeAmount = programComputed?.financedFee ?? Math.max(0, baseLoanAmount * (scenarioData.financedFeeRate || 0));
  const loanAmountBeforeDpa = baseLoanAmount + financedFeeAmount;
  const loanAmount = programComputed?.effectiveLoan ?? getDpaAdjustedLoanAmount({
    scenarioData,
    borrowerInputs,
    loanAmount: loanAmountBeforeDpa,
    baseLoanAmount,
  });
  const monthlyRate = scenarioData.interestRate > 0 ? scenarioData.interestRate / 100 / 12 : 0;
  const n = Math.max(1, scenarioData.termYears * 12);
  const interestOnly = getScenarioInterestOnlyActive(scenarioData);
  const monthlyPI = programComputed?.monthlyPI ?? (
    interestOnly && loanAmount > 0 && monthlyRate > 0
      ? loanAmount * monthlyRate
      : loanAmount > 0 && monthlyRate > 0
      ? (loanAmount * (monthlyRate * Math.pow(1 + monthlyRate, n))) /
        (Math.pow(1 + monthlyRate, n) - 1)
      : 0);
  const ltv = programComputed?.effectiveLtv ?? (salesPrice > 0 ? (loanAmount / salesPrice) * 100 : 0);
  const automaticMi = calculateMI(scenarioData.loanType, loanAmount, ltv, {
    creditScore: scenarioData.creditScore,
    termYears: scenarioData.termYears,
    noteRatePct: scenarioData.interestRate,
    fhaFinanceUfmip: calculatorState?.fhaFinanceUfmip !== false,
  });
  const customMiFactorPct = scenarioData.customMiFactorPct;
  const customMiFactorActive =
    scenarioData.loanType === 'Conventional' &&
    customMiFactorPct != null &&
    Number.isFinite(customMiFactorPct) &&
    customMiFactorPct >= 0;
  const monthlyMI = programComputed?.monthlyMI ?? (customMiFactorActive
    ? (loanAmount * (customMiFactorPct / 100)) / 12
    : automaticMi.monthlyMI);
  const annualRatePct = programComputed?.miRatePct ?? (customMiFactorActive ? customMiFactorPct : automaticMi.annualRatePct);
  const waiveEscrows = getScenarioEscrowWaiverActive(scenarioData, monthlyMI, annualRatePct);
  const monthlyTax = waiveEscrows ? 0 : Math.max(0, borrowerInputs.annualTax || 0) / 12;
  const monthlyIns = waiveEscrows ? 0 : Math.max(0, borrowerInputs.annualIns || 0) / 12;
  const monthlyFloodIns = waiveEscrows ? 0 : Math.max(0, borrowerInputs.annualFloodIns || 0) / 12;
  const monthlyHoa = Math.max(0, borrowerInputs.monthlyHoa || 0);
  const extraMonthlyHousingPayment = scenarioData.loanType === 'FHA' && programComputed && programComputed.dpaTotalAmount > 0
    ? programComputed.dpaMonthlyPayment
    : Math.max(0, scenarioData.extraMonthlyHousingPayment || 0);
  const totalHousingPayment =
    monthlyPI + monthlyMI + monthlyTax + monthlyIns + monthlyFloodIns + monthlyHoa + extraMonthlyHousingPayment;
  const resolvedDebtInputs = scenarioData.loanType === 'USDA'
    ? { ...borrowerInputs, studentLoanPayment: calculateUsdaStudentLoanPayment(usdaOptions.studentLoanBalance, borrowerInputs.studentLoanPayment) }
    : borrowerInputs;
  const monthlyDebts = Math.max(0, getTotalMonthlyDebts(resolvedDebtInputs));
  const totalDebtPayment = totalHousingPayment + monthlyDebts;
  const housingRatio =
    lockedMonthlyIncome > 0 ? (totalHousingPayment / lockedMonthlyIncome) * 100 : 0;
  const dtiRatio = lockedMonthlyIncome > 0 ? (totalDebtPayment / lockedMonthlyIncome) * 100 : 0;
  const ratioCaps = getRatioCapsForCalculatorState(scenarioData.loanType, {
    ...calculatorState, ...(scenarioData.loanType === 'USDA' ? { usda: usdaOptions } : {}),
  }, {
    maxHousingRatio: scenarioData.maxHousingRatio,
    maxDti: scenarioData.maxDti,
  });
  const frontEndWaived = browardHpaFrontEndWaived(
    scenarioData.loanType,
    scenarioData.calculatorState,
    monthlyDebts,
    ratioCaps,
  );
  const appliedMaxHousingRatio = frontEndWaived ? ratioCaps.maxDti : ratioCaps.maxHousingRatio;
  const maxHousingPayment = lockedMonthlyIncome > 0 ? (lockedMonthlyIncome * appliedMaxHousingRatio) / 100 : 0;
  const maxDebtPayment = lockedMonthlyIncome > 0 ? (lockedMonthlyIncome * ratioCaps.maxDti) / 100 : 0;
  const housingRatioOverage = Math.max(0, housingRatio - appliedMaxHousingRatio);
  const dtiRatioOverage = Math.max(0, dtiRatio - ratioCaps.maxDti);
  const housingPaymentOverage = Math.max(0, totalHousingPayment - maxHousingPayment);
  const totalDebtPaymentOverage = Math.max(0, totalDebtPayment - maxDebtPayment);
  const housingWithinLimit = housingRatio <= appliedMaxHousingRatio;
  const dtiWithinLimit = dtiRatio <= ratioCaps.maxDti;
  const overallWithinLimit = housingWithinLimit && dtiWithinLimit && !programComputed?.usdaErrors?.length;

  let summary = 'This scenario is within the target ratio limits.';
  if (!overallWithinLimit && !housingWithinLimit && !dtiWithinLimit) {
    summary = 'This scenario is over both the housing ratio and total debt ratio limits.';
  } else if (!housingWithinLimit) {
    summary = 'This scenario is over the housing ratio limit.';
  } else if (!dtiWithinLimit) {
    summary = 'This scenario is over the total debt ratio limit.';
  }
  if (frontEndWaived) {
    summary = `${summary} The front-end cap is waived because there is no debt besides housing, so the housing limit matches the DTI limit.`;
  }
  if (scenarioData.loanType === 'USDA') {
    summary = programComputed?.usdaErrors?.length
      ? `USDA scenario needs review: ${programComputed.usdaErrors.join(' ')}`
      : `${summary} USDA eligibility, property requirements, and underwriting remain subject to lender and Agency review.`;
  }

  return {
    ...(scenarioData.loanType === 'USDA' && programComputed ? {
      usdaUpfrontFee: programComputed.usdaUpfrontFee,
      usdaCashGuaranteeFee: programComputed.usdaCashGuaranteeFee,
      usdaTechnologyFee: programComputed.usdaTechnologyFee,
      usdaErrors: programComputed.usdaErrors,
    } : {}),
    loanAmount,
    baseLoanAmount,
    financedFeeAmount,
    ltv,
    monthlyPI,
    monthlyMI,
    miRatePct: annualRatePct,
    monthlyTax,
    monthlyIns,
    monthlyFloodIns,
    monthlyHoa,
    monthlyDebts,
    extraMonthlyHousingPayment,
    totalHousingPayment,
    totalDebtPayment,
    housingRatio,
    dtiRatio,
    maxHousingPayment,
    maxDebtPayment,
    housingRatioOverage,
    dtiRatioOverage,
    housingPaymentOverage,
    totalDebtPaymentOverage,
    maxHousingRatio: appliedMaxHousingRatio,
    maxDti: ratioCaps.maxDti,
    frontEndWaived,
    interestOnly,
    housingWithinLimit,
    dtiWithinLimit,
    overallWithinLimit,
    summary,
  } satisfies QualificationResult;
}
