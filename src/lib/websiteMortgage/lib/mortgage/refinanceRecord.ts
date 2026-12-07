// src/lib/mortgage/refinanceRecord.ts
//
// The record a saved refinance scenario holds: scenarioData (with calculatorState),
// borrowerInputs, qualificationState and resultSnapshot. The CRM Scenario Builder and the
// mobile app both build it here, so a refinance reads the same shape whichever one saved it.
//
// React-free with relative imports only: the app's sync script follows every import of
// this file and copies it. Do not import a component file or config/siteBrand.ts.

import type { LoanType } from '../../utils/calculateMI';
import { normalizeUsdaOptions, type UsdaScenarioOptions } from '../../utils/usda';
import { DEFAULT_FEES, type ClosingCostFees } from './closingCostCalculator';
import {
  resolveRefinanceCustomLoan,
  type RefinanceCustomLoanInputMode,
} from './refinanceCustomLoan';
import type {
  RefinanceScenarioInputs,
  RefinanceScenarioResult,
  RefinanceType,
  VaRefinanceUsage,
} from './refinanceScenarioCalculator';
import {
  getDefaultFirstPayment,
  getDefaultTaxDueYear,
  getFiniteNumber,
  getLoanTypeValue,
  getRecord,
  isInterestOnlyEligibleLoanType,
} from './scenarioRecordValues';

type RecordPart = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Inputs, in groups. A caller supplies the groups it edits; buildRefinanceScenarioRecord
// carries the others over from the record being re-saved.
// ---------------------------------------------------------------------------

export type RefinanceLoanInput = {
  refinanceType: RefinanceType;
  loanType: LoanType;
  propertyValue: number;
  currentLoanBalance: number;
  currentMonthlyPayment: number;
  desiredCashout: number;
  /** The typed amount. The builder derives it from the LTV when the mode is 'ltv'. */
  customLoanAmount: number;
  customLoanInputMode: RefinanceCustomLoanInputMode;
  customLtv: number;
  /** The note rate as a percent, e.g. 6.5. */
  interestRate: number;
  termYears: number;
  /** The score the scenario uses: 740 when none was entered. */
  creditScore: number;
  discountPoints: number;
};

export type RefinanceProgramInput = {
  /** The toggle as set. It only takes effect on loan types that allow interest-only. */
  interestOnly: boolean;
  /** Saved only on DSCR scenarios. */
  prepaymentPenaltyType?: string;
  /** Saved only on VA scenarios. */
  vaLoanUsage?: VaRefinanceUsage;
  /** Saved only on USDA scenarios. */
  usda?: UsdaScenarioOptions;
};

export type RefinancePropertyInput = {
  annualTax: number;
  annualIns: number;
  annualFloodIns: number;
  monthlyHoa: number;
  county: string;
  propertyState: string;
  /** Set only while taxes or insurance are typed as a percent of the property value. */
  annualTaxInputMode?: 'percentage';
  annualTaxRatePct?: number;
  annualInsInputMode?: 'percentage';
  annualInsRatePct?: number;
};

export type RefinanceClosingInput = {
  /** The toggle as set. The engine decides whether it takes effect. */
  waiveEscrows: boolean;
  allowWaiveEscrowsWithMi: boolean;
  taxDueMonth: number;
  taxDueYear: number;
  insuranceDueMonth: number;
  insuranceDueYear: number;
  floodInsuranceDueMonth: number;
  floodInsuranceDueYear: number;
  firstPaymentMonth: number;
  firstPaymentYear: number;
  prepaidTaxMonthsOverride: number | null;
  prepaidInsuranceMonthsOverride: number | null;
  prepaidFloodInsuranceMonthsOverride: number | null;
  lendersTitleOverride: number | null;
  intangibleTaxOverride: number | null;
  deedTaxOverride: number | null;
  customFees: ClosingCostFees;
};

export type RefinanceScenarioRecordInputs = {
  loan?: RefinanceLoanInput;
  program?: RefinanceProgramInput;
  property?: RefinancePropertyInput;
  closing?: RefinanceClosingInput;
};

export type RefinanceScenarioRecordParts = {
  scenarioData?: RecordPart | null;
  borrowerInputs?: RecordPart | null;
  qualificationState?: RecordPart | null;
  resultSnapshot?: RecordPart | null;
};

export type RefinanceScenarioRecordLead = {
  subjectAddress?: string | null;
  subjectCity?: string | null;
  subjectZipcode?: string | null;
};

export type RefinanceScenarioRecord = {
  scenarioData: RecordPart;
  /** Always empty: a refinance saves no borrower inputs or qualification state. */
  borrowerInputs: RecordPart;
  qualificationState: RecordPart;
  resultSnapshot: RecordPart;
};

// ---------------------------------------------------------------------------
// Rules shared by the parts
// ---------------------------------------------------------------------------

