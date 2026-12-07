// src/lib/mortgage/scenarioRecord.ts
//
// The record a saved purchase scenario holds: scenarioData (with calculatorState),
// borrowerInputs, qualificationState and resultSnapshot. The CRM Scenario Builder and
// the mobile app both build it here, so buyer and Realtor links, DPA prefill, the bond
// checklist and the property check read the same shape whichever one saved it.
//
// React-free with relative imports only: the app's sync script follows every import of
// this file and copies it. Do not import a component file or config/siteBrand.ts.

import type { LoanType } from '../../utils/calculateMI';
import { normalizeUsdaOptions, type UsdaScenarioOptions } from '../../utils/usda';
import {
  calculateQualificationResult,
  getDefaultRatioCaps,
  getTotalMonthlyDebts,
  parseCurrencyInput,
  type QualificationBorrowerInputs,
  type QualificationScenarioData,
} from '../../utils/qualification';
import { getDefaultClosingCostFees, type ClosingCostResult } from './closingCostCalculator';
import type {
  ComputeScenarioInputs,
  ComputeScenarioResult,
  ScenarioCalculatorState,
  VaLoanUsage,
} from './computeScenario';
import { supportsTemporaryBuydown } from './temporaryBuydown';
import {
  DEFAULT_MCC_MONTHLY_INCOME,
  getFiniteNumber,
  getLoanTypeValue,
  getMinimumScenarioDownPaymentPct,
  getRecord,
  hasMortgageInsurance,
  isInterestOnlyEligibleLoanType,
} from './scenarioRecordValues';

type RecordPart = Record<string, unknown>;
type RatioCaps = { maxHousingRatio: number; maxDti: number };

// ---------------------------------------------------------------------------
// Inputs, in groups. A caller supplies the groups it edits; buildPurchaseScenarioRecord
// carries the others over from the record being re-saved.
// ---------------------------------------------------------------------------

export type PurchaseLoanTermsInput = {
  loanType: LoanType;
  salesPrice: number;
  downPaymentPct: number;
  /** Note rate as a percent, e.g. 6.5 */
  interestRate: number;
  termYears: number;
  /** The entered credit score, or null when blank. The scenario itself falls back to 740. */
  creditScore: number | null;
  /** Saved only on USDA scenarios. */
  usda?: UsdaScenarioOptions;
  /** Saved only on VA scenarios. */
  vaLoanUsage?: VaLoanUsage;
  /** Saved only on FHA scenarios. */
  fhaFinanceUfmip?: boolean;
};

export type PurchasePropertyInput = {
  annualTax: number;
  annualIns: number;
  annualFloodIns: number;
  monthlyHoa: number;
  county: string;
  propertyState: string;
  propertyCity?: string | null;
  propertyFolioId?: string | null;
  propertyTaxLookupMode: 'city' | 'folio';
  propertyTaxEntryMode: 'city' | 'folio' | 'address';
  propertyTaxAddressLookupInput?: string | null;
  propertyTaxFolioMode: 'estimate' | 'current';
  homesteadExemption: boolean;
  propertyTaxEstimateMode: 'auto' | 'manual';
  propertyTaxEstimate: Record<string, unknown> | null;
  /** How Taxes/yr and Ins/yr were typed. Absent means dollars. */
  annualTaxInputMode?: 'percentage';
  annualTaxRatePct?: number;
  annualInsInputMode?: 'percentage';
  annualInsRatePct?: number;
};

export type PurchaseQualificationInput = {
  monthlyIncome: number;
  baseMonthlyIncome: number;
  mccIncomeEnabled: boolean;
  mccIncomeAmount: number;
  carPayment: number;
  creditCardPayment: number;
  /** The payment used to qualify. On USDA this already reflects the balance rule. */
  studentLoanPayment: number;
  /** The documented payment as typed. Saved only on USDA scenarios. */
  usdaDocumentedStudentLoanPayment?: number;
  otherDebtPayment: number;
  maxHousingRatio: number;
  maxDti: number;
  browardHpaRatioCapsOverridden: boolean;
  browardHpaRatioCapsOverride: RatioCaps | null;
  /** The program's caps while the Broward HPA note is showing, otherwise null. */
  browardHpaProgramRatioCaps: RatioCaps | null;
};

export type PurchaseCreditsInput = {
  sellerCredit: number;
  sellerCreditType: 'percentage' | 'dollar';
  /** Stored in calculatorState exactly as given: the builder keeps the typed text. */
  earnestMoneyDeposit: string | number;
  /** Stored in calculatorState exactly as given: the builder keeps the typed text. */
  grant: string | number;
};

export type PurchaseOptionsInput = {
  /** The toggle as set. It only takes effect on loan types that allow interest-only. */
  interestOnly: boolean;
  /** The toggle as set. It only takes effect when the loan type and MI allow a waiver. */
  waiveEscrows: boolean;
  allowWaiveEscrowsWithMi: boolean;
  isNewConstruction: boolean;
  taxDueMonth?: number;
  taxDueYear?: number;
  firstPaymentMonth?: number;
  firstPaymentYear?: number;
  /** The plan as chosen. It is saved blank when the loan cannot carry a buydown. */
  buydownPlan: string;
  reserves?: { months: number | null; extraAmount: number | null };
  /** Saved only on DSCR scenarios. */
  prepaymentPenaltyType: string;
};

export type PurchaseMortgageInsuranceInput = {
  /** A typed MI factor in percent, or null when the override is off. Conventional only. */
  customMiFactorPct: number | null;
};

export type PurchaseScenarioInputs = {
  loan?: PurchaseLoanTermsInput;
  property?: PurchasePropertyInput;
  qualification?: PurchaseQualificationInput;
  credits?: PurchaseCreditsInput;
  options?: PurchaseOptionsInput;
  mortgageInsurance?: PurchaseMortgageInsuranceInput;
};

/**
 * Live values the CRM takes from its Cash to Close section instead of the engine result.
 * Leave a value out (undefined) to use the engine's. closingCostResult may be null: the
 * section has not reported yet, and the snapshot saves its cash-to-close lines as null.
 */
export type PurchaseScenarioRecordOverrides = {
  closingCostResult?: ComputeScenarioResult['closingCosts'] | ClosingCostResult | null;
  dpaAmount?: number | null;
  dpaMonthlyPayment?: number | null;
  apr?: number | null;
  financedFeeRate?: number | null;
};

export type PurchaseScenarioRecordParts = {
  scenarioData?: RecordPart | null;
  borrowerInputs?: RecordPart | null;
  qualificationState?: RecordPart | null;
  resultSnapshot?: RecordPart | null;
};

export type PurchaseScenarioRecordLead = {
  subjectAddress?: string | null;
  subjectCity?: string | null;
  subjectZipcode?: string | null;
  /** Used as the calculatorState base when there is no record being re-saved. */
  calculatorState?: RecordPart | null;
};

