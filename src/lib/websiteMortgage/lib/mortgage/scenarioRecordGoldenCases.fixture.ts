// Synthetic inputs for the saved-scenario-record golden test. The expected records in
// __fixtures__/scenario-record-golden.json were recorded by running the four record
// callbacks of the CRM Scenario Builder, as they stood before they moved into
// scenarioRecord.ts, over these cases. Any difference in any field fails the test.
//
// Everything here is invented: no real borrower, address, folio or figure. The mobile
// app copies this file and the JSON, and its repository is public.

import type { LoanType } from '../../utils/calculateMI';
import {
  getDefaultPurchaseScenarioInputs,
  type PurchaseCreditsInput,
  type PurchaseLoanTermsInput,
  type PurchaseMortgageInsuranceInput,
  type PurchaseOptionsInput,
  type PurchasePropertyInput,
  type PurchaseQualificationInput,
  type PurchaseScenarioRecordLead,
  type PurchaseScenarioRecordOverrides,
} from './scenarioRecord';

export const RECORD_GOLDEN_CLOCK = '2026-11-16T15:00:00.000Z';

export type ScenarioRecordGoldenGroups = {
  loan: PurchaseLoanTermsInput;
  property: PurchasePropertyInput;
  qualification: PurchaseQualificationInput;
  credits: PurchaseCreditsInput;
  options: PurchaseOptionsInput;
  mortgageInsurance: PurchaseMortgageInsuranceInput;
};

export type ScenarioRecordGoldenCase = {
  id: string;
  /** Every group, as the CRM supplies them. */
  inputs: ScenarioRecordGoldenGroups;
  /** The calculatorState already on the scenario (Cash to Close choices). */
  calculatorState: Record<string, unknown> | null;
  overrides?: PurchaseScenarioRecordOverrides;
  lead: PurchaseScenarioRecordLead;
};

type CaseChanges = {
  loan?: Partial<PurchaseLoanTermsInput>;
  property?: Partial<PurchasePropertyInput>;
  qualification?: Partial<PurchaseQualificationInput>;
  credits?: Partial<PurchaseCreditsInput>;
  options?: Partial<PurchaseOptionsInput>;
  mortgageInsurance?: Partial<PurchaseMortgageInsuranceInput>;
  calculatorState?: Record<string, unknown> | null;
  overrides?: PurchaseScenarioRecordOverrides;
  lead?: PurchaseScenarioRecordLead;
};

const DOWN: Record<LoanType, number> = { Conventional: 10, FHA: 3.5, VA: 0, USDA: 0, Jumbo: 20, DSCR: 25 };

function recordCase(id: string, loanType: LoanType, changes: CaseChanges = {}): ScenarioRecordGoldenCase {
  return {
    id,
    inputs: {
      loan: {
        loanType, salesPrice: 400_000, downPaymentPct: DOWN[loanType], interestRate: 6.5, termYears: 30, creditScore: 740,
        ...(loanType === 'FHA' ? { fhaFinanceUfmip: true } : {}),
        ...(loanType === 'VA' ? { vaLoanUsage: 'firstUse' as const } : {}),
        ...(loanType === 'USDA' ? { usda: { upfrontFeePayment: 'financed' as const, chargeTechnologyFee: true, propertyEligibility: 'unchecked' as const, underwritingMode: 'manual' as const, refinanceType: 'nonStreamlined' as const, existingLoanType: 'unknown' as const } } : {}),
        ...changes.loan,
      },
      property: {
        annualTax: 6_000, annualIns: 3_600, annualFloodIns: 0, monthlyHoa: 0, county: 'Miami-Dade', propertyState: 'FL',
        propertyCity: '', propertyFolioId: '', propertyTaxLookupMode: 'city', propertyTaxEntryMode: 'city',
        propertyTaxAddressLookupInput: '', propertyTaxFolioMode: 'estimate', homesteadExemption: false,
        propertyTaxEstimateMode: 'auto', propertyTaxEstimate: null,
        ...changes.property,
      },
      qualification: {
        monthlyIncome: 9_000, baseMonthlyIncome: 9_000, mccIncomeEnabled: false, mccIncomeAmount: 0,
        carPayment: 450, creditCardPayment: 120, studentLoanPayment: 0, otherDebtPayment: 0,
        maxHousingRatio: 46.99, maxDti: 49.99,
        browardHpaRatioCapsOverridden: false, browardHpaRatioCapsOverride: null, browardHpaProgramRatioCaps: null,
        // The CRM always saves the documented student loan payment on a USDA scenario.
        ...(loanType === 'USDA' ? { usdaDocumentedStudentLoanPayment: 0 } : {}),
        ...changes.qualification,
      },
      credits: { sellerCredit: 0, sellerCreditType: 'percentage', earnestMoneyDeposit: '', grant: '', ...changes.credits },
      options: {
        interestOnly: false, waiveEscrows: false, allowWaiveEscrowsWithMi: false, isNewConstruction: false,
        taxDueMonth: 11, taxDueYear: 2026, firstPaymentMonth: 1, firstPaymentYear: 2027,
        buydownPlan: '', prepaymentPenaltyType: '',
        ...changes.options,
      },
      mortgageInsurance: { customMiFactorPct: null, ...changes.mortgageInsurance },
    },
    calculatorState: changes.calculatorState === undefined ? { discountPoints: 0 } : changes.calculatorState,
    ...(changes.overrides ? { overrides: changes.overrides } : {}),
    lead: changes.lead ?? { subjectAddress: null, subjectCity: null, subjectZipcode: null, calculatorState: null },
  };
}