function isInterestOnlyActive(loan: RefinanceLoanInput, program: RefinanceProgramInput) {
  return isInterestOnlyEligibleLoanType(loan.loanType) && program.interestOnly;
}

/** The loan the engine and the record use: a custom amount typed as LTV becomes dollars. */
function resolveLoan(loan: RefinanceLoanInput) {
  return {
    propertyValue: loan.propertyValue,
    currentLoanBalance: loan.currentLoanBalance,
    currentMonthlyPayment: loan.currentMonthlyPayment,
    desiredCashout: loan.desiredCashout,
    ...resolveRefinanceCustomLoan(
      loan.propertyValue,
      loan.customLoanAmount,
      loan.customLoanInputMode,
      loan.customLtv
    ),
  };
}

/** What both the top level and calculatorState of scenarioData keep about the program. */
function buildProgramState(loan: RefinanceLoanInput, program: RefinanceProgramInput) {
  return {
    interestOnly: isInterestOnlyActive(loan, program),
    prepaymentPenaltyType: loan.loanType === 'DSCR' ? (program.prepaymentPenaltyType ?? '') : '',
    ...(loan.loanType === 'VA' ? { vaLoanUsage: program.vaLoanUsage ?? 'firstUse' } : {}),
    ...(loan.loanType === 'USDA'
      ? { usda: { ...(program.usda ?? normalizeUsdaOptions({})), appraisedValue: loan.propertyValue } }
      : {}),
  };
}

function buildTaxInsuranceModeFields(property: RefinancePropertyInput) {
  return {
    annualTaxInputMode: property.annualTaxInputMode,
    annualTaxRatePct: property.annualTaxRatePct,
    annualInsInputMode: property.annualInsInputMode,
    annualInsRatePct: property.annualInsRatePct,
  };
}

// ---------------------------------------------------------------------------
// The compute inputs. computeRefinanceScenario(buildRefinanceComputeInputs(groups)) is the
// result buildRefinanceScenarioRecord expects with the same groups.
// ---------------------------------------------------------------------------

export function buildRefinanceComputeInputs(groups: Required<RefinanceScenarioRecordInputs>): RefinanceScenarioInputs {
  const { loan, program, property, closing } = groups;
  const resolved = resolveLoan(loan);
  return {
    refinanceType: loan.refinanceType,
    loanType: loan.loanType,
    propertyValue: resolved.propertyValue,
    currentLoanBalance: resolved.currentLoanBalance,
    currentMonthlyPayment: resolved.currentMonthlyPayment,
    desiredCashout: resolved.desiredCashout,
    customLoanAmount: resolved.customLoanAmount,
    noteRatePct: loan.interestRate,
    termYears: loan.termYears,
    creditScore: loan.creditScore,
    annualTax: property.annualTax,
    annualIns: property.annualIns,
    annualFloodIns: property.annualFloodIns,
    monthlyHoa: property.monthlyHoa,
    county: property.county,
    state: property.propertyState,
    waiveEscrows: closing.waiveEscrows,
    allowWaiveEscrowsWithMi: closing.allowWaiveEscrowsWithMi,
    discountPointsPct: loan.discountPoints,
    interestOnly: isInterestOnlyActive(loan, program),
    taxDueMonth: closing.taxDueMonth,
    taxDueYear: closing.taxDueYear,
    insuranceDueMonth: closing.insuranceDueMonth,
    insuranceDueYear: closing.insuranceDueYear,
    floodInsuranceDueMonth: closing.floodInsuranceDueMonth,
    floodInsuranceDueYear: closing.floodInsuranceDueYear,
    firstPaymentMonth: closing.firstPaymentMonth,
    firstPaymentYear: closing.firstPaymentYear,
    prepaidTaxMonthsOverride: closing.prepaidTaxMonthsOverride,
    prepaidInsuranceMonthsOverride: closing.prepaidInsuranceMonthsOverride,
    prepaidFloodInsuranceMonthsOverride: closing.prepaidFloodInsuranceMonthsOverride,
    lendersTitleOverride: closing.lendersTitleOverride,
    intangibleTaxOverride: closing.intangibleTaxOverride,
    deedTaxOverride: closing.deedTaxOverride,
    fees: closing.customFees,
    usda: { ...(program.usda ?? normalizeUsdaOptions({})), appraisedValue: resolved.propertyValue },
    vaLoanUsage: program.vaLoanUsage ?? 'firstUse',
  };
}

// ---------------------------------------------------------------------------
// The parts
// ---------------------------------------------------------------------------