export type PurchaseScenarioRecord = {
  scenarioData: RecordPart;
  borrowerInputs: RecordPart;
  qualificationState: RecordPart;
  resultSnapshot: RecordPart;
};

/** The qualification figures the snapshot keeps. calculateQualificationResult returns these. */
export type PurchaseQualificationSummary = {
  totalHousingPayment: number;
  totalDebtPayment: number;
  housingRatio: number;
  dtiRatio: number;
  maxHousingRatio: number;
  maxDti: number;
  overallWithinLimit: boolean;
  summary: string;
};

// ---------------------------------------------------------------------------
// Rules shared by the parts
// ---------------------------------------------------------------------------

function isInterestOnlyActive(loan: PurchaseLoanTermsInput, options: PurchaseOptionsInput) {
  return isInterestOnlyEligibleLoanType(loan.loanType) && options.interestOnly;
}

/** Escrows are waived only off USDA and only without MI, unless the MI override is on. */
function isEscrowWaiverActive(
  loan: PurchaseLoanTermsInput,
  options: PurchaseOptionsInput,
  result: ComputeScenarioResult
) {
  return (
    options.waiveEscrows &&
    loan.loanType !== 'USDA' &&
    (!hasMortgageInsurance(result.monthlyMI, result.miRatePct) || options.allowWaiveEscrowsWithMi)
  );
}

function getSavedBuydownPlan(loan: PurchaseLoanTermsInput, options: PurchaseOptionsInput) {
  return supportsTemporaryBuydown(loan.loanType) && !isInterestOnlyActive(loan, options)
    ? options.buydownPlan
    : '';
}

function isCustomMiActive(loan: PurchaseLoanTermsInput, mortgageInsurance: PurchaseMortgageInsuranceInput) {
  const factor = mortgageInsurance.customMiFactorPct;
  return loan.loanType === 'Conventional' && factor != null && Number.isFinite(factor) && factor >= 0;
}

function getDownPaymentAmount(loan: PurchaseLoanTermsInput) {
  return loan.salesPrice * (loan.downPaymentPct / 100);
}

function getMonthlyDebts(qualification: PurchaseQualificationInput) {
  return getTotalMonthlyDebts({
    carPayment: qualification.carPayment,
    creditCardPayment: qualification.creditCardPayment,
    studentLoanPayment: qualification.studentLoanPayment,
    otherDebtPayment: qualification.otherDebtPayment,
  } as QualificationBorrowerInputs);
}

// ---------------------------------------------------------------------------
// The four parts. The CRM calls these directly, each from the callback that used to
// hold the same object literal.
// ---------------------------------------------------------------------------

export function buildPurchaseScenarioData(input: {
  loan: PurchaseLoanTermsInput;
  property: PurchasePropertyInput;
  qualification: Pick<
    PurchaseQualificationInput,
    'maxHousingRatio' | 'maxDti' | 'browardHpaRatioCapsOverridden' | 'browardHpaRatioCapsOverride' | 'browardHpaProgramRatioCaps'
  >;
  credits: PurchaseCreditsInput;
  options: PurchaseOptionsInput;
  mortgageInsurance: PurchaseMortgageInsuranceInput;
  result: ComputeScenarioResult;
  overrides?: PurchaseScenarioRecordOverrides | null;
  /** The saved or live calculatorState the new values are spread over. */
  calculatorStateBase?: unknown;
}): RecordPart {
  const { loan, property, qualification, credits, options, mortgageInsurance, result, overrides } = input;
  const { loanType } = loan;
  const customMiActive = isCustomMiActive(loan, mortgageInsurance);
  const waiveEscrows = isEscrowWaiverActive(loan, options, result);
  const usda = loanType === 'USDA' && loan.usda !== undefined ? { usda: loan.usda } : {};

  return {
    loanType,
    ...usda,
    salesPrice: loan.salesPrice,
    downPaymentPct: loan.downPaymentPct,
    interestRate: loan.interestRate,
    apr: overrides?.apr ?? result.aprRate,
    termYears: loan.termYears,
    creditScore: loan.creditScore ?? 740,
    annualTax: property.annualTax,
    annualIns: property.annualIns,
    annualFloodIns: property.annualFloodIns,
    monthlyHoa: property.monthlyHoa,
    financedFeeRate: overrides?.financedFeeRate ?? result.financedFeeRate,
    customMiFactorPct: customMiActive ? mortgageInsurance.customMiFactorPct : null,
    extraMonthlyHousingPayment: overrides?.dpaMonthlyPayment ?? result.dpaMonthlyPayment,
    maxHousingRatio: qualification.maxHousingRatio,
    maxDti: qualification.maxDti,
    interestOnly: isInterestOnlyActive(loan, options),
    waiveEscrows,
    allowWaiveEscrowsWithMi: options.allowWaiveEscrowsWithMi,
    county: property.county,
    propertyState: property.propertyState,
    propertyCity: property.propertyCity || null,
    propertyFolioId: property.propertyFolioId || null,
    propertyTaxLookupMode: property.propertyTaxLookupMode,
    propertyTaxEntryMode: property.propertyTaxEntryMode,
    propertyTaxAddressLookupInput: property.propertyTaxAddressLookupInput || null,
    propertyTaxFolioMode: property.propertyTaxFolioMode,
    homesteadExemption: property.homesteadExemption,
    propertyTaxEstimateMode: property.propertyTaxEstimateMode,
    propertyTaxEstimate: property.propertyTaxEstimate,
    calculatorState: {
      ...(getRecord(input.calculatorStateBase) ?? {}),
      ...(loanType === 'FHA' && loan.fhaFinanceUfmip !== undefined ? { fhaFinanceUfmip: loan.fhaFinanceUfmip } : {}),
      propertyCity: property.propertyCity || null,
      propertyFolioId: property.propertyFolioId || null,
      propertyTaxLookupMode: property.propertyTaxLookupMode,
      propertyTaxEntryMode: property.propertyTaxEntryMode,
      propertyTaxAddressLookupInput: property.propertyTaxAddressLookupInput || null,
      propertyTaxFolioMode: property.propertyTaxFolioMode,
      homesteadExemption: property.homesteadExemption,
      propertyTaxEstimateMode: property.propertyTaxEstimateMode,
      propertyTaxEstimate: property.propertyTaxEstimate,
      sellerCredit: credits.sellerCredit,
      sellerCreditType: credits.sellerCreditType,
      // Always written, so a scenario switched back to dollars drops its saved percentage.
      annualTaxInputMode: property.annualTaxInputMode,
      annualTaxRatePct: property.annualTaxRatePct,
      annualInsInputMode: property.annualInsInputMode,
      annualInsRatePct: property.annualInsRatePct,
      reserves: options.reserves,
      earnestMoneyDeposit: credits.earnestMoneyDeposit,
      grant: credits.grant,
      waiveEscrows,
      allowWaiveEscrowsWithMi: options.allowWaiveEscrowsWithMi,
      isNewConstruction: options.isNewConstruction,
      taxDueMonth: options.taxDueMonth,
      taxDueYear: options.taxDueYear,
      firstPaymentMonth: options.firstPaymentMonth,
      firstPaymentYear: options.firstPaymentYear,
      buydownPlan: getSavedBuydownPlan(loan, options),
      interestOnly: options.interestOnly,
      prepaymentPenaltyType: loanType === 'DSCR' ? options.prepaymentPenaltyType : '',
      ...(loanType === 'VA' && loan.vaLoanUsage !== undefined ? { vaLoanUsage: loan.vaLoanUsage } : {}),
      ...usda,
      browardHpaRatioCapsOverridden: qualification.browardHpaRatioCapsOverridden,
      browardHpaRatioCapsOverride: qualification.browardHpaRatioCapsOverride,
      browardHpaProgramRatioCaps: qualification.browardHpaProgramRatioCaps,
    },
  };
}

