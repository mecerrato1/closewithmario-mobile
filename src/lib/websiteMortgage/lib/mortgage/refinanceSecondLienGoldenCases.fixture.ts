// Synthetic inputs for the refinance and 2nd lien saved-record golden test. The expected
// records in __fixtures__/refinance-second-lien-record-golden.json were recorded by running
// the CRM Scenario Builder's own record callbacks, as they stood before they moved into
// refinanceRecord.ts, secondLienRecord.ts and secondLienScenario.ts, over these cases. Any
// difference in any field fails the test.
//
// Everything here is invented: no real borrower, address, folio or figure. The mobile
// app copies this file and the JSON, and its repository is public.

import type { LoanType } from '../../utils/calculateMI';
import { DEFAULT_FEES } from './closingCostCalculator';
import {
  getDefaultRefinanceInputs,
  type RefinanceClosingInput,
  type RefinanceLoanInput,
  type RefinanceProgramInput,
  type RefinancePropertyInput,
  type RefinanceScenarioRecordInputs,
  type RefinanceScenarioRecordLead,
} from './refinanceRecord';
import {
  getDefaultSecondLienInputs,
  type SecondLienQualificationInput,
  type SecondLienRecordPropertyInput,
  type SecondLienScenarioRecordInputs,
  type SecondLienScenarioRecordLead,
} from './secondLienRecord';
import {
  getSecondLienInvestorPreset,
  type SecondLienClosingInput,
  type SecondLienInvestor,
  type SecondLienLoanInput,
} from './secondLienScenario';

/** The clock both recorders freeze, so dates the CRM takes from "now" are the same each run. */
export const REFINANCE_SECOND_LIEN_GOLDEN_CLOCK = '2026-11-16T15:00:00.000Z';

// ---------------------------------------------------------------------------
// Refinance
// ---------------------------------------------------------------------------

export type RefinanceRecordGoldenCase = {
  id: string;
  inputs: Required<RefinanceScenarioRecordInputs>;
  lead: RefinanceScenarioRecordLead;
};

type RefinanceChanges = {
  loan?: Partial<RefinanceLoanInput>;
  program?: Partial<RefinanceProgramInput>;
  property?: Partial<RefinancePropertyInput>;
  closing?: Partial<RefinanceClosingInput>;
  lead?: RefinanceScenarioRecordLead;
};

const USDA_OPTIONS = {
  upfrontFeePayment: 'financed' as const,
  chargeTechnologyFee: true,
  propertyEligibility: 'unchecked' as const,
  underwritingMode: 'manual' as const,
  refinanceType: 'nonStreamlined' as const,
  existingLoanType: 'unknown' as const,
};

function refinanceCase(id: string, loanType: LoanType, changes: RefinanceChanges = {}): RefinanceRecordGoldenCase {
  return {
    id,
    inputs: {
      loan: {
        refinanceType: 'rateAndTerm',
        loanType,
        propertyValue: 500_000,
        currentLoanBalance: 320_000,
        currentMonthlyPayment: 2_300,
        desiredCashout: 0,
        customLoanAmount: 0,
        customLoanInputMode: 'amount',
        customLtv: 0,
        interestRate: 6.25,
        termYears: 30,
        creditScore: 720,
        discountPoints: 0,
        ...changes.loan,
      },
      program: {
        interestOnly: false,
        ...(loanType === 'DSCR' ? { prepaymentPenaltyType: '' } : {}),
        ...(loanType === 'VA' ? { vaLoanUsage: 'firstUse' as const } : {}),
        ...(loanType === 'USDA' ? { usda: { ...USDA_OPTIONS, appraisedValue: 500_000 } } : {}),
        ...changes.program,
      },
      property: {
        annualTax: 6_000,
        annualIns: 3_000,
        annualFloodIns: 0,
        monthlyHoa: 0,
        county: 'Broward',
        propertyState: 'FL',
        ...changes.property,
      },
      closing: {
        waiveEscrows: false,
        allowWaiveEscrowsWithMi: false,
        taxDueMonth: 11,
        taxDueYear: 2026,
        insuranceDueMonth: 6,
        insuranceDueYear: 2027,
        floodInsuranceDueMonth: 6,
        floodInsuranceDueYear: 2027,
        firstPaymentMonth: 1,
        firstPaymentYear: 2027,
        prepaidTaxMonthsOverride: null,
        prepaidInsuranceMonthsOverride: null,
        prepaidFloodInsuranceMonthsOverride: null,
        lendersTitleOverride: null,
        intangibleTaxOverride: null,
        deedTaxOverride: null,
        customFees: { ...DEFAULT_FEES },
        ...changes.closing,
      },
    },
    lead: changes.lead ?? {},
  };
}