/** The fields scenarioData and resultSnapshot share. */
function buildSharedFields(
  groups: Required<RefinanceScenarioRecordInputs>,
  result: RefinanceScenarioResult
) {
  const { loan, property, closing } = groups;
  const resolved = resolveLoan(loan);
  return {
    propertyValue: resolved.propertyValue,
    currentLoanBalance: resolved.currentLoanBalance,
    currentMonthlyPayment: resolved.currentMonthlyPayment,
    desiredCashout: resolved.desiredCashout,
    customLoanAmount: resolved.customLoanAmount,
    customLoanInputMode: resolved.customLoanInputMode,
    customLtv: resolved.customLtv,
    finalLoanAmount: result.finalLoanAmount,
    interestRate: loan.interestRate,
    aprRate: result.aprRate,
    termYears: loan.termYears,
    creditScore: loan.creditScore,
    annualTax: property.annualTax,
    annualIns: property.annualIns,
    annualFloodIns: property.annualFloodIns,
    monthlyHoa: property.monthlyHoa,
    county: property.county,
    waiveEscrows: result.waiveEscrows,
    allowWaiveEscrowsWithMi: closing.allowWaiveEscrowsWithMi,
    taxDueMonth: closing.taxDueMonth,
    taxDueYear: closing.taxDueYear,
    insuranceDueMonth: closing.insuranceDueMonth,
    insuranceDueYear: closing.insuranceDueYear,
    floodInsuranceDueMonth: closing.floodInsuranceDueMonth,
    floodInsuranceDueYear: closing.floodInsuranceDueYear,
    firstPaymentMonth: closing.firstPaymentMonth,
    firstPaymentYear: closing.firstPaymentYear,
    prepaidTaxMonthsOverride: closing.prepaidTaxMonthsOverride,
    prepaidInsuranceMonthsOverride: closing.prepaidInsuranceMonthsOverride,
    prepaidFloodInsuranceMonthsOverride: closing.prepaidFloodInsuranceMonthsOverride,
    lendersTitleOverride: closing.lendersTitleOverride,
    intangibleTaxOverride: closing.intangibleTaxOverride,
    deedTaxOverride: closing.deedTaxOverride,
    customFees: closing.customFees,
    discountPoints: loan.discountPoints,
    maxLtv: result.maxLtv,
    actualLtv: result.actualLtv,
    maxCashoutAllowed: result.maxCashoutAllowed,
    monthlyPI: result.monthlyPI,
    monthlyMI: result.monthlyMI,
    monthlyTax: result.monthlyTax,
    monthlyIns: result.monthlyIns,
    monthlyFloodIns: result.monthlyFloodIns,
    totalMonthlyPayment: result.totalMonthlyPayment,
    closingCostsTotal: result.closingCostsTotal,
    discountPointsAmount: result.discountPointsAmount,
    prepaidsTotal: result.prepaidsTotal,
    prepaidInterest: result.prepaidInterest,
    prepaidTaxes: result.prepaidTaxes,
    prepaidInsurance: result.prepaidInsurance,
    prepaidFloodInsurance: result.prepaidFloodInsurance,
    taxEscrowMonths: result.taxEscrowMonths,
    insuranceEscrowMonths: result.insuranceEscrowMonths,
    floodInsuranceEscrowMonths: result.floodInsuranceEscrowMonths,
    firstPaymentDate: result.firstPaymentDate,
    closingFees: {
      ...result.closingCosts,
      prepaidInterest: result.prepaidInterest,
      prepaidTaxes: result.prepaidTaxes,
      prepaidInsurance: result.prepaidInsurance,
      prepaidFloodInsurance: result.prepaidFloodInsurance,
      prepaidsTotal: result.prepaidsTotal,
      customFees: closing.customFees,
    },
    cashOutAmount: result.cashOutAmount,
    cashToClose: result.cashToClose,
    monthlySavings: result.monthlySavings,
    breakEvenMonths: result.breakEvenMonths,
    financedFee: result.financedFee,
    financedFeeRate: result.financedFeeRate,
  };
}