export function scenarioRecordCases(): ScenarioRecordGoldenCase[] {
  const cases: ScenarioRecordGoldenCase[] = [];
  for (const loanType of ['Conventional', 'FHA', 'VA', 'USDA', 'Jumbo', 'DSCR'] as const) {
    cases.push(recordCase(`${loanType}-plain`, loanType));
    cases.push(recordCase(`${loanType}-low-score-no-income`, loanType, {
      loan: { creditScore: 640, interestRate: 7.25 },
      qualification: { monthlyIncome: 0, baseMonthlyIncome: 0 },
    }));
  }

  // Loan terms
  cases.push(recordCase('Conventional-blank-credit-score', 'Conventional', { loan: { creditScore: null } }));
  cases.push(recordCase('Conventional-15-year', 'Conventional', { loan: { termYears: 15, downPaymentPct: 20 } }));
  cases.push(recordCase('FHA-ufmip-cash', 'FHA', { loan: { fhaFinanceUfmip: false } }));
  for (const vaLoanUsage of ['subsequentUse', 'exempt'] as const) {
    cases.push(recordCase(`VA-${vaLoanUsage}`, 'VA', { loan: { vaLoanUsage, downPaymentPct: 5 } }));
  }
  cases.push(recordCase('USDA-partial-fee-student-loan', 'USDA', {
    loan: { usda: { upfrontFeePayment: 'partial', upfrontFeeCashAmount: 1_500, chargeTechnologyFee: false, propertyEligibility: 'eligible', underwritingMode: 'gusAccept', refinanceType: 'nonStreamlined', existingLoanType: 'unknown', householdSize: 4, householdAnnualIncome: 85_000, annualIncomeLimit: 119_850, incomeLimitConfirmed: true, studentLoanBalance: 30_000 } },
    qualification: { studentLoanPayment: 150, usdaDocumentedStudentLoanPayment: 95 },
  }));
  cases.push(recordCase('Zero-price', 'Conventional', { loan: { salesPrice: 0 } }));
  cases.push(recordCase('Zero-rate-market-apr', 'Conventional', { loan: { interestRate: 0 }, overrides: { apr: 6.91 } }));

  // Property and tax lookup
  cases.push(recordCase('Conventional-flood-hoa', 'Conventional', { property: { annualFloodIns: 1_800, monthlyHoa: 450 } }));
  cases.push(recordCase('Conventional-city-estimate', 'Conventional', {
    property: {
      county: 'Broward', propertyCity: 'Sample City', homesteadExemption: true,
      propertyTaxEstimate: { city: 'Sample City', taxYear: 2026, totalMillage: 18.5, annualTax: 6_000, source: 'sample', estimateType: 'estimate', mode: 'auto' },
    },
    lead: { subjectAddress: '100 Example Street', subjectCity: 'Lead Town', subjectZipcode: '00000', calculatorState: { discountPoints: 9 } },
  }));
  cases.push(recordCase('Conventional-folio-current-manual', 'Conventional', {
    property: {
      propertyFolioId: '00-0000-000-0000', propertyTaxLookupMode: 'folio', propertyTaxEntryMode: 'address',
      propertyTaxAddressLookupInput: '100 Example Street', propertyTaxFolioMode: 'current', propertyTaxEstimateMode: 'manual',
      propertyTaxEstimate: { city: 'Sample City', taxYear: 2026, totalMillage: 19.25, annualTax: 6_000, nonAdValoremTax: 320, estimateType: 'current_tax', mode: 'manual', folioId: '00-0000-000-0000' },
    },
    lead: { subjectAddress: '100 Example Street', subjectCity: 'Lead Town', subjectZipcode: '00000', calculatorState: null },
  }));
  cases.push(recordCase('Conventional-out-of-state', 'Conventional', { property: { propertyState: 'GA', county: '' } }));
  cases.push(recordCase('Conventional-no-state-lead-city', 'Conventional', {
    property: { propertyState: '', county: '' },
    lead: { subjectAddress: null, subjectCity: 'Lead Town', subjectZipcode: null, calculatorState: null },
  }));
  cases.push(recordCase('Conventional-tax-ins-percentages', 'Conventional', {
    property: {
      annualTax: 7_200, annualIns: 2_800,
      annualTaxInputMode: 'percentage', annualTaxRatePct: 1.8, annualInsInputMode: 'percentage', annualInsRatePct: 0.7,
    },
    calculatorState: { discountPoints: 0 },
  }));
  cases.push(recordCase('Conventional-back-to-dollars-drops-percentages', 'Conventional', {
    calculatorState: { discountPoints: 0, annualTaxInputMode: 'percentage', annualTaxRatePct: 1.8, reserves: { months: 2, extraAmount: null } },
  }));

  // Qualification
  cases.push(recordCase('FHA-mcc-income-debts', 'FHA', {
    qualification: { monthlyIncome: 7_366.67, baseMonthlyIncome: 7_200, mccIncomeEnabled: true, mccIncomeAmount: 166.67, carPayment: 512.5, creditCardPayment: 85, studentLoanPayment: 210, otherDebtPayment: 40 },
  }));
  cases.push(recordCase('FHA-broward-hpa-caps', 'FHA', {
    property: { county: 'Broward', propertyCity: 'Sample City' },
    qualification: { maxHousingRatio: 45, maxDti: 50, browardHpaProgramRatioCaps: { maxHousingRatio: 45, maxDti: 50 } },
    calculatorState: { useDpa: true, dpaProgram: 'Broward County HPA', dpaAmount: 80_000, selectedBrowardCity: 'Pembroke Pines' },
  }));
  cases.push(recordCase('FHA-broward-hpa-caps-overridden', 'FHA', {
    property: { county: 'Broward', propertyCity: 'Sample City' },
    qualification: { maxHousingRatio: 47, maxDti: 55, browardHpaRatioCapsOverridden: true, browardHpaRatioCapsOverride: { maxHousingRatio: 47, maxDti: 55 }, browardHpaProgramRatioCaps: { maxHousingRatio: 45, maxDti: 50 } },
    calculatorState: { useDpa: true, dpaProgram: 'Broward County HPA', dpaAmount: 80_000, selectedBrowardCity: 'Pembroke Pines' },
  }));
  cases.push(recordCase('Conventional-over-ratio', 'Conventional', { qualification: { monthlyIncome: 4_000, baseMonthlyIncome: 4_000, carPayment: 900 } }));

  // Credits
  cases.push(recordCase('Conventional-credits-typed-text', 'Conventional', {
    credits: { sellerCredit: 2, sellerCreditType: 'percentage', earnestMoneyDeposit: '10,000', grant: '$5,000.50' },
  }));
  cases.push(recordCase('FHA-credits-dollar-numbers', 'FHA', {
    credits: { sellerCredit: 8_000, sellerCreditType: 'dollar', earnestMoneyDeposit: 5_000, grant: 2_500 },
  }));

  // Options
  cases.push(recordCase('Conventional-interest-only', 'Conventional', { loan: { downPaymentPct: 20 }, options: { interestOnly: true } }));
  cases.push(recordCase('FHA-interest-only-not-allowed', 'FHA', { options: { interestOnly: true } }));
  cases.push(recordCase('DSCR-interest-only-prepay', 'DSCR', { options: { interestOnly: true, prepaymentPenaltyType: '3 Year' } }));
  cases.push(recordCase('Conventional-prepay-ignored', 'Conventional', { options: { prepaymentPenaltyType: '3 Year' } }));
  cases.push(recordCase('Conventional-waive-escrows', 'Conventional', { loan: { downPaymentPct: 20 }, options: { waiveEscrows: true } }));
  cases.push(recordCase('Conventional-waive-escrows-blocked-by-mi', 'Conventional', { loan: { downPaymentPct: 5 }, options: { waiveEscrows: true } }));
  cases.push(recordCase('Conventional-waive-escrows-with-mi', 'Conventional', { loan: { downPaymentPct: 5 }, options: { waiveEscrows: true, allowWaiveEscrowsWithMi: true } }));
  cases.push(recordCase('USDA-waive-escrows-not-allowed', 'USDA', { options: { waiveEscrows: true, allowWaiveEscrowsWithMi: true } }));
  cases.push(recordCase('Conventional-new-construction', 'Conventional', { options: { isNewConstruction: true, taxDueMonth: 11, taxDueYear: 2027, firstPaymentMonth: 3, firstPaymentYear: 2027 } }));
  cases.push(recordCase('Conventional-reserves', 'Conventional', { options: { reserves: { months: 6, extraAmount: 2_500 } } }));
  for (const plan of ['2/1', '3/2/1']) {
    cases.push(recordCase(`Conventional-buydown-${plan}`, 'Conventional', {
      options: { buydownPlan: plan }, credits: { sellerCredit: 12_000, sellerCreditType: 'dollar', earnestMoneyDeposit: '', grant: '' },
      calculatorState: { discountPoints: 0, buydownPlan: plan },
    }));
  }
  cases.push(recordCase('Jumbo-buydown-not-allowed', 'Jumbo', { options: { buydownPlan: '2/1' } }));
  cases.push(recordCase('Conventional-buydown-dropped-by-interest-only', 'Conventional', {
    loan: { downPaymentPct: 20 }, options: { buydownPlan: '2/1', interestOnly: true },
  }));

  // Mortgage insurance override
  cases.push(recordCase('Conventional-custom-mi', 'Conventional', { loan: { downPaymentPct: 5 }, mortgageInsurance: { customMiFactorPct: 0.35 } }));
  cases.push(recordCase('Conventional-custom-mi-not-a-number', 'Conventional', { loan: { downPaymentPct: 5 }, mortgageInsurance: { customMiFactorPct: Number.NaN } }));
  cases.push(recordCase('FHA-custom-mi-ignored', 'FHA', { mortgageInsurance: { customMiFactorPct: 0.35 } }));

  // Cash to Close choices already on the scenario: the builder must keep them
  cases.push(recordCase('Conventional-points-mi-buyout-custom-fees', 'Conventional', {
    loan: { downPaymentPct: 5 },
    calculatorState: {
      discountPoints: 1.5, miBuyoutEnabled: true, miBuyoutCostType: 'points', miBuyoutCost: 1.25, buyerPaysSellerTransfer: true,
      customFees: { underwritingFee: 1_195, processingFee: 899, appraisalFee: 650, taxServiceFee: 85, floodCertFee: 15, surveyFee: 450, titleClosingFee: 695, ownersTitleFee: 0, titleSearchFee: 150, endorsements: 250, recordingFee: 225, creditReportFee: 95, realtorFee: 0, bufferFee: 0 },
    },
  }));
  cases.push(recordCase('FHA-dpa-in-calculator-state', 'FHA', {
    calculatorState: { discountPoints: 0, useDpa: true, dpaProgram: 'FL Assist 10k TBA', dpaAmount: 10_000 },
  }));
  cases.push(recordCase('FHA-stacked-dpa', 'FHA', {
    calculatorState: { useDpa: true, dpaProgram: 'Hometown Heroes TBA', dpaAmount: 25_000, useSecondDpa: true, secondDpaProgram: 'PHCD', secondDpaAmount: 40_000 },
  }));
  cases.push(recordCase('Conventional-custom-dpa-payment', 'Conventional', {
    loan: { downPaymentPct: 5 },
    calculatorState: { useDpa: true, dpaProgram: 'Custom DPA Amount', dpaAmount: 15_000, customDpaMonthlyPayment: 75, customMinContributionPct: 1 },
  }));

  // What the CRM passes from its Cash to Close section and the lead
  cases.push(recordCase('Conventional-cash-to-close-not-reported', 'Conventional', { overrides: { closingCostResult: null } }));
  cases.push(recordCase('FHA-dpa-cash-to-close-not-reported', 'FHA', {
    calculatorState: { useDpa: true, dpaProgram: 'FL Assist 10k TBA', dpaAmount: 10_000 },
    overrides: { closingCostResult: null },
  }));
  cases.push(recordCase('VA-crm-fee-rate-and-dpa-values', 'VA', {
    overrides: { financedFeeRate: 0.033, dpaAmount: 0, dpaMonthlyPayment: 0, apr: 6.732 },
  }));
  cases.push(recordCase('Conventional-lead-calculator-state-fallback', 'Conventional', {
    calculatorState: null,
    lead: { subjectAddress: '200 Sample Avenue', subjectCity: 'Lead Town', subjectZipcode: '00001', calculatorState: { discountPoints: 0.5, vaLoanUsage: 'exempt', leadOnlyNote: 'kept' } },
  }));
  cases.push(recordCase('Conventional-no-calculator-state-anywhere', 'Conventional', { calculatorState: null }));

  // A scenario saved straight from the blank-scenario defaults, with nothing typed.
  for (const loanType of ['Conventional', 'USDA'] as const) {
    cases.push({
      id: `${loanType}-blank-defaults`,
      inputs: getDefaultPurchaseScenarioInputs({
        loanType, state: 'FL', county: 'Broward', now: new Date(RECORD_GOLDEN_CLOCK),
      }),
      calculatorState: null,
      lead: { subjectAddress: null, subjectCity: null, subjectZipcode: null, calculatorState: null },
    });
  }
  return cases;
}

