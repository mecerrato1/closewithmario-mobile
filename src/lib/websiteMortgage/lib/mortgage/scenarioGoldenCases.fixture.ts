// Synthetic inputs for the scenario-engine golden test. The expected outputs in
// __fixtures__/scenario-golden.json were recorded from the CRM engine before it
// moved to src/lib/mortgage, so any change in a number fails the test.
// Every date input is explicit and the test freezes the clock, because the
// engines default first-payment and tax dates from "today".

import type { LoanType } from '../../utils/calculateMI';

export const GOLDEN_CLOCK = '2026-11-16T15:00:00.000Z';

type Purchase = { id: string; input: Record<string, unknown> };
type Refinance = { id: string; input: Record<string, unknown> };

const dates = { taxDueMonth: 11, taxDueYear: 2026, firstPaymentMonth: 1, firstPaymentYear: 2027 };

function purchase(id: string, loanType: LoanType, overrides: Record<string, unknown> = {}, state: Record<string, unknown> = {}): Purchase {
  return {
    id,
    input: {
      loanType, salesPrice: 400_000, downPaymentPct: 10, noteRatePct: 6.5, termYears: 30, creditScore: 740,
      annualTax: 6_000, annualIns: 3_600, monthlyHoa: 0, county: 'Miami-Dade', state: 'FL',
      ...overrides,
      calculatorState: { ...dates, ...state },
    },
  };
}