export function buildRefinanceRecordScenarioData(input: {
  inputs: Required<RefinanceScenarioRecordInputs>;
  result: RefinanceScenarioResult;
  /** The calculatorState of the record being re-saved. Its keys survive unless rewritten. */
  calculatorStateBase?: RecordPart | null;
}): RecordPart {
  const { inputs, result } = input;
  const { loan, program, property, closing } = inputs;
  const programState = buildProgramState(loan, program);
  const shared = buildSharedFields(inputs, result);
  return {
    scenarioKind: 'refinance',
    refinanceType: loan.refinanceType,
    loanType: loan.loanType,
    ...programState,
    ...(loan.loanType === 'VA' ? { vaLoanUsage: program.vaLoanUsage ?? 'firstUse' } : {}),
    paymentType: isInterestOnlyActive(loan, program) ? 'interest_only' : 'amortizing',
    calculatorState: {
      ...(input.calculatorStateBase ?? {}),
      ...programState,
      ...buildTaxInsuranceModeFields(property),
      waiveEscrows: result.waiveEscrows,
      allowWaiveEscrowsWithMi: closing.allowWaiveEscrowsWithMi,
    },
    propertyValue: shared.propertyValue,
    currentLoanBalance: shared.currentLoanBalance,
    currentMonthlyPayment: shared.currentMonthlyPayment,
    desiredCashout: shared.desiredCashout,
    customLoanAmount: shared.customLoanAmount,
    customLoanInputMode: shared.customLoanInputMode,
    customLtv: shared.customLtv,
    finalLoanAmount: shared.finalLoanAmount,
    interestRate: shared.interestRate,
    aprRate: shared.aprRate,
    termYears: shared.termYears,
    creditScore: shared.creditScore,
    annualTax: shared.annualTax,
    annualIns: shared.annualIns,
    annualFloodIns: shared.annualFloodIns,
    monthlyHoa: shared.monthlyHoa,
    county: shared.county,
    propertyState: property.propertyState,
    closingCostFormulaStatus: result.closingCosts.formulaStatus,
    closingCostFormulaLabel: result.closingCosts.formulaStatusLabel,
    closingCostFormulaDetail: result.closingCosts.formulaStatusDetail,
    closingCostFormulaReviewedThrough: result.closingCosts.formulaReviewedThrough,
    waiveEscrows: shared.waiveEscrows,
    allowWaiveEscrowsWithMi: shared.allowWaiveEscrowsWithMi,
    taxDueMonth: shared.taxDueMonth,
    taxDueYear: shared.taxDueYear,
    insuranceDueMonth: shared.insuranceDueMonth,
    insuranceDueYear: shared.insuranceDueYear,
    floodInsuranceDueMonth: shared.floodInsuranceDueMonth,
    floodInsuranceDueYear: shared.floodInsuranceDueYear,
    firstPaymentMonth: shared.firstPaymentMonth,
    firstPaymentYear: shared.firstPaymentYear,
    prepaidTaxMonthsOverride: shared.prepaidTaxMonthsOverride,
    prepaidInsuranceMonthsOverride: shared.prepaidInsuranceMonthsOverride,
    prepaidFloodInsuranceMonthsOverride: shared.prepaidFloodInsuranceMonthsOverride,
    lendersTitleOverride: shared.lendersTitleOverride,
    intangibleTaxOverride: shared.intangibleTaxOverride,
    deedTaxOverride: shared.deedTaxOverride,
    customFees: shared.customFees,
    discountPoints: shared.discountPoints,
    maxLtv: shared.maxLtv,
    actualLtv: shared.actualLtv,
    maxCashoutAllowed: shared.maxCashoutAllowed,
    monthlyPI: shared.monthlyPI,
    monthlyMI: shared.monthlyMI,
    monthlyTax: shared.monthlyTax,
    monthlyIns: shared.monthlyIns,
    monthlyFloodIns: shared.monthlyFloodIns,
    totalMonthlyPayment: shared.totalMonthlyPayment,
    closingCostsTotal: shared.closingCostsTotal,
    discountPointsAmount: shared.discountPointsAmount,
    prepaidsTotal: shared.prepaidsTotal,
    prepaidInterest: shared.prepaidInterest,
    prepaidTaxes: shared.prepaidTaxes,
    prepaidInsurance: shared.prepaidInsurance,
    prepaidFloodInsurance: shared.prepaidFloodInsurance,
    taxEscrowMonths: shared.taxEscrowMonths,
    insuranceEscrowMonths: shared.insuranceEscrowMonths,
    floodInsuranceEscrowMonths: shared.floodInsuranceEscrowMonths,
    firstPaymentDate: shared.firstPaymentDate,
    closingFees: shared.closingFees,
    cashOutAmount: shared.cashOutAmount,
    cashToClose: shared.cashToClose,
    monthlySavings: shared.monthlySavings,
    breakEvenMonths: shared.breakEvenMonths,
    financedFee: shared.financedFee,
    financedFeeRate: shared.financedFeeRate,
  };
}

export function buildRefinanceRecordResultSnapshot(input: {
  inputs: Required<RefinanceScenarioRecordInputs>;
  result: RefinanceScenarioResult;
  lead?: RefinanceScenarioRecordLead | null;
  now?: Date;
}): RecordPart {
  const { inputs, result, lead } = input;
  const { loan, program, property, closing } = inputs;
  const shared = buildSharedFields(inputs, result);
  return {
    generatedAt: (input.now ?? new Date()).toISOString(),
    scenarioKind: 'refinance',
    propertyAddress: lead?.subjectAddress || null,
    propertyCity: lead?.subjectCity || null,
    propertyState: property.propertyState || null,
    closingCostFormulaStatus: result.closingCosts.formulaStatus,
    closingCostFormulaLabel: result.closingCosts.formulaStatusLabel,
    closingCostFormulaDetail: result.closingCosts.formulaStatusDetail,
    closingCostFormulaReviewedThrough: result.closingCosts.formulaReviewedThrough,
    propertyZipcode: lead?.subjectZipcode || null,
    refinanceType: loan.refinanceType,
    loanType: loan.loanType,
    ...buildProgramState(loan, program),
    ...(loan.loanType === 'VA' ? { vaLoanUsage: program.vaLoanUsage ?? 'firstUse' } : {}),
    paymentType: isInterestOnlyActive(loan, program) ? 'interest_only' : 'amortizing',
    ...shared,
    paymentBreakdown: {
      monthlyPI: result.monthlyPI,
      monthlyMI: result.monthlyMI,
      monthlyTax: result.monthlyTax,
      monthlyIns: result.monthlyIns,
      monthlyFloodIns: result.monthlyFloodIns,
      monthlyHoa: result.monthlyHoa,
      totalPayment: result.totalMonthlyPayment,
      interestOnly: result.interestOnly,
      paymentType: result.paymentType,
      waiveEscrows: result.waiveEscrows,
      allowWaiveEscrowsWithMi: closing.allowWaiveEscrowsWithMi,
    },
  };
}

