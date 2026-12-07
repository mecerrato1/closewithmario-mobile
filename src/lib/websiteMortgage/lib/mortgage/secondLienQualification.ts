import type { QualificationResult } from '../../utils/qualification';

export type SecondLienQualificationInput = {
  monthlyIncome: number;
  propertyValue: number;
  firstMortgageBalance: number;
  firstMortgagePayment: number;
  secondLienAmount: number;
  secondLienPayment: number;
  monthlyTax: number;
  monthlyIns: number;
  monthlyFloodIns?: number;
  monthlyHoa: number;
  monthlyDebts: number;
  maxHousingRatio: number;
  maxDti: number;
  interestOnly: boolean;
};

function nonNegative(value: number) {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function calculateSecondLienQualificationResult(
  input: SecondLienQualificationInput
): QualificationResult {
  const monthlyIncome = nonNegative(input.monthlyIncome);
  const propertyValue = nonNegative(input.propertyValue);
  const firstMortgageBalance = nonNegative(input.firstMortgageBalance);
  const firstMortgagePayment = nonNegative(input.firstMortgagePayment);
  const secondLienAmount = nonNegative(input.secondLienAmount);
  const secondLienPayment = nonNegative(input.secondLienPayment);
  const monthlyTax = nonNegative(input.monthlyTax);
  const monthlyIns = nonNegative(input.monthlyIns);
  const monthlyFloodIns = nonNegative(input.monthlyFloodIns ?? 0);
  const monthlyHoa = nonNegative(input.monthlyHoa);
  const monthlyDebts = nonNegative(input.monthlyDebts);
  const maxHousingRatio = nonNegative(input.maxHousingRatio);
  const maxDti = nonNegative(input.maxDti);
  const totalHousingPayment =
    firstMortgagePayment + secondLienPayment + monthlyTax + monthlyIns + monthlyFloodIns + monthlyHoa;
  const totalDebtPayment = totalHousingPayment + monthlyDebts;
  const housingRatio = monthlyIncome > 0 ? (totalHousingPayment / monthlyIncome) * 100 : 0;
  const dtiRatio = monthlyIncome > 0 ? (totalDebtPayment / monthlyIncome) * 100 : 0;
  const maxHousingPayment = monthlyIncome > 0 ? (monthlyIncome * maxHousingRatio) / 100 : 0;
  const maxDebtPayment = monthlyIncome > 0 ? (monthlyIncome * maxDti) / 100 : 0;
  const housingRatioOverage = Math.max(0, housingRatio - maxHousingRatio);
  const dtiRatioOverage = Math.max(0, dtiRatio - maxDti);
  const housingPaymentOverage = Math.max(0, totalHousingPayment - maxHousingPayment);
  const totalDebtPaymentOverage = Math.max(0, totalDebtPayment - maxDebtPayment);
  const housingWithinLimit = housingRatio <= maxHousingRatio;
  const dtiWithinLimit = dtiRatio <= maxDti;
  const overallWithinLimit = housingWithinLimit && dtiWithinLimit;
  const combinedLoanBalance = firstMortgageBalance + secondLienAmount;

  let summary = 'This scenario is within the target ratio limits.';
  if (!housingWithinLimit && !dtiWithinLimit) {
    summary = 'This scenario is over both the housing ratio and total debt ratio limits.';
  } else if (!housingWithinLimit) {
    summary = 'This scenario is over the housing ratio limit.';
  } else if (!dtiWithinLimit) {
    summary = 'This scenario is over the total debt ratio limit.';
  }

  return {
    loanAmount: secondLienAmount,
    baseLoanAmount: secondLienAmount,
    financedFeeAmount: 0,
    ltv: propertyValue > 0 ? (combinedLoanBalance / propertyValue) * 100 : 0,
    monthlyPI: secondLienPayment,
    monthlyMI: 0,
    miRatePct: 0,
    monthlyTax,
    monthlyIns,
    monthlyFloodIns,
    monthlyHoa,
    monthlyDebts,
    extraMonthlyHousingPayment: firstMortgagePayment,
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
    maxHousingRatio,
    maxDti,
    interestOnly: input.interestOnly,
    housingWithinLimit,
    dtiWithinLimit,
    overallWithinLimit,
    summary,
  };
}