export function purchaseCases(): Purchase[] {
  const cases: Purchase[] = [];
  const downs: Record<string, number[]> = {
    Conventional: [3, 5, 10, 15, 20, 25], FHA: [3.5, 5, 10, 20], VA: [0, 5, 10], USDA: [0, 2], Jumbo: [10, 20, 30], DSCR: [20, 25, 30],
  };
  for (const [loanType, list] of Object.entries(downs)) {
    for (const downPaymentPct of list) {
      for (const noteRatePct of [5.875, 7.25]) {
        for (const creditScore of [640, 700, 780]) {
          cases.push(purchase(`${loanType}-down${downPaymentPct}-rate${noteRatePct}-fico${creditScore}`, loanType as LoanType, { downPaymentPct, noteRatePct, creditScore }));
        }
      }
    }
  }
  for (const salesPrice of [150_000, 726_200, 1_100_000]) cases.push(purchase(`FHA-price${salesPrice}`, 'FHA', { salesPrice, downPaymentPct: 3.5 }));
  for (const termYears of [15, 20]) {
    for (const loanType of ['Conventional', 'FHA', 'VA'] as const) cases.push(purchase(`${loanType}-term${termYears}`, loanType, { termYears }));
  }
  for (const vaLoanUsage of ['firstUse', 'subsequentUse', 'exempt']) {
    cases.push(purchase(`VA-usage-${vaLoanUsage}`, 'VA', { downPaymentPct: 0 }, { vaLoanUsage }));
  }
  cases.push(purchase('FHA-ufmip-cash', 'FHA', { downPaymentPct: 3.5 }, { fhaFinanceUfmip: false }));
  for (const plan of ['1/0', '1.5/0.5', '2/1', '3/2/1']) {
    cases.push(purchase(`Conventional-buydown-${plan}`, 'Conventional', {}, { buydownPlan: plan, sellerCredit: 12_000, sellerCreditType: 'dollar' }));
    cases.push(purchase(`FHA-buydown-${plan}`, 'FHA', { downPaymentPct: 3.5 }, { buydownPlan: plan, sellerCredit: 3, sellerCreditType: 'percentage' }));
  }
  for (const [program, loanType, down] of [
    ['FL Assist 10k TBA', 'FHA', 3.5], ['FL Assist 10k Bond', 'FHA', 3.5], ['FL HLP 12,500 TBA', 'Conventional', 3],
    ['FL HLP 12,500 Bond', 'FHA', 3.5], ['Hometown Heroes TBA', 'FHA', 3.5], ['Hometown Heroes Bond', 'Conventional', 3],
    ['FL Plus TBA 3% 4% 5%', 'FHA', 3.5], ['PHCD', 'FHA', 3.5], ['MDEAT', 'Conventional', 3], ['Access Zero 5%', 'FHA', 3.5],
    ['Access Zero 3.5%', 'FHA', 3.5], ['MIMA', 'FHA', 3.5], ['Custom DPA Amount', 'Conventional', 5],
  ] as const) {
    cases.push(purchase(`DPA-${program}-${loanType}`, loanType, { downPaymentPct: down }, {
      useDpa: true, dpaProgram: program, dpaAmount: program === 'Custom DPA Amount' ? 15_000 : 10_000,
      ...(program === 'Custom DPA Amount' ? { customDpaMonthlyPayment: 75, customMinContributionPct: 1 } : {}),
    }));
  }
  cases.push(purchase('DPA-stacked-HHH-PHCD', 'FHA', { downPaymentPct: 3.5 }, {
    useDpa: true, dpaProgram: 'Hometown Heroes TBA', dpaAmount: 25_000, useSecondDpa: true, secondDpaProgram: 'PHCD', secondDpaAmount: 40_000,
  }));
  cases.push(purchase('Broward-HPA', 'FHA', { downPaymentPct: 3.5, county: 'Broward' }, { useDpa: true, dpaProgram: 'Broward County HPA', dpaAmount: 80_000, selectedBrowardCity: 'Pembroke Pines' }));
  for (const county of ['Broward', 'Orange', 'Hillsborough', 'Palm Beach', 'Duval']) cases.push(purchase(`FL-${county}`, 'Conventional', { county }));
  for (const state of ['GA', 'MD', 'TN', 'TX', 'NC', 'NJ']) cases.push(purchase(`State-${state}`, 'Conventional', { state, county: '' }));
  cases.push(purchase('Conventional-interest-only', 'Conventional', { downPaymentPct: 20 }, { interestOnly: true }));
  cases.push(purchase('DSCR-interest-only-prepay', 'DSCR', { downPaymentPct: 25 }, { interestOnly: true, prepaymentPenaltyType: '3 Year' }));
  cases.push(purchase('Conventional-waive-escrows', 'Conventional', { downPaymentPct: 20 }, { waiveEscrows: true }));
  cases.push(purchase('Conventional-waive-escrows-with-mi', 'Conventional', { downPaymentPct: 5 }, { waiveEscrows: true, allowWaiveEscrowsWithMi: true }));
  cases.push(purchase('Conventional-custom-mi', 'Conventional', { downPaymentPct: 5, customMiFactorPct: 0.35 }));
  cases.push(purchase('Conventional-mi-buyout-points', 'Conventional', { downPaymentPct: 5 }, { miBuyoutEnabled: true, miBuyoutCostType: 'points', miBuyoutCost: 1.25 }));
  cases.push(purchase('Conventional-points', 'Conventional', {}, { discountPoints: 1.5 }));
  cases.push(purchase('Conventional-credits-emd-grant', 'Conventional', {}, { sellerCredit: 2, sellerCreditType: 'percentage', earnestMoneyDeposit: 10_000, grant: 5_000 }));
  cases.push(purchase('Conventional-buyer-pays-transfer', 'Conventional', {}, { buyerPaysSellerTransfer: true }));
  cases.push(purchase('Conventional-flood-hoa', 'Conventional', { annualFloodIns: 1_800, monthlyHoa: 450 }));
  cases.push(purchase('Conventional-new-construction', 'Conventional', {}, { isNewConstruction: true }));
  cases.push(purchase('Conventional-prepaid-overrides', 'Conventional', {}, { prepaidTaxMonthsOverride: 4, prepaidInsuranceMonthsOverride: 14, floridaTaxMonthsOverride: 2, sellerTaxProrationCredit: 1_250 }));
  cases.push(purchase('USDA-financed-fee', 'USDA', { downPaymentPct: 0 }, { usda: { upfrontFeePayment: 'financed', chargeTechnologyFee: true, householdSize: 4, householdAnnualIncome: 85_000, annualIncomeLimit: 119_850, incomeLimitConfirmed: true, propertyEligibility: 'eligible' } }));
  cases.push(purchase('USDA-cash-fee', 'USDA', { downPaymentPct: 0 }, { usda: { upfrontFeePayment: 'cash', chargeTechnologyFee: false } }));
  cases.push(purchase('USDA-partial-fee', 'USDA', { downPaymentPct: 0 }, { usda: { upfrontFeePayment: 'partial', upfrontFeeCashAmount: 1_500 } }));
  cases.push(purchase('Zero-price', 'Conventional', { salesPrice: 0 }));
  cases.push(purchase('Zero-rate', 'Conventional', { noteRatePct: 0 }));
  return cases;
}