// ---------------------------------------------------------------------------
// Reading a saved record
// ---------------------------------------------------------------------------

function getMonthYearFromDateValue(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return { month: date.getMonth() + 1, year: date.getFullYear() };
}

function roundedOr(value: unknown, fallback: number) {
  const numeric = getFiniteNumber(value);
  return numeric == null ? fallback : Math.round(numeric);
}

function getRefinanceType(value: unknown): RefinanceType {
  return value === 'cashout' || value === 'specificAmount' || value === 'customLoanAmount' ? value : 'rateAndTerm';
}

function getVaUsage(value: unknown): VaRefinanceUsage | undefined {
  return value === 'firstUse' || value === 'subsequentUse' || value === 'exempt' ? value : undefined;
}

/** The fee sheet a record holds, filling any missing fee from the defaults. */
function readCustomFees(scenarioData: RecordPart, calculatorState: RecordPart): ClosingCostFees {
  const customFees =
    getRecord(calculatorState.customFees) ||
    getRecord(scenarioData.customFees) ||
    getRecord(getRecord(scenarioData.closingFees)?.customFees);
  const fee = (key: keyof ClosingCostFees) => getFiniteNumber(customFees?.[key]) ?? DEFAULT_FEES[key];
  return {
    underwritingFee: fee('underwritingFee'),
    processingFee: fee('processingFee'),
    appraisalFee: fee('appraisalFee'),
    taxServiceFee: fee('taxServiceFee'),
    floodCertFee: fee('floodCertFee'),
    surveyFee: fee('surveyFee'),
    titleClosingFee: fee('titleClosingFee'),
    ownersTitleFee: fee('ownersTitleFee'),
    titleSearchFee: fee('titleSearchFee'),
    endorsements: fee('endorsements'),
    recordingFee: fee('recordingFee'),
    creditReportFee: fee('creditReportFee'),
    realtorFee: fee('realtorFee'),
    bufferFee: fee('bufferFee'),
  };
}