export function buildPurchaseBorrowerInputs(input: {
  loan: Pick<PurchaseLoanTermsInput, 'salesPrice' | 'downPaymentPct'>;
  property: Pick<PurchasePropertyInput, 'annualTax' | 'annualIns' | 'annualFloodIns' | 'monthlyHoa'>;
  qualification: Pick<
    PurchaseQualificationInput,
    'carPayment' | 'creditCardPayment' | 'studentLoanPayment' | 'otherDebtPayment'
  >;
  credits: PurchaseCreditsInput;
}): RecordPart {
  const { loan, property, qualification, credits } = input;
  return {
    salesPrice: loan.salesPrice,
    downPaymentAmount: getDownPaymentAmount(loan as PurchaseLoanTermsInput),
    annualTax: property.annualTax,
    annualIns: property.annualIns,
    annualFloodIns: property.annualFloodIns,
    monthlyHoa: property.monthlyHoa,
    sellerCredit: credits.sellerCredit,
    sellerCreditType: credits.sellerCreditType,
    earnestMoneyDeposit: parseCurrencyInput(credits.earnestMoneyDeposit),
    grant: parseCurrencyInput(credits.grant),
    carPayment: qualification.carPayment,
    creditCardPayment: qualification.creditCardPayment,
    studentLoanPayment: qualification.studentLoanPayment,
    otherDebtPayment: qualification.otherDebtPayment,
    monthlyDebts: getMonthlyDebts(qualification as PurchaseQualificationInput),
  };
}

export function buildPurchaseQualificationState(input: {
  loan: Pick<PurchaseLoanTermsInput, 'loanType' | 'creditScore'>;
  property: Pick<PurchasePropertyInput, 'monthlyHoa'>;
  qualification: PurchaseQualificationInput;
  mortgageInsurance: PurchaseMortgageInsuranceInput;
}): RecordPart {
  const { loan, property, qualification, mortgageInsurance } = input;
  const customMiActive = isCustomMiActive(loan as PurchaseLoanTermsInput, mortgageInsurance);
  return {
    monthlyIncome: qualification.monthlyIncome,
    baseMonthlyIncome: qualification.baseMonthlyIncome,
    mccIncomeEnabled: qualification.mccIncomeEnabled,
    mccIncomeAmount: qualification.mccIncomeAmount,
    carPayment: qualification.carPayment,
    creditCardPayment: qualification.creditCardPayment,
    studentLoanPayment: qualification.studentLoanPayment,
    ...(loan.loanType === 'USDA' && qualification.usdaDocumentedStudentLoanPayment !== undefined
      ? { usdaDocumentedStudentLoanPayment: qualification.usdaDocumentedStudentLoanPayment }
      : {}),
    otherDebtPayment: qualification.otherDebtPayment,
    monthlyHoa: property.monthlyHoa,
    creditScore: loan.creditScore,
    maxHousingRatio: qualification.maxHousingRatio,
    maxDti: qualification.maxDti,
    browardHpaRatioCapsOverridden: qualification.browardHpaRatioCapsOverridden,
    browardHpaRatioCapsOverride: qualification.browardHpaRatioCapsOverride,
    browardHpaProgramRatioCaps: qualification.browardHpaProgramRatioCaps,
    useCustomMiFactor: customMiActive,
    customMiFactor: customMiActive ? mortgageInsurance.customMiFactorPct : null,
  };
}