/**
 * computeScenario inputs for a case, built the way the CRM's live calculation builds
 * them: the entered values over the calculatorState already on the scenario.
 */
export function computeInputsForRecordCase(item: ScenarioRecordGoldenCase): Record<string, unknown> {
  const { loan, property, credits, options, mortgageInsurance } = item.inputs;
  const base = item.calculatorState ?? {};
  const customMi = mortgageInsurance.customMiFactorPct;
  return {
    loanType: loan.loanType,
    salesPrice: loan.salesPrice,
    downPaymentPct: loan.downPaymentPct,
    noteRatePct: loan.interestRate,
    termYears: loan.loanType === 'USDA' ? 30 : loan.termYears,
    vaLoanUsage: loan.vaLoanUsage ?? 'firstUse',
    creditScore: loan.creditScore ?? 740,
    annualTax: property.annualTax,
    annualIns: property.annualIns,
    annualFloodIns: property.annualFloodIns,
    monthlyHoa: property.monthlyHoa,
    county: property.county,
    state: property.propertyState,
    customMiFactorPct: loan.loanType === 'Conventional' && customMi != null && Number.isFinite(customMi) && customMi >= 0 ? customMi : null,
    calculatorState: {
      ...base,
      ...(loan.loanType === 'USDA' ? { usda: loan.usda } : {}),
      fhaFinanceUfmip: loan.fhaFinanceUfmip ?? true,
      vaLoanUsage: loan.vaLoanUsage ?? 'firstUse',
      interestOnly: options.interestOnly,
      waiveEscrows: options.waiveEscrows,
      allowWaiveEscrowsWithMi: options.allowWaiveEscrowsWithMi,
      sellerCredit: credits.sellerCredit,
      sellerCreditType: credits.sellerCreditType,
      earnestMoneyDeposit: credits.earnestMoneyDeposit,
      grant: credits.grant,
      discountPoints: typeof base.discountPoints === 'number' ? base.discountPoints : 0,
      isNewConstruction: property.propertyState === 'FL' && options.isNewConstruction,
      taxDueMonth: options.taxDueMonth,
      taxDueYear: options.taxDueYear,
      firstPaymentMonth: options.firstPaymentMonth,
      firstPaymentYear: options.firstPaymentYear,
    },
  };
}
