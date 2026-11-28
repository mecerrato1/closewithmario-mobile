import { normalizeUsdaOptions, type UsdaScenarioOptions } from './usda';

export type UsdaRatioCaps = { maxHousingRatio: number; maxDti: number };
export const USDA_BASE_RATIO_CAPS: UsdaRatioCaps = { maxHousingRatio: 29, maxDti: 41 };

function nonnegative(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function requestedCap(value: unknown, fallback: number) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 && number <= 100 ? number : fallback;
}

// HB-1-3555 chapter 11, revised November 25, 2025. These are planning
// thresholds; a selected mode is never an Agency approval or a GUS result.
export function getUsdaRatioCaps(
  value: UsdaScenarioOptions | undefined,
  requested: UsdaRatioCaps = USDA_BASE_RATIO_CAPS,
  purpose: 'purchase' | 'refinance' = 'purchase',
): UsdaRatioCaps {
  const options = normalizeUsdaOptions(value);
  const caps = {
    maxHousingRatio: requestedCap(requested.maxHousingRatio, 29),
    maxDti: requestedCap(requested.maxDti, 41),
  };
  if (options.underwritingMode === 'gusAccept') return caps;
  if (options.underwritingMode === 'manualWaiver' && options.compensatingFactorConfirmed) {
    if (purpose === 'refinance') return caps;
    if ((options.allBorrowersCreditScoreMin ?? 0) >= 680 && (options.allBorrowersCreditScoreMin ?? 0) <= 850) {
      return { maxHousingRatio: Math.min(caps.maxHousingRatio, 32), maxDti: Math.min(caps.maxDti, 44) };
    }
  }
  return { maxHousingRatio: Math.min(caps.maxHousingRatio, 29), maxDti: Math.min(caps.maxDti, 41) };
}

// A positive credit-report/documented payment is used as reported. The 0.50%
// balance calculation applies only when that payment is zero (chapter 11.2).
export function calculateUsdaStudentLoanPayment(balance: unknown, documentedPayment: unknown) {
  const payment = nonnegative(documentedPayment);
  return payment > 0 ? payment : Math.round(nonnegative(balance) * 0.005 * 100) / 100;
}

export function getUsdaIncomeEligibility(value: UsdaScenarioOptions | undefined) {
  const options = normalizeUsdaOptions(value);
  // USDA's August 4, 2026 bulletin supersedes the older handbook amounts:
  // https://content.govdelivery.com/accounts/USDARD/bulletins/4236f8f
  const dependentDeduction = Math.floor(nonnegative(options.eligibleDependents)) * 500;
  const elderlyDeduction = options.elderlyHousehold ? 550 : 0;
  const otherDeductions = nonnegative(options.otherAnnualDeductions);
  const totalDeductions = dependentDeduction + elderlyDeduction + otherDeductions;
  const annualIncome = options.householdAnnualIncome;
  const adjustedAnnualIncome = annualIncome == null ? null : Math.max(0, nonnegative(annualIncome) - totalDeductions);
  const annualIncomeLimit = nonnegative(options.annualIncomeLimit);
  const householdSize = nonnegative(options.householdSize);
  const dependents = nonnegative(options.eligibleDependents);
  const verifiedInputs = options.incomeLimitConfirmed === true
    && Number.isInteger(householdSize) && householdSize >= 1
    && Number.isInteger(dependents) && dependents <= householdSize - 1
    && adjustedAnnualIncome !== null && annualIncomeLimit > 0;
  return {
    dependentDeduction,
    elderlyDeduction,
    totalDeductions,
    adjustedAnnualIncome,
    annualIncomeLimit,
    status: !verifiedInputs ? 'unchecked' as const
      : adjustedAnnualIncome > annualIncomeLimit ? 'overLimit' as const : 'withinLimit' as const,
  };
}

export function getUsdaQualificationMessages(
  value: UsdaScenarioOptions | undefined,
  purpose: 'purchase' | 'refinance' = 'purchase',
) {
  const options = normalizeUsdaOptions(value);
  const messages: string[] = [];
  const income = getUsdaIncomeEligibility(options);
  if (income.status === 'unchecked') messages.push('Verify household size, annual household income, deductions, and the current USDA income limit.');
  if (income.status === 'overLimit') messages.push('Adjusted annual household income exceeds the confirmed USDA limit.');
  if (purpose === 'purchase' && options.propertyEligibility !== 'eligible') {
    messages.push(options.propertyEligibility === 'ineligible'
      ? 'The property is marked outside the USDA eligible area.'
      : 'Verify the property address with USDA; map eligibility alone does not establish property approval.');
  }
  if (options.underwritingMode === 'manualWaiver') {
    if (!options.compensatingFactorConfirmed) messages.push('Document an eligible compensating factor before using a manual ratio waiver.');
    if (purpose === 'purchase' && ((options.allBorrowersCreditScoreMin ?? 0) < 680 || (options.allBorrowersCreditScoreMin ?? 0) > 850)) {
      messages.push('A purchase ratio waiver requires validated credit scores of at least 680 for every applicant.');
    }
    messages.push('A manual ratio waiver remains subject to Agency approval.');
  }
  if (options.underwritingMode === 'gusAccept') {
    messages.push('Use the reviewed GUS findings and lender limits; this calculation does not run GUS or establish approval.');
  }
  return messages;
}