function refinance(id: string, loanType: LoanType, overrides: Record<string, unknown> = {}): Refinance {
  return {
    id,
    input: {
      refinanceType: 'rateAndTerm', loanType, propertyValue: 450_000, currentLoanBalance: 300_000, currentMonthlyPayment: 2_400,
      desiredCashout: 0, customLoanAmount: 0, noteRatePct: 6.25, termYears: 30, creditScore: 740, annualTax: 6_500, annualIns: 3_800,
      monthlyHoa: 0, county: 'Miami-Dade', state: 'FL', waiveEscrows: false, discountPointsPct: 0,
      taxDueMonth: 11, taxDueYear: 2026, insuranceDueMonth: 6, insuranceDueYear: 2027, firstPaymentMonth: 1, firstPaymentYear: 2027,
      prepaidInterestDays: 15,
      ...overrides,
    },
  };
}

export function refinanceCases(): Refinance[] {
  const cases: Refinance[] = [];
  for (const loanType of ['Conventional', 'FHA', 'VA', 'USDA', 'Jumbo', 'DSCR'] as const) {
    cases.push(refinance(`${loanType}-rate-term`, loanType));
    cases.push(refinance(`${loanType}-cashout`, loanType, { refinanceType: 'cashout', desiredCashout: 40_000 }));
    cases.push(refinance(`${loanType}-specific`, loanType, { refinanceType: 'specificAmount', desiredCashout: 15_000 }));
    cases.push(refinance(`${loanType}-custom`, loanType, { refinanceType: 'customLoanAmount', customLoanAmount: 320_000 }));
    for (const noteRatePct of [5.5, 7.75]) cases.push(refinance(`${loanType}-rate${noteRatePct}`, loanType, { noteRatePct }));
  }
  for (const vaLoanUsage of ['firstUse', 'subsequentUse', 'exempt']) cases.push(refinance(`VA-cashout-${vaLoanUsage}`, 'VA', { refinanceType: 'cashout', desiredCashout: 30_000, vaLoanUsage }));
  cases.push(refinance('Conventional-waive', 'Conventional', { waiveEscrows: true }));
  cases.push(refinance('Conventional-points', 'Conventional', { discountPointsPct: 1 }));
  cases.push(refinance('Conventional-interest-only', 'Conventional', { interestOnly: true }));
  cases.push(refinance('Conventional-flood-hoa', 'Conventional', { annualFloodIns: 1_500, floodInsuranceDueMonth: 3, floodInsuranceDueYear: 2027, monthlyHoa: 300 }));
  cases.push(refinance('Conventional-overrides', 'Conventional', { prepaidTaxMonthsOverride: 3, prepaidInsuranceMonthsOverride: 12, lendersTitleOverride: 1_800, intangibleTaxOverride: 0, deedTaxOverride: 1_000 }));
  cases.push(refinance('Conventional-high-ltv', 'Conventional', { currentLoanBalance: 420_000 }));
  for (const state of ['GA', 'MD', 'TN', 'TX']) cases.push(refinance(`State-${state}`, 'Conventional', { state, county: '' }));
  cases.push(refinance('USDA-streamlined', 'USDA', { usda: { refinanceType: 'streamlined', existingLoanType: 'guaranteed', loanAgeDays: 400, maxDaysDelinquentLast180: 0, existingNoteRatePct: 7, existingMonthlyPI: 2_000, existingMonthlyAnnualFee: 85 } }));
  return cases;
}