function readGroups(record: RefinanceScenarioRecordParts | null | undefined, now: Date): Required<RefinanceScenarioRecordInputs> {
  const scenarioData = getRecord(record?.scenarioData) ?? {};
  const resultSnapshot = getRecord(record?.resultSnapshot) ?? {};
  const calculatorState = getRecord(scenarioData.calculatorState) ?? {};
  const loanType = getLoanTypeValue(scenarioData.loanType);
  const propertyValue = getFiniteNumber(scenarioData.propertyValue) ?? 0;
  const customLoan = resolveRefinanceCustomLoan(
    Math.round(propertyValue),
    Math.round(getFiniteNumber(scenarioData.customLoanAmount) ?? getFiniteNumber(scenarioData.currentLoanBalance) ?? 0),
    scenarioData.customLoanInputMode,
    getFiniteNumber(scenarioData.customLtv)
  );
  const defaultFirstPayment = getDefaultFirstPayment(now);
  const savedFirstPayment = getMonthYearFromDateValue(scenarioData.firstPaymentDate);
  const defaultDueYear = getDefaultTaxDueYear(now);
  const taxMode = calculatorState.annualTaxInputMode === 'percentage'
    ? getFiniteNumber(calculatorState.annualTaxRatePct)
    : null;
  const insMode = calculatorState.annualInsInputMode === 'percentage'
    ? getFiniteNumber(calculatorState.annualInsRatePct)
    : null;
  const propertyState = String(scenarioData.propertyState ?? resultSnapshot.propertyState ?? 'FL').toUpperCase();
  const rawCounty = String(scenarioData.county || 'Broward');
  const termYears = getFiniteNumber(scenarioData.termYears);
  const prepaymentPenaltyType = calculatorState.prepaymentPenaltyType ?? scenarioData.prepaymentPenaltyType;

  return {
    loan: {
      refinanceType: getRefinanceType(scenarioData.refinanceType),
      loanType,
      propertyValue: Math.round(propertyValue),
      currentLoanBalance: roundedOr(scenarioData.currentLoanBalance, 0),
      currentMonthlyPayment: roundedOr(scenarioData.currentMonthlyPayment, 0),
      desiredCashout: roundedOr(scenarioData.desiredCashout, 0),
      customLoanAmount: customLoan.customLoanAmount,
      customLoanInputMode: customLoan.customLoanInputMode,
      customLtv: customLoan.customLtv,
      interestRate: getFiniteNumber(scenarioData.interestRate) ?? 0,
      termYears: loanType === 'USDA' ? 30 : (termYears && termYears > 0 ? termYears : 30),
      creditScore: getFiniteNumber(scenarioData.creditScore) ?? 740,
      // An XML import keeps its points with the purchase settings, so look there when the
      // refinance has none of its own. A saved value, including 0, wins.
      discountPoints: getFiniteNumber(scenarioData.discountPoints) ?? getFiniteNumber(calculatorState.discountPoints) ?? 0,
    },
    program: {
      interestOnly: scenarioData.interestOnly === true || calculatorState.interestOnly === true,
      ...(loanType === 'DSCR'
        ? { prepaymentPenaltyType: typeof prepaymentPenaltyType === 'string' ? prepaymentPenaltyType : '' }
        : {}),
      ...(loanType === 'VA'
        ? { vaLoanUsage: getVaUsage(scenarioData.vaLoanUsage ?? calculatorState.vaLoanUsage) ?? 'firstUse' }
        : {}),
      ...(loanType === 'USDA' ? { usda: normalizeUsdaOptions(scenarioData.usda ?? calculatorState.usda) } : {}),
    },
    property: {
      annualTax: getFiniteNumber(scenarioData.annualTax) ?? 0,
      annualIns: getFiniteNumber(scenarioData.annualIns) ?? 0,
      annualFloodIns: getFiniteNumber(scenarioData.annualFloodIns) ?? 0,
      monthlyHoa: getFiniteNumber(scenarioData.monthlyHoa) ?? 0,
      county: rawCounty,
      propertyState,
      ...(taxMode != null && taxMode > 0 ? { annualTaxInputMode: 'percentage' as const, annualTaxRatePct: taxMode } : {}),
      ...(insMode != null && insMode > 0 ? { annualInsInputMode: 'percentage' as const, annualInsRatePct: insMode } : {}),
    },
    closing: {
      waiveEscrows: scenarioData.waiveEscrows === true,
      allowWaiveEscrowsWithMi: scenarioData.allowWaiveEscrowsWithMi === true,
      taxDueMonth: roundedOr(scenarioData.taxDueMonth, 11),
      taxDueYear: roundedOr(scenarioData.taxDueYear, defaultDueYear),
      insuranceDueMonth: roundedOr(scenarioData.insuranceDueMonth, 11),
      insuranceDueYear: roundedOr(scenarioData.insuranceDueYear, defaultDueYear),
      floodInsuranceDueMonth: roundedOr(scenarioData.floodInsuranceDueMonth ?? scenarioData.insuranceDueMonth, 11),
      floodInsuranceDueYear: roundedOr(scenarioData.floodInsuranceDueYear ?? scenarioData.insuranceDueYear, defaultDueYear),
      firstPaymentMonth: roundedOr(scenarioData.firstPaymentMonth ?? savedFirstPayment?.month, defaultFirstPayment.month),
      firstPaymentYear: roundedOr(scenarioData.firstPaymentYear ?? savedFirstPayment?.year, defaultFirstPayment.year),
      prepaidTaxMonthsOverride: getFiniteNumber(scenarioData.prepaidTaxMonthsOverride),
      prepaidInsuranceMonthsOverride: getFiniteNumber(scenarioData.prepaidInsuranceMonthsOverride),
      prepaidFloodInsuranceMonthsOverride: getFiniteNumber(scenarioData.prepaidFloodInsuranceMonthsOverride),
      lendersTitleOverride: getFiniteNumber(scenarioData.lendersTitleOverride),
      intangibleTaxOverride: getFiniteNumber(scenarioData.intangibleTaxOverride),
      deedTaxOverride: getFiniteNumber(scenarioData.deedTaxOverride),
      customFees: readCustomFees(scenarioData, calculatorState),
    },
  };
}

/**
 * All four input groups a saved refinance record holds, read the way
 * buildRefinanceScenarioRecord reads a group the caller leaves out. Change a few fields of
 * a group and pass the group back whole. Returns null for a record that is not a refinance.
 */
export function getRefinanceInputsFromRecord(
  record: RefinanceScenarioRecordParts | null | undefined,
  options?: { now?: Date }
): Required<RefinanceScenarioRecordInputs> | null {
  const scenarioData = getRecord(record?.scenarioData);
  if (!scenarioData || scenarioData.scenarioKind !== 'refinance') return null;
  return readGroups(record, options?.now ?? new Date());
}