export function refinanceRecordCases(): RefinanceRecordGoldenCase[] {
  return [
    refinanceCase('Conventional-rate-term', 'Conventional'),
    refinanceCase('Conventional-rate-term-lead-address', 'Conventional', {
      lead: { subjectAddress: '100 Example Street', subjectCity: 'Sampleville', subjectZipcode: '33000' },
    }),
    refinanceCase('Conventional-cashout', 'Conventional', {
      loan: { refinanceType: 'cashout', desiredCashout: 40_000 },
    }),
    refinanceCase('Conventional-specific-amount', 'Conventional', {
      loan: { refinanceType: 'specificAmount', customLoanAmount: 350_000 },
    }),
    refinanceCase('Conventional-custom-amount', 'Conventional', {
      loan: { refinanceType: 'customLoanAmount', customLoanAmount: 375_000, customLoanInputMode: 'amount', customLtv: 75 },
    }),
    refinanceCase('Conventional-custom-ltv', 'Conventional', {
      loan: { refinanceType: 'customLoanAmount', customLoanAmount: 0, customLoanInputMode: 'ltv', customLtv: 72.5 },
    }),
    refinanceCase('Conventional-discount-points-fees', 'Conventional', {
      loan: { discountPoints: 1.25 },
      closing: {
        customFees: { ...DEFAULT_FEES, underwritingFee: 1_195, processingFee: 650, appraisalFee: 725, recordingFee: 210 },
        lendersTitleOverride: 1_800,
        intangibleTaxOverride: 600,
        deedTaxOverride: 0,
        prepaidTaxMonthsOverride: 5,
        prepaidInsuranceMonthsOverride: 4,
        prepaidFloodInsuranceMonthsOverride: 3,
      },
    }),
    refinanceCase('Conventional-waive-escrows', 'Conventional', {
      loan: { currentLoanBalance: 250_000 },
      closing: { waiveEscrows: true },
    }),
    refinanceCase('Conventional-percentage-tax-ins', 'Conventional', {
      property: {
        annualTax: 7_500,
        annualIns: 2_500,
        annualTaxInputMode: 'percentage',
        annualTaxRatePct: 1.5,
        annualInsInputMode: 'percentage',
        annualInsRatePct: 0.5,
      },
    }),
    refinanceCase('Conventional-flood-hoa', 'Conventional', {
      property: { annualFloodIns: 1_800, monthlyHoa: 325 },
    }),
    refinanceCase('Conventional-interest-only', 'Conventional', {
      program: { interestOnly: true },
    }),
    refinanceCase('Conventional-other-state', 'Conventional', {
      property: { county: 'Fulton', propertyState: 'GA' },
    }),
    refinanceCase('FHA-rate-term', 'FHA', { loan: { interestRate: 6.0, creditScore: 660 } }),
    refinanceCase('FHA-cashout', 'FHA', { loan: { refinanceType: 'cashout', desiredCashout: 25_000, creditScore: 660 } }),
    // Interest-only does not apply to FHA: the record saves it off.
    refinanceCase('FHA-interest-only-ignored', 'FHA', { program: { interestOnly: true } }),
    refinanceCase('VA-first-use', 'VA', { loan: { interestRate: 5.875 } }),
    refinanceCase('VA-subsequent-use', 'VA', { program: { vaLoanUsage: 'subsequentUse' } }),
    refinanceCase('VA-exempt-cashout', 'VA', {
      loan: { refinanceType: 'cashout', desiredCashout: 30_000 },
      program: { vaLoanUsage: 'exempt' },
    }),
    refinanceCase('USDA-rate-term', 'USDA', { loan: { propertyValue: 300_000, currentLoanBalance: 210_000, interestRate: 6.5 } }),
    refinanceCase('Jumbo-rate-term', 'Jumbo', {
      loan: { propertyValue: 1_400_000, currentLoanBalance: 900_000, currentMonthlyPayment: 6_300 },
      property: { annualTax: 21_000, annualIns: 9_000 },
    }),
    refinanceCase('DSCR-prepayment-penalty', 'DSCR', {
      loan: { interestRate: 7.75, creditScore: 700 },
      program: { prepaymentPenaltyType: '3 Year' },
    }),
    refinanceCase('DSCR-interest-only', 'DSCR', {
      loan: { interestRate: 7.5 },
      program: { interestOnly: true, prepaymentPenaltyType: '5 Year' },
    }),
    {
      id: 'blank-defaults',
      inputs: getDefaultRefinanceInputs({
        loanType: 'Conventional',
        state: 'FL',
        county: 'Broward',
        now: new Date(REFINANCE_SECOND_LIEN_GOLDEN_CLOCK),
      }),
      lead: {},
    },
  ];
}

