// src/lib/mortgage/secondLienRecord.ts
//
// The record a saved 2nd lien scenario holds: scenarioData, borrowerInputs,
// qualificationState and resultSnapshot. The CRM Scenario Builder and the mobile app both
// build it here, so a 2nd lien reads the same shape whichever one saved it.
//
// React-free with relative imports only: the app's sync script follows every import of
// this file and copies it. Do not import a component file or config/siteBrand.ts.

import type { LoanType } from '../../utils/calculateMI';
import {
  getDefaultRatioCaps,
  getTotalMonthlyDebts,
  type QualificationBorrowerInputs,
} from '../../utils/qualification';
import { calculateSecondLienQualificationResult } from './secondLienQualification';
import {
  getSecondLienInvestorValue,
  getSecondLienInvestorPreset,
  type SecondLienClosingInput,
  type SecondLienLoanInput,
  type SecondLienPropertyInput,
  type SecondLienScenarioInputs,
  type SecondLienScenarioResult,
} from './secondLienScenario';
import {
  buildPurchaseQualificationState,
  type PurchaseQualificationInput,
} from './scenarioRecord';
import {
  DEFAULT_MCC_MONTHLY_INCOME,
  getFiniteNumber,
  getRecord,
} from './scenarioRecordValues';

type RecordPart = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Inputs, in groups. A caller supplies the groups it edits; buildSecondLienScenarioRecord
// carries the others over from the record being re-saved.
// ---------------------------------------------------------------------------

export type SecondLienRecordPropertyInput = SecondLienPropertyInput & {
  propertyState: string;
};

/**
 * Income, debts and ratio caps, with the credit score the qualification state keeps.
 * loanType and customMiFactorPct exist only so the record matches what the CRM saved when
 * its loan-type and MI-factor fields were left over from another scenario; the mobile app
 * leaves them out (Conventional, no custom factor).
 */
export type SecondLienQualificationInput = PurchaseQualificationInput & {
  creditScore: number | null;
  loanType?: LoanType;
  customMiFactorPct?: number | null;
};

export type SecondLienScenarioRecordInputs = {
  loan?: SecondLienLoanInput;
  property?: SecondLienRecordPropertyInput;
  closing?: SecondLienClosingInput;
  qualification?: SecondLienQualificationInput;
};

export type SecondLienScenarioRecordParts = {
  scenarioData?: RecordPart | null;
  borrowerInputs?: RecordPart | null;
  qualificationState?: RecordPart | null;
  resultSnapshot?: RecordPart | null;
};

export type SecondLienScenarioRecordLead = {
  subjectAddress?: string | null;
  subjectCity?: string | null;
  subjectZipcode?: string | null;
};

export type SecondLienScenarioRecord = {
  scenarioData: RecordPart;
  borrowerInputs: RecordPart;
  qualificationState: RecordPart;
  resultSnapshot: RecordPart;
};

/** computeSecondLienScenario inputs for a set of groups. */
export function buildSecondLienComputeInputs(groups: Required<SecondLienScenarioRecordInputs>): SecondLienScenarioInputs {
  return {
    loan: groups.loan,
    property: {
      annualTax: groups.property.annualTax,
      annualIns: groups.property.annualIns,
      annualFloodIns: groups.property.annualFloodIns,
      monthlyHoa: groups.property.monthlyHoa,
      county: groups.property.county,
    },
    closing: groups.closing,
  };
}

// ---------------------------------------------------------------------------
// The parts
// ---------------------------------------------------------------------------

function getMonthlyDebts(qualification: PurchaseQualificationInput) {
  return getTotalMonthlyDebts({
    carPayment: qualification.carPayment,
    creditCardPayment: qualification.creditCardPayment,
    studentLoanPayment: qualification.studentLoanPayment,
    otherDebtPayment: qualification.otherDebtPayment,
  } as QualificationBorrowerInputs);
}