/**
 * computeRefinanceScenario inputs for a saved refinance record, so a recalculation prices
 * in everything the record holds. Returns null for a record that is not a refinance.
 */
export function getRefinanceComputeInputsFromRecord(
  record: RefinanceScenarioRecordParts | null | undefined,
  options?: { now?: Date }
): RefinanceScenarioInputs | null {
  const groups = getRefinanceInputsFromRecord(record, options);
  return groups ? buildRefinanceComputeInputs(groups) : null;
}

/**
 * The groups the Scenario Builder starts a blank refinance with when the lead gives it
 * nothing: a rate-and-term refinance of a 450,000 property (the CRM's own fallback), no
 * balance, the market rate (interestRate 0), a 30 year term, November tax, insurance and
 * flood due dates, a first payment two months out and the default fee sheet. The tax and
 * insurance start at 1.5% and 0.5% of the value.
 */
export function getDefaultRefinanceInputs(input?: {
  loanType?: LoanType;
  state?: string | null;
  county?: string | null;
  now?: Date;
}): Required<RefinanceScenarioRecordInputs> {
  const loanType = input?.loanType ?? 'Conventional';
  const now = input?.now ?? new Date();
  const propertyState = (input?.state || 'FL').trim().toUpperCase();
  const propertyValue = 450_000;
  const firstPayment = getDefaultFirstPayment(now);
  const dueYear = getDefaultTaxDueYear(now);
  const customLoan = resolveRefinanceCustomLoan(propertyValue, 0, 'amount', null);
  return {
    loan: {
      refinanceType: 'rateAndTerm',
      loanType,
      propertyValue,
      currentLoanBalance: 0,
      currentMonthlyPayment: 0,
      desiredCashout: 0,
      customLoanAmount: customLoan.customLoanAmount,
      customLoanInputMode: customLoan.customLoanInputMode,
      customLtv: customLoan.customLtv,
      interestRate: 0,
      termYears: 30,
      creditScore: 740,
      discountPoints: 0,
    },
    program: {
      interestOnly: false,
      ...(loanType === 'DSCR' ? { prepaymentPenaltyType: '' } : {}),
      ...(loanType === 'VA' ? { vaLoanUsage: 'firstUse' as const } : {}),
      ...(loanType === 'USDA' ? { usda: { ...normalizeUsdaOptions({}), appraisedValue: propertyValue } } : {}),
    },
    property: {
      annualTax: Math.round(propertyValue * 0.015),
      annualIns: Math.round(propertyValue * 0.005),
      annualFloodIns: 0,
      monthlyHoa: 0,
      county: input?.county || (propertyState === 'FL' ? 'Broward' : ''),
      propertyState,
    },
    closing: {
      waiveEscrows: false,
      allowWaiveEscrowsWithMi: false,
      taxDueMonth: 11,
      taxDueYear: dueYear,
      insuranceDueMonth: 11,
      insuranceDueYear: dueYear,
      floodInsuranceDueMonth: 11,
      floodInsuranceDueYear: dueYear,
      firstPaymentMonth: firstPayment.month,
      firstPaymentYear: firstPayment.year,
      prepaidTaxMonthsOverride: null,
      prepaidInsuranceMonthsOverride: null,
      prepaidFloodInsuranceMonthsOverride: null,
      lendersTitleOverride: null,
      intangibleTaxOverride: null,
      deedTaxOverride: null,
      customFees: { ...DEFAULT_FEES },
    },
  };
}

/**
 * Builds the four parts the `save` action of api/leads/scenarios.ts stores for a refinance.
 *
 * - `inputs` holds the groups the caller edits. A group left out is read from `existing`; a
 *   group supplied is used as given.
 * - calculatorState is spread over the existing one, so anything else it holds survives.
 * - `result` must come from computeRefinanceScenario run on the same groups. When
 *   re-saving, get its inputs from getRefinanceComputeInputsFromRecord (or
 *   buildRefinanceComputeInputs over the groups you pass).
 */
export function buildRefinanceScenarioRecord(input: {
  inputs: RefinanceScenarioRecordInputs;
  result: RefinanceScenarioResult;
  existing?: RefinanceScenarioRecordParts | null;
  lead?: RefinanceScenarioRecordLead | null;
  now?: Date;
}): RefinanceScenarioRecord {
  const { inputs, result, existing, lead } = input;
  const saved = readGroups(existing, input.now ?? new Date());
  const groups: Required<RefinanceScenarioRecordInputs> = {
    loan: inputs.loan ?? saved.loan,
    program: inputs.program ?? saved.program,
    property: inputs.property ?? saved.property,
    closing: inputs.closing ?? saved.closing,
  };
  const calculatorStateBase = getRecord(getRecord(existing?.scenarioData)?.calculatorState);
  return {
    scenarioData: buildRefinanceRecordScenarioData({ inputs: groups, result, calculatorStateBase }),
    borrowerInputs: {},
    qualificationState: {},
    resultSnapshot: buildRefinanceRecordResultSnapshot({ inputs: groups, result, lead, now: input.now }),
  };
}