// ---------------------------------------------------------------------------
// 2nd lien
// ---------------------------------------------------------------------------

export type SecondLienRecordGoldenCase = {
  id: string;
  inputs: Required<SecondLienScenarioRecordInputs>;
  lead: SecondLienScenarioRecordLead;
};

type SecondLienChanges = {
  loan?: Partial<SecondLienLoanInput>;
  property?: Partial<SecondLienRecordPropertyInput>;
  closing?: Partial<SecondLienClosingInput>;
  qualification?: Partial<SecondLienQualificationInput>;
  lead?: SecondLienScenarioRecordLead;
};

function closingFor(investor: SecondLienInvestor, amount: number): SecondLienClosingInput {
  const preset = getSecondLienInvestorPreset(investor, amount);
  return {
    investor,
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
  };
}

function secondLienCase(
  id: string,
  changes: SecondLienChanges = {},
  investor: SecondLienInvestor = 'none'
): SecondLienRecordGoldenCase {
  const loan: SecondLienLoanInput = {
    propertyValue: 500_000,
    firstMortgageBalance: 300_000,
    firstMortgagePayment: 2_000,
    secondLienAmount: 75_000,
    secondLienRate: 9.5,
    secondLienTermYears: 30,
    secondLienPaymentType: 'amortizing',
    maxCltv: 90,
    ...changes.loan,
  };
  return {
    id,
    inputs: {
      loan,
      property: {
        annualTax: 6_000,
        annualIns: 3_000,
        annualFloodIns: 0,
        monthlyHoa: 0,
        county: 'Broward',
        propertyState: 'FL',
        ...changes.property,
      },
      closing: { ...closingFor(investor, loan.secondLienAmount), ...changes.closing },
      qualification: {
        monthlyIncome: 0,
        baseMonthlyIncome: 0,
        mccIncomeEnabled: false,
        mccIncomeAmount: 166.67,
        carPayment: 0,
        creditCardPayment: 0,
        studentLoanPayment: 0,
        otherDebtPayment: 0,
        maxHousingRatio: 46.99,
        maxDti: 49.99,
        browardHpaRatioCapsOverridden: false,
        browardHpaRatioCapsOverride: null,
        browardHpaProgramRatioCaps: null,
        creditScore: null,
        ...changes.qualification,
      },
    },
    lead: changes.lead ?? {},
  };
}

const WITH_INCOME: Partial<SecondLienQualificationInput> = {
  monthlyIncome: 11_000,
  baseMonthlyIncome: 11_000,
  carPayment: 400,
  creditCardPayment: 150,
  studentLoanPayment: 220,
  otherDebtPayment: 60,
  creditScore: 712,
};