export function buildSecondLienRecordScenarioData(input: {
  inputs: Required<SecondLienScenarioRecordInputs>;
  result: SecondLienScenarioResult;
}): RecordPart {
  const { loan, property } = input.inputs;
  const { result } = input;
  const closingFees = result.closingFees;
  return {
    scenarioKind: 'second_lien',
    propertyValue: result.propertyValue,
    firstMortgageBalance: result.firstMortgageBalance,
    firstMortgagePayment: result.firstMortgagePayment,
    secondLienAmount: result.amount,
    secondLienRate: result.rate,
    secondLienTermYears: loan.secondLienTermYears,
    secondLienPaymentType: loan.secondLienPaymentType,
    maxCltv: result.maxCltv,
    annualTax: property.annualTax,
    annualIns: property.annualIns,
    annualFloodIns: property.annualFloodIns,
    monthlyHoa: property.monthlyHoa,
    county: property.county,
    cltv: result.cltv,
    combinedLoanBalance: result.combinedLoanBalance,
    secondLienPayment: result.secondLienPayment,
    totalMortgagePayment: result.totalMortgagePayment,
    totalHousingPayment: result.totalHousingPayment,
    availableSecondLien: result.availableSecondLien,
    remainingEquity: result.remainingEquity,
    overMaxCltvAmount: result.overMaxCltvAmount,
    isWithinMaxCltv: result.isWithinMaxCltv,
    closingFees,
    secondLienClosingCosts: closingFees.closingCosts,
    debtsPaidOff: closingFees.debtsPaidOff,
    cashToBorrower: closingFees.cashToBorrower,
    cashToClose: closingFees.cashToClose,
    aprRate: closingFees.aprRate,
    aprFees: closingFees.aprFees,
  };
}

export function buildSecondLienRecordBorrowerInputs(input: {
  inputs: Required<SecondLienScenarioRecordInputs>;
  result: SecondLienScenarioResult;
}): RecordPart {
  const { property, qualification } = input.inputs;
  return {
    salesPrice: input.result.propertyValue,
    downPaymentAmount: 0,
    annualTax: property.annualTax,
    annualIns: property.annualIns,
    annualFloodIns: property.annualFloodIns,
    monthlyHoa: property.monthlyHoa,
    sellerCredit: 0,
    sellerCreditType: 'dollar',
    carPayment: qualification.carPayment,
    creditCardPayment: qualification.creditCardPayment,
    studentLoanPayment: qualification.studentLoanPayment,
    otherDebtPayment: qualification.otherDebtPayment,
    monthlyDebts: getMonthlyDebts(qualification),
  };
}

export function buildSecondLienRecordQualificationState(inputs: Required<SecondLienScenarioRecordInputs>): RecordPart {
  const { property, qualification } = inputs;
  return buildPurchaseQualificationState({
    loan: { loanType: qualification.loanType ?? 'Conventional', creditScore: qualification.creditScore },
    property: { monthlyHoa: property.monthlyHoa },
    qualification,
    mortgageInsurance: { customMiFactorPct: qualification.customMiFactorPct ?? null },
  });
}