// ---------------------------------------------------------------------------
// Features
// ---------------------------------------------------------------------------

export type RefinanceScenarioFeatures = {
  /** Cash out: a desired cash-out amount sizes the loan. */
  cashOut: boolean;
  /** The loan amount is typed (specificAmount or customLoanAmount) instead of sized from the balance. */
  customLoanAmount: boolean;
  /** The custom loan amount is typed as an LTV percent. */
  customLoanLtvMode: boolean;
  interestOnly: boolean;
  /** Escrows are waived. */
  waivedEscrows: boolean;
  discountPoints: boolean;
  floodInsurance: boolean;
  /** Any fee on the sheet differs from the defaults. */
  customFees: boolean;
  /** Lender's title, intangible tax or deed tax is typed instead of calculated. */
  closingCostOverrides: boolean;
  /** Prepaid tax, insurance or flood months are typed instead of calculated. */
  prepaidMonthOverrides: boolean;
  /** Taxes or insurance are typed as a percent of the value. */
  taxInsurancePercentage: boolean;
  /** Title and tax figures came from a live quote, not the formulas. */
  quotedClosingCosts: boolean;
  /** USDA settings other than the defaults. */
  usdaOptions: boolean;
  /** VA funding fee usage other than first use. */
  vaUsage: boolean;
  /** A DSCR prepayment penalty is set. */
  prepaymentPenalty: boolean;
};

/**
 * What a saved refinance uses, as plain flags. The caller decides what to do with them (the
 * mobile app opens a scenario view-only when it uses something it cannot edit).
 */
export function getRefinanceScenarioFeatures(
  record: RefinanceScenarioRecordParts | null | undefined
): RefinanceScenarioFeatures {
  const scenarioData = getRecord(record?.scenarioData) ?? {};
  const calculatorState = getRecord(scenarioData.calculatorState) ?? {};
  const closingFees = getRecord(scenarioData.closingFees) ?? {};
  const loanType = getLoanTypeValue(scenarioData.loanType);
  const refinanceType = getRefinanceType(scenarioData.refinanceType);
  const fees = readCustomFees(scenarioData, calculatorState) as unknown as Record<string, number>;
  const defaults = DEFAULT_FEES as unknown as Record<string, number>;
  const usda = loanType === 'USDA'
    ? normalizeUsdaOptions(scenarioData.usda ?? calculatorState.usda) as unknown as RecordPart
    : null;
  const usdaDefaults = normalizeUsdaOptions({}) as unknown as RecordPart;
  const overridden = (key: string) => getFiniteNumber(scenarioData[key]) != null;

  return {
    cashOut: refinanceType === 'cashout',
    customLoanAmount: refinanceType === 'specificAmount' || refinanceType === 'customLoanAmount',
    customLoanLtvMode: scenarioData.customLoanInputMode === 'ltv',
    interestOnly: scenarioData.interestOnly === true || scenarioData.paymentType === 'interest_only',
    waivedEscrows: scenarioData.waiveEscrows === true,
    discountPoints: (getFiniteNumber(scenarioData.discountPoints) ?? getFiniteNumber(calculatorState.discountPoints) ?? 0) !== 0,
    floodInsurance: (getFiniteNumber(scenarioData.annualFloodIns) ?? 0) > 0,
    customFees: Object.keys(fees).some((key) => fees[key] !== defaults[key]),
    closingCostOverrides: overridden('lendersTitleOverride') || overridden('intangibleTaxOverride') || overridden('deedTaxOverride'),
    prepaidMonthOverrides:
      overridden('prepaidTaxMonthsOverride') ||
      overridden('prepaidInsuranceMonthsOverride') ||
      overridden('prepaidFloodInsuranceMonthsOverride'),
    taxInsurancePercentage:
      calculatorState.annualTaxInputMode === 'percentage' || calculatorState.annualInsInputMode === 'percentage',
    quotedClosingCosts: scenarioData.closingCostFormulaStatus === 'quoted' || closingFees.formulaStatus === 'quoted',
    usdaOptions: usda != null && [...new Set([...Object.keys(usda), ...Object.keys(usdaDefaults)])]
      .some((key) => key !== 'appraisedValue' && usda[key] !== usdaDefaults[key]),
    vaUsage: loanType === 'VA' && (scenarioData.vaLoanUsage ?? calculatorState.vaLoanUsage ?? 'firstUse') !== 'firstUse',
    prepaymentPenalty:
      loanType === 'DSCR' && Boolean(calculatorState.prepaymentPenaltyType ?? scenarioData.prepaymentPenaltyType),
  };
}