export function buildPurchaseResultSnapshot(input: {
  loan: PurchaseLoanTermsInput;
  property: PurchasePropertyInput;
  qualification: Pick<
    PurchaseQualificationInput,
    'monthlyIncome' | 'baseMonthlyIncome' | 'mccIncomeEnabled' | 'mccIncomeAmount'
  >;
  options: PurchaseOptionsInput;
  result: ComputeScenarioResult;
  /** From calculateQualificationResult, or null when there is no income to qualify on. */
  qualificationResult: PurchaseQualificationSummary | null;
  overrides?: PurchaseScenarioRecordOverrides | null;
  lead?: PurchaseScenarioRecordLead | null;
  now?: Date;
}): RecordPart {
  const { loan, property, qualification, options, result, qualificationResult, overrides, lead } = input;
  const { loanType } = loan;
  const closingCostsSnapshot: (ComputeScenarioResult['closingCosts'] | ClosingCostResult) | null =
    overrides?.closingCostResult === undefined ? result.closingCosts : overrides.closingCostResult;
  const usdaCosts = closingCostsSnapshot as ComputeScenarioResult['closingCosts'] | null;
  const dpaAmount = overrides?.dpaAmount ?? result.dpaTotalAmount;
  const dpaMonthlyPayment = overrides?.dpaMonthlyPayment ?? result.dpaMonthlyPayment;
  const totalDpaAmount = dpaAmount > 0 && closingCostsSnapshot ? closingCostsSnapshot.dpaCredit : dpaAmount;
  const effectiveLoanExcludingFinancedFee = result.effectiveLoan - result.financedFee;
  const cltv =
    loan.salesPrice > 0 && totalDpaAmount > 0
      ? ((effectiveLoanExcludingFinancedFee + totalDpaAmount) / loan.salesPrice) * 100
      : result.ltv;
  const interestOnly = isInterestOnlyActive(loan, options);
  const waiveEscrows = isEscrowWaiverActive(loan, options, result);

  return {
    generatedAt: (input.now ?? new Date()).toISOString(),
    propertyAddress: lead?.subjectAddress || null,
    propertyCity: property.propertyCity || lead?.subjectCity || null,
    propertyFolioId: property.propertyFolioId || null,
    propertyTaxLookupMode: property.propertyTaxLookupMode,
    propertyTaxEntryMode: property.propertyTaxEntryMode,
    propertyTaxAddressLookupInput: property.propertyTaxAddressLookupInput || null,
    propertyTaxFolioMode: property.propertyTaxFolioMode,
    propertyState: property.propertyState || null,
    closingCostFormulaStatus: closingCostsSnapshot?.formulaStatus ?? null,
    closingCostFormulaLabel: closingCostsSnapshot?.formulaStatusLabel ?? null,
    closingCostFormulaDetail: closingCostsSnapshot?.formulaStatusDetail ?? null,
    closingCostFormulaReviewedThrough: closingCostsSnapshot?.formulaReviewedThrough ?? null,
    propertyZipcode: lead?.subjectZipcode || null,
    salesPrice: loan.salesPrice,
    downPaymentPct: loan.downPaymentPct,
    downPaymentAmount: getDownPaymentAmount(loan),
    loanAmount: result.effectiveLoan,
    baseLoanAmount: Math.max(0, loan.salesPrice - getDownPaymentAmount(loan)),
    totalPayment: result.totalPayment,
    cashToClose: closingCostsSnapshot?.cashToClose ?? null,
    interestRate: loan.interestRate,
    apr: overrides?.apr ?? result.aprRate,
    loanType,
    ltv: result.ltv,
    baseLtv: result.ltv,
    adjustedLtv: result.effectiveLtv,
    cltv,
    miFactor: result.miRatePct,
    termMonths: loan.termYears * 12,
    annualTax: property.annualTax,
    annualIns: property.annualIns,
    annualFloodIns: property.annualFloodIns,
    monthlyHoa: property.monthlyHoa,
    homesteadExemption: property.homesteadExemption,
    propertyTaxEstimateMode: property.propertyTaxEstimateMode,
    propertyTaxEstimate: property.propertyTaxEstimate,
    financedFee: result.financedFee,
    interestOnly,
    waiveEscrows,
    allowWaiveEscrowsWithMi: options.allowWaiveEscrowsWithMi,
    prepaymentPenaltyType: loanType === 'DSCR' ? options.prepaymentPenaltyType : '',
    paymentBreakdown: {
      monthlyPI: result.monthlyPI,
      monthlyMI: result.monthlyMI,
      monthlyTax: result.monthlyTax,
      monthlyIns: result.monthlyIns,
      monthlyFloodIns: result.monthlyFloodIns,
      monthlyHoa: property.monthlyHoa,
      extraMonthlyHousingPayment: dpaMonthlyPayment,
      totalPayment: result.totalPayment,
      interestOnly,
      paymentType: interestOnly ? 'interest_only' : 'amortizing',
      waiveEscrows,
      allowWaiveEscrowsWithMi: options.allowWaiveEscrowsWithMi,
    },
    cashToCloseDetails: closingCostsSnapshot
      ? {
          usdaUpfrontFee: usdaCosts?.usdaUpfrontFee,
          usdaCashGuaranteeFee: usdaCosts?.usdaCashGuaranteeFee,
          fhaCashUfmip: closingCostsSnapshot.fhaCashUfmip,
          mortgageRoundingCash: closingCostsSnapshot.mortgageRoundingCash,
          usdaTechnologyFee: usdaCosts?.usdaTechnologyFee,
          usdaFinancedClosingCosts: usdaCosts?.usdaFinancedClosingCosts,
          lenderFees: closingCostsSnapshot.lenderFees,
          titleFees: closingCostsSnapshot.titleFees,
          governmentFees: closingCostsSnapshot.governmentFees,
          discountPointsAmount: closingCostsSnapshot.discountPointsAmount,
          miBuyoutAmount: closingCostsSnapshot.miBuyoutAmount,
          intangibleTax: closingCostsSnapshot.intangibleTax,
          deedTax: closingCostsSnapshot.deedTax,
          // Only when a live quote named the tax lines, so older records keep their shape.
          ...(closingCostsSnapshot.quotedMortgageTaxItems ? { quotedMortgageTaxItems: closingCostsSnapshot.quotedMortgageTaxItems } : {}),
          ...(closingCostsSnapshot.quotedTransferTaxItems ? { quotedTransferTaxItems: closingCostsSnapshot.quotedTransferTaxItems } : {}),
          dpaProgramFee: closingCostsSnapshot.dpaProgramFee,
          closingCostsTotal: closingCostsSnapshot.closingCostsTotal,
          prepaidTaxes: closingCostsSnapshot.prepaidTaxes,
          prepaidInsurance: closingCostsSnapshot.prepaidInsurance,
          prepaidFloodInsurance: closingCostsSnapshot.prepaidFloodInsurance,
          temporaryBuydownCost: closingCostsSnapshot.temporaryBuydownCost,
          prepaidInterest: closingCostsSnapshot.prepaidInterest,
          prepaidsTotal: closingCostsSnapshot.prepaidsTotal,
          sellerCredit: closingCostsSnapshot.sellerCredit,
          sellerTaxProrationCredit: closingCostsSnapshot.sellerTaxProrationCredit,
          dpaCredit: closingCostsSnapshot.dpaCredit,
          earnestMoneyDeposit: closingCostsSnapshot.earnestMoneyDeposit,
          grant: closingCostsSnapshot.grant,
          totalCredits: closingCostsSnapshot.totalCredits,
          downPayment: closingCostsSnapshot.downPayment,
          cashToClose: closingCostsSnapshot.cashToClose,
        }
      : null,
    qualification: qualificationResult
      ? {
          monthlyIncome: qualification.monthlyIncome,
          baseMonthlyIncome: qualification.baseMonthlyIncome,
          mccIncomeEnabled: qualification.mccIncomeEnabled,
          mccIncomeAmount: qualification.mccIncomeAmount,
          totalHousingPayment: qualificationResult.totalHousingPayment,
          totalDebtPayment: qualificationResult.totalDebtPayment,
          housingRatio: qualificationResult.housingRatio,
          dtiRatio: qualificationResult.dtiRatio,
          maxHousingRatio: qualificationResult.maxHousingRatio,
          maxDti: qualificationResult.maxDti,
          overallWithinLimit: qualificationResult.overallWithinLimit,
          summary: qualificationResult.summary,
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// Carry-over: a group the caller leaves out keeps what the record already holds.
// ---------------------------------------------------------------------------

type GroupName = keyof PurchaseScenarioInputs;

/** Which group owns each key the builder writes. Keys not listed are always recomputed. */
const GROUP_KEYS: Record<GroupName, {
  scenarioData: string[]; calculatorState: string[]; borrowerInputs: string[]; qualificationState: string[];
}> = {
  loan: {
    scenarioData: ['loanType', 'usda', 'salesPrice', 'downPaymentPct', 'interestRate', 'termYears', 'creditScore'],
    calculatorState: ['fhaFinanceUfmip', 'vaLoanUsage', 'usda'],
    borrowerInputs: ['salesPrice', 'downPaymentAmount'],
    qualificationState: ['creditScore'],
  },
  property: {
    scenarioData: [
      'annualTax', 'annualIns', 'annualFloodIns', 'monthlyHoa', 'county', 'propertyState', 'propertyCity',
      'propertyFolioId', 'propertyTaxLookupMode', 'propertyTaxEntryMode', 'propertyTaxAddressLookupInput',
      'propertyTaxFolioMode', 'homesteadExemption', 'propertyTaxEstimateMode', 'propertyTaxEstimate',
    ],
    calculatorState: [
      'propertyCity', 'propertyFolioId', 'propertyTaxLookupMode', 'propertyTaxEntryMode',
      'propertyTaxAddressLookupInput', 'propertyTaxFolioMode', 'homesteadExemption', 'propertyTaxEstimateMode',
      'propertyTaxEstimate', 'annualTaxInputMode', 'annualTaxRatePct', 'annualInsInputMode', 'annualInsRatePct',
    ],
    borrowerInputs: ['annualTax', 'annualIns', 'annualFloodIns', 'monthlyHoa'],
    qualificationState: ['monthlyHoa'],
  },
  qualification: {
    scenarioData: ['maxHousingRatio', 'maxDti'],
    calculatorState: ['browardHpaRatioCapsOverridden', 'browardHpaRatioCapsOverride', 'browardHpaProgramRatioCaps'],
    borrowerInputs: ['carPayment', 'creditCardPayment', 'studentLoanPayment', 'otherDebtPayment', 'monthlyDebts'],
    qualificationState: [
      'monthlyIncome', 'baseMonthlyIncome', 'mccIncomeEnabled', 'mccIncomeAmount', 'carPayment', 'creditCardPayment',
      'studentLoanPayment', 'usdaDocumentedStudentLoanPayment', 'otherDebtPayment', 'maxHousingRatio', 'maxDti',
      'browardHpaRatioCapsOverridden', 'browardHpaRatioCapsOverride', 'browardHpaProgramRatioCaps',
    ],
  },
  credits: {
    scenarioData: [],
    calculatorState: ['sellerCredit', 'sellerCreditType', 'earnestMoneyDeposit', 'grant'],
    borrowerInputs: ['sellerCredit', 'sellerCreditType', 'earnestMoneyDeposit', 'grant'],
    qualificationState: [],
  },
  options: {
    scenarioData: ['allowWaiveEscrowsWithMi'],
    // waiveEscrows, buydownPlan and prepaymentPenaltyType depend on the loan type and MI
    // as well, so they are recomputed from the carried-over choice instead of copied.
    calculatorState: [
      'reserves', 'allowWaiveEscrowsWithMi', 'isNewConstruction', 'taxDueMonth', 'taxDueYear',
      'firstPaymentMonth', 'firstPaymentYear', 'interestOnly',
    ],
    borrowerInputs: [],
    qualificationState: [],
  },
  mortgageInsurance: {
    scenarioData: ['customMiFactorPct'],
    calculatorState: [],
    borrowerInputs: [],
    qualificationState: ['useCustomMiFactor', 'customMiFactor'],
  },
};

/** Recomputed option keys that an older record may not hold. They are not added when blank. */
const RECOMPUTED_OPTION_KEYS = ['waiveEscrows', 'buydownPlan', 'prepaymentPenaltyType'];

function stringOr<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function textOrNull(value: unknown) {
  return typeof value === 'string' && value ? value : null;
}

function ratioCapsOrNull(value: unknown): RatioCaps | null {
  const record = getRecord(value);
  const maxHousingRatio = getFiniteNumber(record?.maxHousingRatio);
  const maxDti = getFiniteNumber(record?.maxDti);
  return maxHousingRatio != null && maxDti != null ? { maxHousingRatio, maxDti } : null;
}

function getVaLoanUsage(value: unknown): VaLoanUsage | undefined {
  return value === 'firstUse' || value === 'subsequentUse' || value === 'exempt' ? value : undefined;
}

/** The groups a saved record holds, so a caller's missing groups can be filled from it. */
function readGroups(existing: PurchaseScenarioRecordParts | null | undefined, calculatorState: RecordPart) {
  const scenarioData = getRecord(existing?.scenarioData) ?? {};
  const borrowerInputs = getRecord(existing?.borrowerInputs) ?? {};
  const qualificationState = getRecord(existing?.qualificationState) ?? {};
  const loanType = getLoanTypeValue(scenarioData.loanType);
  const number = (value: unknown, fallback = 0) => getFiniteNumber(value) ?? fallback;
  const reserves = getRecord(calculatorState.reserves);
  const taxModes = {
    ...(calculatorState.annualTaxInputMode === 'percentage' ? { annualTaxInputMode: 'percentage' as const } : {}),
    ...(getFiniteNumber(calculatorState.annualTaxRatePct) != null ? { annualTaxRatePct: number(calculatorState.annualTaxRatePct) } : {}),
    ...(calculatorState.annualInsInputMode === 'percentage' ? { annualInsInputMode: 'percentage' as const } : {}),
    ...(getFiniteNumber(calculatorState.annualInsRatePct) != null ? { annualInsRatePct: number(calculatorState.annualInsRatePct) } : {}),
  };

  const loan: PurchaseLoanTermsInput = {
    loanType,
    salesPrice: number(scenarioData.salesPrice),
    downPaymentPct: getFiniteNumber(scenarioData.downPaymentPct) ?? getMinimumScenarioDownPaymentPct(loanType),
    interestRate: number(scenarioData.interestRate),
    termYears: number(scenarioData.termYears, 30),
    // qualificationState keeps the score as entered (null when blank); scenarioData holds
    // the effective score, which falls back to 740.
    creditScore: 'creditScore' in qualificationState
      ? getFiniteNumber(qualificationState.creditScore)
      : getFiniteNumber(scenarioData.creditScore),
    ...(loanType === 'USDA' ? { usda: normalizeUsdaOptions(scenarioData.usda ?? calculatorState.usda) } : {}),
    vaLoanUsage: getVaLoanUsage(calculatorState.vaLoanUsage),
    ...(typeof calculatorState.fhaFinanceUfmip === 'boolean' ? { fhaFinanceUfmip: calculatorState.fhaFinanceUfmip } : {}),
  };
  const property: PurchasePropertyInput = {
    annualTax: number(scenarioData.annualTax),
    annualIns: number(scenarioData.annualIns),
    annualFloodIns: number(scenarioData.annualFloodIns),
    monthlyHoa: getFiniteNumber(qualificationState.monthlyHoa) ?? number(scenarioData.monthlyHoa),
    county: typeof scenarioData.county === 'string' ? scenarioData.county : '',
    propertyState: typeof scenarioData.propertyState === 'string' ? scenarioData.propertyState : '',
    propertyCity: textOrNull(scenarioData.propertyCity),
    propertyFolioId: textOrNull(scenarioData.propertyFolioId),
    propertyTaxLookupMode: stringOr(scenarioData.propertyTaxLookupMode, ['city', 'folio'] as const, 'city'),
    propertyTaxEntryMode: stringOr(scenarioData.propertyTaxEntryMode, ['city', 'folio', 'address'] as const, 'city'),
    propertyTaxAddressLookupInput: textOrNull(scenarioData.propertyTaxAddressLookupInput),
    propertyTaxFolioMode: stringOr(scenarioData.propertyTaxFolioMode, ['estimate', 'current'] as const, 'estimate'),
    homesteadExemption: scenarioData.homesteadExemption === true,
    propertyTaxEstimateMode: stringOr(scenarioData.propertyTaxEstimateMode, ['auto', 'manual'] as const, 'auto'),
    propertyTaxEstimate: getRecord(scenarioData.propertyTaxEstimate),
    ...taxModes,
  };
  const qualification: PurchaseQualificationInput = {
    monthlyIncome: number(qualificationState.monthlyIncome),
    baseMonthlyIncome: getFiniteNumber(qualificationState.baseMonthlyIncome) ?? number(qualificationState.monthlyIncome),
    mccIncomeEnabled: qualificationState.mccIncomeEnabled === true,
    mccIncomeAmount: number(qualificationState.mccIncomeAmount),
    carPayment: getFiniteNumber(qualificationState.carPayment) ?? number(borrowerInputs.carPayment),
    creditCardPayment: getFiniteNumber(qualificationState.creditCardPayment) ?? number(borrowerInputs.creditCardPayment),
    studentLoanPayment: getFiniteNumber(qualificationState.studentLoanPayment) ?? number(borrowerInputs.studentLoanPayment),
    ...(getFiniteNumber(qualificationState.usdaDocumentedStudentLoanPayment) != null
      ? { usdaDocumentedStudentLoanPayment: number(qualificationState.usdaDocumentedStudentLoanPayment) }
      : {}),
    otherDebtPayment: getFiniteNumber(qualificationState.otherDebtPayment) ?? number(borrowerInputs.otherDebtPayment),
    maxHousingRatio: getFiniteNumber(qualificationState.maxHousingRatio) ?? number(scenarioData.maxHousingRatio),
    maxDti: getFiniteNumber(qualificationState.maxDti) ?? number(scenarioData.maxDti),
    browardHpaRatioCapsOverridden: qualificationState.browardHpaRatioCapsOverridden === true,
    browardHpaRatioCapsOverride: ratioCapsOrNull(qualificationState.browardHpaRatioCapsOverride),
    browardHpaProgramRatioCaps: ratioCapsOrNull(qualificationState.browardHpaProgramRatioCaps),
  };
  const sellerCreditType = borrowerInputs.sellerCreditType ?? calculatorState.sellerCreditType;
  const typedAmount = (key: 'earnestMoneyDeposit' | 'grant'): string | number => {
    const value = calculatorState[key] ?? borrowerInputs[key];
    return typeof value === 'string' || typeof value === 'number' ? value : '';
  };
  const credits: PurchaseCreditsInput = {
    sellerCredit: getFiniteNumber(borrowerInputs.sellerCredit) ?? number(calculatorState.sellerCredit),
    sellerCreditType: sellerCreditType === 'dollar' ? 'dollar' : 'percentage',
    earnestMoneyDeposit: typedAmount('earnestMoneyDeposit'),
    grant: typedAmount('grant'),
  };
  const options: PurchaseOptionsInput = {
    interestOnly: calculatorState.interestOnly === true,
    waiveEscrows: calculatorState.waiveEscrows === true,
    allowWaiveEscrowsWithMi: calculatorState.allowWaiveEscrowsWithMi === true,
    isNewConstruction: calculatorState.isNewConstruction === true,
    taxDueMonth: getFiniteNumber(calculatorState.taxDueMonth) ?? undefined,
    taxDueYear: getFiniteNumber(calculatorState.taxDueYear) ?? undefined,
    firstPaymentMonth: getFiniteNumber(calculatorState.firstPaymentMonth) ?? undefined,
    firstPaymentYear: getFiniteNumber(calculatorState.firstPaymentYear) ?? undefined,
    buydownPlan: typeof calculatorState.buydownPlan === 'string' ? calculatorState.buydownPlan : '',
    ...(reserves
      ? { reserves: { months: getFiniteNumber(reserves.months), extraAmount: getFiniteNumber(reserves.extraAmount) } }
      : {}),
    prepaymentPenaltyType: typeof calculatorState.prepaymentPenaltyType === 'string' ? calculatorState.prepaymentPenaltyType : '',
  };
  const mortgageInsurance: PurchaseMortgageInsuranceInput = {
    customMiFactorPct: qualificationState.useCustomMiFactor === true
      ? getFiniteNumber(qualificationState.customMiFactor)
      : null,
  };
  return { loan, property, qualification, credits, options, mortgageInsurance };
}

/** Every group, with the dates a blank scenario always sets. */
export type PurchaseScenarioDefaults = Required<PurchaseScenarioInputs> & {
  options: PurchaseOptionsInput &
    Required<Pick<PurchaseOptionsInput, 'taxDueMonth' | 'taxDueYear' | 'firstPaymentMonth' | 'firstPaymentYear'>>;
};

/** The month and year of the first payment the Scenario Builder suggests: two months out. */
function getDefaultFirstPayment(now: Date) {
  const date = new Date(now.getTime());
  date.setMonth(date.getMonth() + 2);
  date.setDate(1);
  return { month: date.getMonth() + 1, year: date.getFullYear() };
}

/** November taxes: this year's bill until October, then next year's. */
function getDefaultTaxDueYear(now: Date) {
  return now.getMonth() + 1 >= 10 ? now.getFullYear() + 1 : now.getFullYear();
}

/**
 * The six input groups the Scenario Builder starts a blank purchase scenario with when
 * the lead gives it nothing: ratio caps for the loan type, city tax lookup, November tax
 * due date, a first payment two months out, no credits and no options.
 *
 * Values the CRM takes from the lead or the rate feed are placeholders to fill in:
 * salesPrice (450,000, the CRM's own fallback), interestRate (0: use the market rate),
 * creditScore (null), annualTax and annualIns (1.5% and 0.5% of the price) and income.
 * downPaymentPct is the loan type's minimum, as when the loan type is picked.
 */
export function getDefaultPurchaseScenarioInputs(input: {
  loanType: LoanType;
  state?: string | null;
  county?: string | null;
  now?: Date;
}): PurchaseScenarioDefaults {
  const { loanType } = input;
  const now = input.now ?? new Date();
  const propertyState = (input.state || 'FL').trim().toUpperCase();
  const salesPrice = 450_000;
  const ratioCaps = getDefaultRatioCaps(loanType);
  const firstPayment = getDefaultFirstPayment(now);

  return {
    loan: {
      loanType,
      salesPrice,
      downPaymentPct: getMinimumScenarioDownPaymentPct(loanType),
      interestRate: 0,
      termYears: 30,
      creditScore: null,
      ...(loanType === 'USDA' ? { usda: { ...normalizeUsdaOptions({}), appraisedValue: salesPrice } } : {}),
      ...(loanType === 'VA' ? { vaLoanUsage: 'firstUse' as const } : {}),
      ...(loanType === 'FHA' ? { fhaFinanceUfmip: true } : {}),
    },
    property: {
      annualTax: Math.round(salesPrice * 0.015),
      annualIns: Math.round(salesPrice * 0.005),
      annualFloodIns: 0,
      monthlyHoa: 0,
      county: input.county || (propertyState === 'FL' ? 'Broward' : ''),
      propertyState,
      propertyCity: '',
      propertyFolioId: '',
      propertyTaxLookupMode: 'city',
      propertyTaxEntryMode: 'city',
      propertyTaxAddressLookupInput: '',
      propertyTaxFolioMode: 'current',
      homesteadExemption: true,
      propertyTaxEstimateMode: 'auto',
      propertyTaxEstimate: null,
    },
    qualification: {
      monthlyIncome: 0,
      baseMonthlyIncome: 0,
      mccIncomeEnabled: false,
      mccIncomeAmount: DEFAULT_MCC_MONTHLY_INCOME,
      carPayment: 0,
      creditCardPayment: 0,
      studentLoanPayment: 0,
      ...(loanType === 'USDA' ? { usdaDocumentedStudentLoanPayment: 0 } : {}),
      otherDebtPayment: 0,
      maxHousingRatio: ratioCaps.maxHousingRatio,
      maxDti: ratioCaps.maxDti,
      browardHpaRatioCapsOverridden: false,
      browardHpaRatioCapsOverride: null,
      browardHpaProgramRatioCaps: null,
    },
    credits: { sellerCredit: 0, sellerCreditType: 'percentage', earnestMoneyDeposit: '0', grant: '0' },
    options: {
      interestOnly: false,
      waiveEscrows: false,
      allowWaiveEscrowsWithMi: false,
      isNewConstruction: false,
      taxDueMonth: 11,
      taxDueYear: getDefaultTaxDueYear(now),
      firstPaymentMonth: firstPayment.month,
      firstPaymentYear: firstPayment.year,
      buydownPlan: '',
      prepaymentPenaltyType: '',
    },
    mortgageInsurance: { customMiFactorPct: null },
  };
}

function restoreKeys(target: RecordPart, saved: RecordPart | null, keys: string[]) {
  for (const key of keys) {
    if (saved && key in saved) target[key] = saved[key];
    else delete target[key];
  }
}

/**
 * Builds the four parts the `save` action of api/leads/scenarios.ts stores for a purchase
 * scenario.
 *
 * - `inputs` holds the groups the caller edits. A group left out is carried over from
 *   `existing` exactly as saved; a group supplied is rebuilt.
 * - calculatorState is always spread over the existing one, so a buydown, MI buyout,
 *   custom fees, discount points and DPA the caller knows nothing about survive.
 * - `result` must come from computeScenario run on the same values. When re-saving, get
 *   its inputs from getComputeInputsFromScenarioRecord so the preserved calculatorState
 *   is priced in.
 */
export function buildPurchaseScenarioRecord(input: {
  inputs: PurchaseScenarioInputs;
  result: ComputeScenarioResult;
  overrides?: PurchaseScenarioRecordOverrides | null;
  existing?: PurchaseScenarioRecordParts | null;
  lead?: PurchaseScenarioRecordLead | null;
  now?: Date;
}): PurchaseScenarioRecord {
  const { inputs, result, overrides, existing, lead } = input;
  const existingScenarioData = getRecord(existing?.scenarioData);
  const calculatorStateBase = getRecord(existingScenarioData?.calculatorState ?? lead?.calculatorState ?? null) ?? {};
  const saved = readGroups(existing, calculatorStateBase);
  const groups = {
    loan: inputs.loan ?? saved.loan,
    property: inputs.property ?? saved.property,
    qualification: inputs.qualification ?? saved.qualification,
    credits: inputs.credits ?? saved.credits,
    options: inputs.options ?? saved.options,
    mortgageInsurance: inputs.mortgageInsurance ?? saved.mortgageInsurance,
  };

  const scenarioData = buildPurchaseScenarioData({ ...groups, result, overrides, calculatorStateBase });
  const borrowerInputs = buildPurchaseBorrowerInputs(groups);
  const qualificationState = buildPurchaseQualificationState(groups);

  const calculatorState = scenarioData.calculatorState as RecordPart;
  for (const group of Object.keys(GROUP_KEYS) as GroupName[]) {
    if (inputs[group]) continue;
    restoreKeys(scenarioData, existingScenarioData, GROUP_KEYS[group].scenarioData);
    restoreKeys(calculatorState, calculatorStateBase, GROUP_KEYS[group].calculatorState);
    restoreKeys(borrowerInputs, getRecord(existing?.borrowerInputs), GROUP_KEYS[group].borrowerInputs);
    restoreKeys(qualificationState, getRecord(existing?.qualificationState), GROUP_KEYS[group].qualificationState);
  }
  if (!inputs.options) {
    for (const key of RECOMPUTED_OPTION_KEYS) {
      if (!(key in calculatorStateBase) && !calculatorState[key]) delete calculatorState[key];
    }
  }

  const monthlyIncome = groups.qualification.monthlyIncome;
  const qualificationResult = monthlyIncome > 0
    ? calculateQualificationResult({
        lockedMonthlyIncome: monthlyIncome,
        scenarioData: scenarioData as unknown as QualificationScenarioData,
        borrowerInputs: borrowerInputs as unknown as QualificationBorrowerInputs,
      })
    : null;

  return {
    scenarioData,
    borrowerInputs,
    qualificationState,
    resultSnapshot: buildPurchaseResultSnapshot({
      ...groups, result, qualificationResult, overrides, lead, now: input.now,
    }),
  };
}

// ---------------------------------------------------------------------------
// Reading a saved record
// ---------------------------------------------------------------------------

/**
 * All six input groups a saved purchase record holds, read the way
 * buildPurchaseScenarioRecord reads a group the caller leaves out. Change a few fields of
 * a group and pass the group back whole. Returns null for a record that is not a purchase
 * scenario.
 */
export function getPurchaseScenarioInputsFromRecord(
  record: PurchaseScenarioRecordParts | null | undefined
): Required<PurchaseScenarioInputs> | null {
  const scenarioData = getRecord(record?.scenarioData);
  if (!scenarioData) return null;
  if (scenarioData.scenarioKind === 'second_lien' || scenarioData.scenarioKind === 'refinance') return null;
  return readGroups(record, getRecord(scenarioData.calculatorState) ?? {});
}

/**
 * computeScenario inputs for a saved purchase record, with its calculatorState kept, so
 * a recalculation prices in the buydown, custom fees, DPA and anything else it holds.
 * Returns null for a record that is not a purchase scenario.
 */
export function getComputeInputsFromScenarioRecord(
  record: PurchaseScenarioRecordParts | null | undefined
): ComputeScenarioInputs | null {
  const scenarioRecord = getRecord(record?.scenarioData);
  if (!scenarioRecord) return null;
  if (scenarioRecord.scenarioKind === 'second_lien' || scenarioRecord.scenarioKind === 'refinance') return null;

  const loanType = getLoanTypeValue(scenarioRecord.loanType);
  const borrowerRecord = getRecord(record?.borrowerInputs);
  const qualificationRecord = getRecord(record?.qualificationState);
  const persistedCalculatorState = getRecord(scenarioRecord.calculatorState);
  const sellerCredit =
    getFiniteNumber(borrowerRecord?.sellerCredit) ?? getFiniteNumber(persistedCalculatorState?.sellerCredit);
  const sellerCreditType =
    borrowerRecord?.sellerCreditType === 'dollar' || borrowerRecord?.sellerCreditType === 'percentage'
      ? borrowerRecord.sellerCreditType
      : persistedCalculatorState?.sellerCreditType === 'dollar' || persistedCalculatorState?.sellerCreditType === 'percentage'
        ? persistedCalculatorState.sellerCreditType
        : undefined;
  const calculatorState: ScenarioCalculatorState = {
    ...(persistedCalculatorState ?? {}),
    grant: getFiniteNumber(borrowerRecord?.grant) ?? getFiniteNumber(persistedCalculatorState?.grant) ?? 0,
    ...(sellerCredit != null ? { sellerCredit } : {}),
    ...(sellerCreditType ? { sellerCreditType } : {}),
  };
  const customMiFactorPct =
    qualificationRecord?.useCustomMiFactor === true
      ? getFiniteNumber(qualificationRecord.customMiFactor)
      : null;

  return {
    loanType,
    ...(loanType === 'USDA' ? { usda: normalizeUsdaOptions(scenarioRecord.usda ?? calculatorState.usda) } : {}),
    salesPrice: getFiniteNumber(scenarioRecord.salesPrice) ?? 0,
    downPaymentPct:
      getFiniteNumber(scenarioRecord.downPaymentPct) ?? getMinimumScenarioDownPaymentPct(loanType),
    noteRatePct: getFiniteNumber(scenarioRecord.interestRate) ?? 0,
    termYears: getFiniteNumber(scenarioRecord.termYears) ?? 30,
    vaLoanUsage: getVaLoanUsage(calculatorState?.vaLoanUsage),
    creditScore:
      getFiniteNumber(qualificationRecord?.creditScore) ??
      getFiniteNumber(scenarioRecord.creditScore) ??
      740,
    annualTax: getFiniteNumber(scenarioRecord.annualTax) ?? 0,
    annualIns: getFiniteNumber(scenarioRecord.annualIns) ?? 0,
    annualFloodIns: getFiniteNumber(scenarioRecord.annualFloodIns) ?? 0,
    monthlyHoa:
      getFiniteNumber(qualificationRecord?.monthlyHoa) ??
      getFiniteNumber(scenarioRecord.monthlyHoa) ??
      0,
    county: typeof scenarioRecord.county === 'string' ? scenarioRecord.county : '',
    state:
      typeof scenarioRecord.propertyState === 'string'
        ? scenarioRecord.propertyState
        : typeof getRecord(record?.resultSnapshot)?.propertyState === 'string'
          ? String(getRecord(record?.resultSnapshot)?.propertyState)
          : undefined,
    calculatorState,
    customMiFactorPct,
  };
}

export type PurchaseScenarioFeatures = {
  dpa: boolean;
  secondDpa: boolean;
  buydown: boolean;
  miBuyout: boolean;
  customFees: boolean;
  discountPoints: boolean;
  interestOnly: boolean;
  waivedEscrows: boolean;
  newConstruction: boolean;
  reserves: boolean;
  floodInsurance: boolean;
  earnestMoneyDeposit: boolean;
  grant: boolean;
  sellerCredit: boolean;
  customMiFactor: boolean;
  /** USDA settings other than how the guarantee fee is paid. */
  usdaOptions: boolean;
};

const USDA_FEE_PAYMENT_KEYS = ['upfrontFeePayment', 'upfrontFeeCashAmount'];

/**
 * What a saved purchase scenario uses, as plain flags. The caller decides what to do with
 * them (the mobile app opens a scenario view-only when it uses something it cannot edit).
 */
export function getPurchaseScenarioFeatures(
  record: PurchaseScenarioRecordParts | null | undefined
): PurchaseScenarioFeatures {
  const scenarioData = getRecord(record?.scenarioData) ?? {};
  const borrowerInputs = getRecord(record?.borrowerInputs) ?? {};
  const qualificationState = getRecord(record?.qualificationState) ?? {};
  const calculatorState = getRecord(scenarioData.calculatorState) ?? {};
  const loanType = getLoanTypeValue(scenarioData.loanType);
  const amount = (key: string) => parseCurrencyInput(calculatorState[key] ?? borrowerInputs[key]) > 0;

  const customFees = getRecord(calculatorState.customFees);
  const defaultFees = getDefaultClosingCostFees(
    typeof scenarioData.propertyState === 'string' ? scenarioData.propertyState : null
  ) as unknown as RecordPart;
  const reserves = getRecord(calculatorState.reserves);

  const usda = loanType === 'USDA'
    ? normalizeUsdaOptions(scenarioData.usda ?? calculatorState.usda) as RecordPart
    : null;
  const usdaDefaults = normalizeUsdaOptions({}) as RecordPart;

  return {
    dpa: calculatorState.useDpa === true && Boolean(calculatorState.dpaProgram),
    secondDpa: calculatorState.useSecondDpa === true && Boolean(calculatorState.secondDpaProgram),
    buydown: typeof calculatorState.buydownPlan === 'string' && calculatorState.buydownPlan !== '',
    miBuyout: calculatorState.miBuyoutEnabled === true,
    customFees: customFees != null
      && Object.keys(customFees).some((key) => getFiniteNumber(customFees[key]) !== getFiniteNumber(defaultFees[key])),
    discountPoints: (getFiniteNumber(calculatorState.discountPoints) ?? 0) !== 0,
    interestOnly: scenarioData.interestOnly === true,
    waivedEscrows: scenarioData.waiveEscrows === true || calculatorState.waiveEscrows === true,
    newConstruction: calculatorState.isNewConstruction === true,
    reserves: (getFiniteNumber(reserves?.months) ?? 0) > 0 || (getFiniteNumber(reserves?.extraAmount) ?? 0) > 0,
    floodInsurance: (getFiniteNumber(scenarioData.annualFloodIns) ?? 0) > 0,
    earnestMoneyDeposit: amount('earnestMoneyDeposit'),
    grant: amount('grant'),
    sellerCredit: (getFiniteNumber(borrowerInputs.sellerCredit) ?? getFiniteNumber(calculatorState.sellerCredit) ?? 0) > 0,
    customMiFactor: qualificationState.useCustomMiFactor === true || getFiniteNumber(scenarioData.customMiFactorPct) != null,
    usdaOptions: usda != null && [...new Set([...Object.keys(usda), ...Object.keys(usdaDefaults)])]
      .some((key) => !USDA_FEE_PAYMENT_KEYS.includes(key) && usda[key] !== usdaDefaults[key]),
  };
}