export function secondLienRecordCases(): SecondLienRecordGoldenCase[] {
  return [
    secondLienCase('basic-no-income'),
    secondLienCase('basic-lead-address', {
      lead: { subjectAddress: '200 Example Avenue', subjectCity: 'Sampleton', subjectZipcode: '33100' },
    }),
    secondLienCase('income-and-debts', { qualification: WITH_INCOME }),
    secondLienCase('income-over-ratios', {
      loan: { firstMortgagePayment: 4_200, secondLienAmount: 150_000 },
      qualification: { ...WITH_INCOME, monthlyIncome: 7_500, baseMonthlyIncome: 7_500 },
    }),
    secondLienCase('mcc-income', {
      qualification: { ...WITH_INCOME, mccIncomeEnabled: true, mccIncomeAmount: 175, monthlyIncome: 11_175 },
    }),
    secondLienCase('interest-only', { loan: { secondLienPaymentType: 'interest_only' }, qualification: WITH_INCOME }),
    secondLienCase('fifteen-year-term', { loan: { secondLienTermYears: 15, secondLienRate: 8.75 } }),
    secondLienCase('zero-rate', { loan: { secondLienRate: 0 } }),
    secondLienCase('over-max-cltv', { loan: { secondLienAmount: 190_000, maxCltv: 85 } }),
    secondLienCase('no-cltv-limit', { loan: { secondLienAmount: 190_000, maxCltv: 0 } }),
    secondLienCase('large-amount-lenders-title', { loan: { secondLienAmount: 300_000, firstMortgageBalance: 100_000 } }),
    secondLienCase('other-county', { property: { county: 'Miami-Dade' }, loan: { secondLienAmount: 120_000 } }),
    secondLienCase('flood-and-hoa', { property: { annualFloodIns: 2_400, monthlyHoa: 410 }, qualification: WITH_INCOME }),
    secondLienCase('discount-points-and-debts-paid', {
      closing: { discountPoints: 1, debtsPaidOff: 18_000, prepaidInterestDays: 30 },
    }),
    secondLienCase('fee-and-tax-overrides', {
      closing: {
        originationFee: 1_250,
        appraisalFee: 600,
        lendersTitleOverride: 900,
        intangibleTaxOverride: 150,
        deedTaxOverride: 75,
      },
    }),
    secondLienCase('cash-to-close', {
      loan: { secondLienAmount: 20_000 },
      closing: { originationFee: 2_500 },
    }),
    secondLienCase('investor-deephaven', { loan: { secondLienAmount: 100_000 } }, 'deephaven'),
    secondLienCase('investor-loandepot', { loan: { secondLienAmount: 100_000 } }, 'loanDepot'),
    secondLienCase('investor-quorum-small', { loan: { secondLienAmount: 100_000 } }, 'quorum'),
    secondLienCase('investor-quorum-large', { loan: { secondLienAmount: 420_000, firstMortgageBalance: 0 } }, 'quorum'),
    secondLienCase('investor-symmetry', { loan: { secondLienAmount: 100_000 } }, 'symmetry'),
    secondLienCase('investor-springeq', { loan: { secondLienAmount: 100_000 } }, 'springeq'),
    // The CRM keeps its loan-type and MI-factor fields while a 2nd lien is open.
    secondLienCase('usda-left-over', {
      qualification: {
        ...WITH_INCOME,
        loanType: 'USDA',
        usdaDocumentedStudentLoanPayment: 180,
        studentLoanPayment: 90,
      },
    }),
    secondLienCase('custom-mi-factor-left-over', {
      qualification: { ...WITH_INCOME, loanType: 'Conventional', customMiFactorPct: 0.45 },
    }),
    secondLienCase('hpa-ratio-caps', {
      qualification: {
        ...WITH_INCOME,
        browardHpaRatioCapsOverridden: true,
        browardHpaRatioCapsOverride: { maxHousingRatio: 40, maxDti: 45 },
        browardHpaProgramRatioCaps: { maxHousingRatio: 38, maxDti: 43 },
      },
    }),
    {
      id: 'blank-defaults',
      inputs: getDefaultSecondLienInputs({ state: 'FL', county: 'Broward' }),
      lead: {},
    },
  ];
}