export function buildSecondLienRecordResultSnapshot(input: {
  inputs: Required<SecondLienScenarioRecordInputs>;
  result: SecondLienScenarioResult;
  lead?: SecondLienScenarioRecordLead | null;
  now?: Date;
}): RecordPart {
  const { inputs, result, lead } = input;
  const { loan, property, qualification } = inputs;
  const closingFees = result.closingFees;
  const qualificationResult = qualification.monthlyIncome > 0
    ? calculateSecondLienQualificationResult({
        monthlyIncome: qualification.monthlyIncome,
        propertyValue: result.propertyValue,
        firstMortgageBalance: result.firstMortgageBalance,
        firstMortgagePayment: result.firstMortgagePayment,
        secondLienAmount: result.amount,
        secondLienPayment: result.secondLienPayment,
        monthlyTax: property.annualTax / 12,
        monthlyIns: property.annualIns / 12,
        monthlyFloodIns: Math.max(0, property.annualFloodIns) / 12,
        monthlyHoa: property.monthlyHoa,
        monthlyDebts: getMonthlyDebts(qualification),
        maxHousingRatio: qualification.maxHousingRatio,
        maxDti: qualification.maxDti,
        interestOnly: loan.secondLienPaymentType === 'interest_only',
      })
    : null;

  return {
    generatedAt: (input.now ?? new Date()).toISOString(),
    scenarioKind: 'second_lien',
    propertyAddress: lead?.subjectAddress || null,
    propertyCity: lead?.subjectCity || null,
    propertyState: property.propertyState || null,
    propertyZipcode: lead?.subjectZipcode || null,
    propertyValue: result.propertyValue,
    firstMortgageBalance: result.firstMortgageBalance,
    firstMortgagePayment: result.firstMortgagePayment,
    secondLienAmount: result.amount,
    secondLienRate: result.rate,
    secondLienTermYears: loan.secondLienTermYears,
    secondLienPaymentType: loan.secondLienPaymentType,
    maxCltv: result.maxCltv,
    cltv: result.cltv,
    combinedLoanBalance: result.combinedLoanBalance,
    availableSecondLien: result.availableSecondLien,
    remainingEquity: result.remainingEquity,
    overMaxCltvAmount: result.overMaxCltvAmount,
    isWithinMaxCltv: result.isWithinMaxCltv,
    secondLienPayment: result.secondLienPayment,
    totalMortgagePayment: result.totalMortgagePayment,
    totalHousingPayment: result.totalHousingPayment,
    annualTax: property.annualTax,
    annualIns: property.annualIns,
    annualFloodIns: property.annualFloodIns,
    monthlyHoa: property.monthlyHoa,
    closingFees,
    secondLienClosingCosts: closingFees.closingCosts,
    debtsPaidOff: closingFees.debtsPaidOff,
    cashToBorrower: closingFees.cashToBorrower,
    cashToClose: closingFees.cashToClose,
    aprRate: closingFees.aprRate,
    aprFees: closingFees.aprFees,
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
// Reading a saved record
// ---------------------------------------------------------------------------

function numberOr(value: unknown, fallback: number) {
  const numeric = getFiniteNumber(value);
  return numeric == null ? fallback : numeric;
}

function readGroups(record: SecondLienScenarioRecordParts | null | undefined): Required<SecondLienScenarioRecordInputs> {
  const scenarioData = getRecord(record?.scenarioData) ?? {};
  const borrowerInputs = getRecord(record?.borrowerInputs) ?? {};
  const qualificationState = getRecord(record?.qualificationState) ?? {};
  const resultSnapshot = getRecord(record?.resultSnapshot) ?? {};
  const closingRecord = getRecord(scenarioData.closingFees) ?? {};
  const amount = getFiniteNumber(scenarioData.secondLienAmount) ?? 0;
  const investor = getSecondLienInvestorValue(closingRecord.investor ?? scenarioData.secondLienInvestor);
  const preset = getSecondLienInvestorPreset(investor, amount);
  const ratioDefaults = getDefaultRatioCaps('Conventional');
  const termYears = getFiniteNumber(scenarioData.secondLienTermYears);
  const customMiFactor = qualificationState.useCustomMiFactor === true
    ? getFiniteNumber(qualificationState.customMiFactor)
    : null;
  const usdaDocumented = getFiniteNumber(qualificationState.usdaDocumentedStudentLoanPayment);
  const debt = (key: string) => getFiniteNumber(qualificationState[key]) ?? getFiniteNumber(borrowerInputs[key]) ?? 0;
  const hpaCaps = (value: unknown) => {
    const caps = getRecord(value);
    const maxHousingRatio = getFiniteNumber(caps?.maxHousingRatio);
    const maxDti = getFiniteNumber(caps?.maxDti);
    return maxHousingRatio != null && maxDti != null ? { maxHousingRatio, maxDti } : null;
  };

  return {
    loan: {
      propertyValue: getFiniteNumber(scenarioData.propertyValue) ?? 0,
      firstMortgageBalance: getFiniteNumber(scenarioData.firstMortgageBalance) ?? 0,
      firstMortgagePayment: getFiniteNumber(scenarioData.firstMortgagePayment) ?? 0,
      secondLienAmount: amount,
      secondLienRate: getFiniteNumber(scenarioData.secondLienRate) ?? 9.5,
      secondLienTermYears: termYears && termYears > 0 ? termYears : 30,
      secondLienPaymentType: scenarioData.secondLienPaymentType === 'interest_only' ? 'interest_only' : 'amortizing',
      maxCltv: getFiniteNumber(scenarioData.maxCltv) ?? 90,
    },
    property: {
      annualTax: getFiniteNumber(scenarioData.annualTax) ?? 0,
      annualIns: getFiniteNumber(scenarioData.annualIns) ?? 0,
      annualFloodIns: getFiniteNumber(scenarioData.annualFloodIns) ?? 0,
      monthlyHoa:
        getFiniteNumber(qualificationState.monthlyHoa) ??
        getFiniteNumber(scenarioData.monthlyHoa) ??
        getFiniteNumber(borrowerInputs.monthlyHoa) ??
        0,
      county: typeof scenarioData.county === 'string' && scenarioData.county ? scenarioData.county : 'Broward',
      propertyState: String(resultSnapshot.propertyState ?? 'FL').toUpperCase(),
    },
    closing: {
      investor,
      originationFee: getFiniteNumber(closingRecord.originationFee) ?? preset.originationFee,
      processingFee: getFiniteNumber(closingRecord.processingFee) ?? preset.processingFee,
      creditReportFee: getFiniteNumber(closingRecord.creditReportFee) ?? preset.creditReportFee,
      floodCertFee: getFiniteNumber(closingRecord.floodCertFee) ?? preset.floodCertFee,
      appraisalFee: getFiniteNumber(closingRecord.appraisalFee) ?? preset.appraisalFee,
      taxServiceFee: getFiniteNumber(closingRecord.taxServiceFee) ?? preset.taxServiceFee,
      titleSearchFee: getFiniteNumber(closingRecord.titleSearchFee) ?? preset.titleSearchFee,
      titleClosingFee: getFiniteNumber(closingRecord.titleClosingFee) ?? preset.titleClosingFee,
      recordingFee: getFiniteNumber(closingRecord.recordingFee) ?? preset.recordingFee,
      discountPoints: getFiniteNumber(closingRecord.discountPoints) ?? 0,
      prepaidInterestDays: getFiniteNumber(closingRecord.prepaidInterestDays) ?? 15,
      debtsPaidOff: getFiniteNumber(closingRecord.debtsPaidOff) ?? 0,
      lendersTitleOverride: getFiniteNumber(closingRecord.lendersTitleOverride) ?? null,
      intangibleTaxOverride:
        getFiniteNumber(closingRecord.intangibleTaxOverride) ?? (preset.intangibleTaxOverride ?? null),
      deedTaxOverride: getFiniteNumber(closingRecord.deedTaxOverride) ?? null,
    },
    qualification: {
      monthlyIncome: numberOr(qualificationState.monthlyIncome, 0),
      baseMonthlyIncome: numberOr(qualificationState.baseMonthlyIncome, numberOr(qualificationState.monthlyIncome, 0)),
      mccIncomeEnabled: qualificationState.mccIncomeEnabled === true,
      mccIncomeAmount: numberOr(qualificationState.mccIncomeAmount, DEFAULT_MCC_MONTHLY_INCOME),
      carPayment: debt('carPayment'),
      creditCardPayment: debt('creditCardPayment'),
      studentLoanPayment: debt('studentLoanPayment'),
      ...(usdaDocumented != null ? { usdaDocumentedStudentLoanPayment: usdaDocumented } : {}),
      otherDebtPayment: debt('otherDebtPayment'),
      maxHousingRatio: numberOr(qualificationState.maxHousingRatio, ratioDefaults.maxHousingRatio),
      maxDti: numberOr(qualificationState.maxDti, ratioDefaults.maxDti),
      browardHpaRatioCapsOverridden: qualificationState.browardHpaRatioCapsOverridden === true,
      browardHpaRatioCapsOverride: hpaCaps(qualificationState.browardHpaRatioCapsOverride),
      browardHpaProgramRatioCaps: hpaCaps(qualificationState.browardHpaProgramRatioCaps),
      creditScore: getFiniteNumber(qualificationState.creditScore),
      ...(usdaDocumented != null ? { loanType: 'USDA' as const } : {}),
      ...(customMiFactor != null ? { customMiFactorPct: customMiFactor } : {}),
    },
  };
}

function isSecondLien(record: SecondLienScenarioRecordParts | null | undefined) {
  return getRecord(record?.scenarioData)?.scenarioKind === 'second_lien';
}

/**
 * All four input groups a saved 2nd lien record holds, read the way
 * buildSecondLienScenarioRecord reads a group the caller leaves out. Change a few fields of
 * a group and pass the group back whole. Returns null for a record that is not a 2nd lien.
 */
export function getSecondLienInputsFromRecord(
  record: SecondLienScenarioRecordParts | null | undefined
): Required<SecondLienScenarioRecordInputs> | null {
  return isSecondLien(record) ? readGroups(record) : null;
}

/**
 * computeSecondLienScenario inputs for a saved 2nd lien record. Returns null for a record
 * that is not a 2nd lien.
 */
export function getSecondLienComputeInputsFromRecord(
  record: SecondLienScenarioRecordParts | null | undefined
): SecondLienScenarioInputs | null {
  const groups = getSecondLienInputsFromRecord(record);
  return groups ? buildSecondLienComputeInputs(groups) : null;
}

/**
 * The groups the Scenario Builder starts a blank 2nd lien with when the lead gives it
 * nothing: a 450,000 property (the CRM's own fallback), no first mortgage and no 2nd lien
 * amount, 9.5% over 30 years, a 90% CLTV limit, the default fee sheet with no investor,
 * tax and insurance at 1.5% and 0.5% of the value, and no income or debts.
 */
export function getDefaultSecondLienInputs(input?: {
  state?: string | null;
  county?: string | null;
}): Required<SecondLienScenarioRecordInputs> {
  const propertyState = (input?.state || 'FL').trim().toUpperCase();
  const propertyValue = 450_000;
  const ratioCaps = getDefaultRatioCaps('Conventional');
  const preset = getSecondLienInvestorPreset('none', 0);
  return {
    loan: {
      propertyValue,
      firstMortgageBalance: 0,
      firstMortgagePayment: 0,
      secondLienAmount: 0,
      secondLienRate: 9.5,
      secondLienTermYears: 30,
      secondLienPaymentType: 'amortizing',
      maxCltv: 90,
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
      investor: 'none',
      originationFee: preset.originationFee,
      processingFee: preset.processingFee,
      creditReportFee: preset.creditReportFee,
      floodCertFee: preset.floodCertFee,
      appraisalFee: preset.appraisalFee,
      taxServiceFee: preset.taxServiceFee,
      titleSearchFee: preset.titleSearchFee,
      titleClosingFee: preset.titleClosingFee,
      recordingFee: preset.recordingFee,
      discountPoints: 0,
      prepaidInterestDays: 15,
      debtsPaidOff: 0,
      lendersTitleOverride: null,
      intangibleTaxOverride: preset.intangibleTaxOverride ?? null,
      deedTaxOverride: null,
    },
    qualification: {
      monthlyIncome: 0,
      baseMonthlyIncome: 0,
      mccIncomeEnabled: false,
      mccIncomeAmount: DEFAULT_MCC_MONTHLY_INCOME,
      carPayment: 0,
      creditCardPayment: 0,
      studentLoanPayment: 0,
      otherDebtPayment: 0,
      maxHousingRatio: ratioCaps.maxHousingRatio,
      maxDti: ratioCaps.maxDti,
      browardHpaRatioCapsOverridden: false,
      browardHpaRatioCapsOverride: null,
      browardHpaProgramRatioCaps: null,
      creditScore: null,
    },
  };
}

/**
 * Builds the four parts the `save` action of api/leads/scenarios.ts stores for a 2nd lien.
 *
 * - `inputs` holds the groups the caller edits. A group left out is read from `existing`; a
 *   group supplied is used as given.
 * - `result` must come from computeSecondLienScenario over the same groups
 *   (buildSecondLienComputeInputs, or getSecondLienComputeInputsFromRecord when re-saving).
 */
export function buildSecondLienScenarioRecord(input: {
  inputs: SecondLienScenarioRecordInputs;
  result: SecondLienScenarioResult;
  existing?: SecondLienScenarioRecordParts | null;
  lead?: SecondLienScenarioRecordLead | null;
  now?: Date;
}): SecondLienScenarioRecord {
  const { inputs, result, existing, lead } = input;
  const saved = readGroups(existing);
  const groups: Required<SecondLienScenarioRecordInputs> = {
    loan: inputs.loan ?? saved.loan,
    property: inputs.property ?? saved.property,
    closing: inputs.closing ?? saved.closing,
    qualification: inputs.qualification ?? saved.qualification,
  };
  return {
    scenarioData: buildSecondLienRecordScenarioData({ inputs: groups, result }),
    borrowerInputs: buildSecondLienRecordBorrowerInputs({ inputs: groups, result }),
    qualificationState: buildSecondLienRecordQualificationState(groups),
    resultSnapshot: buildSecondLienRecordResultSnapshot({ inputs: groups, result, lead, now: input.now }),
  };
}

// ---------------------------------------------------------------------------
// Features
// ---------------------------------------------------------------------------

export type SecondLienScenarioFeatures = {
  interestOnly: boolean;
  /** An investor's fee sheet is selected instead of the default fees. */
  investor: boolean;
  /** Any fee on the sheet differs from the selected investor's. */
  customFees: boolean;
  discountPoints: boolean;
  /** Debts paid off at closing reduce the cash to borrower. */
  debtsPaidOff: boolean;
  /** Lender's title, intangible tax or deed tax is typed instead of calculated. */
  closingCostOverrides: boolean;
  /** Prepaid interest days other than the default 15. */
  prepaidInterestDays: boolean;
  floodInsurance: boolean;
};

const FEE_KEYS = [
  'originationFee', 'processingFee', 'creditReportFee', 'floodCertFee', 'appraisalFee',
  'taxServiceFee', 'titleSearchFee', 'titleClosingFee', 'recordingFee',
] as const;

/**
 * What a saved 2nd lien uses, as plain flags. The caller decides what to do with them (the
 * mobile app opens a scenario view-only when it uses something it cannot edit).
 */
export function getSecondLienScenarioFeatures(
  record: SecondLienScenarioRecordParts | null | undefined
): SecondLienScenarioFeatures {
  const scenarioData = getRecord(record?.scenarioData) ?? {};
  const closingRecord = getRecord(scenarioData.closingFees) ?? {};
  const investor = getSecondLienInvestorValue(closingRecord.investor ?? scenarioData.secondLienInvestor);
  const amount = getFiniteNumber(scenarioData.secondLienAmount) ?? 0;
  const preset = getSecondLienInvestorPreset(investor, amount) as unknown as Record<string, number>;
  const presetIntangible = getSecondLienInvestorPreset(investor, amount).intangibleTaxOverride ?? null;
  const intangible = getFiniteNumber(closingRecord.intangibleTaxOverride);

  return {
    interestOnly: scenarioData.secondLienPaymentType === 'interest_only',
    investor: investor !== 'none',
    customFees: FEE_KEYS.some((key) => {
      const saved = getFiniteNumber(closingRecord[key]);
      return saved != null && saved !== preset[key];
    }),
    discountPoints: (getFiniteNumber(closingRecord.discountPoints) ?? 0) !== 0,
    debtsPaidOff: (getFiniteNumber(closingRecord.debtsPaidOff) ?? 0) > 0,
    closingCostOverrides:
      getFiniteNumber(closingRecord.lendersTitleOverride) != null ||
      getFiniteNumber(closingRecord.deedTaxOverride) != null ||
      (intangible != null && intangible !== presetIntangible),
    prepaidInterestDays: (getFiniteNumber(closingRecord.prepaidInterestDays) ?? 15) !== 15,
    floodInsurance: (getFiniteNumber(scenarioData.annualFloodIns) ?? 0) > 0,
  };
}
