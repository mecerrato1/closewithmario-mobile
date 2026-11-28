import type { LoanType } from '../../utils/calculateMI';

export const BUYDOWN_PLANS = ['1/0', '1.5/0.5', '2/1', '3/2/1'] as const;
export type BuydownPlan = '' | typeof BUYDOWN_PLANS[number];
export type TemporaryBuydownOptions = {
  buydownPlan?: BuydownPlan;
};
export type BuydownPeriod = {
  year: number;
  ratePct: number;
  monthlyPI: number;
  monthlySubsidy: number;
};
export type TemporaryBuydown = {
  plan: BuydownPlan;
  fullMonthlyPI: number;
  periods: BuydownPeriod[];
  totalSubsidy: number;
  errors: string[];
};
const reductions: Record<Exclude<BuydownPlan, ''>, readonly number[]> = {
  '1/0': [1], '1.5/0.5': [1.5, 0.5], '2/1': [2, 1], '3/2/1': [3, 2, 1],
};
export function isBuydownPlan(value: unknown): value is BuydownPlan {
  return value === '' || BUYDOWN_PLANS.some(plan => plan === value);
}
export function supportsTemporaryBuydown(loanType: LoanType) {
  return loanType === 'Conventional' || loanType === 'FHA' || loanType === 'VA';
}
const cents = (value: number) => Math.round(value * 100);
function monthlyPayment(principal: number, ratePct: number, months: number) {
  if (ratePct === 0) return principal / months;
  const rate = ratePct / 1200;
  return principal * rate / (1 - Math.pow(1 + rate, -months));
}

/** Uses the final note principal, including fees already financed by the caller.
 * Subsidy draws are rounded monthly to cents, then summed; the note never changes. */
export function calculateTemporaryBuydown(input: TemporaryBuydownOptions & {
  loanType: LoanType; loanAmount: number; noteRatePct: number; termYears: number;
  interestOnly?: boolean; transactionType?: 'purchase' | 'refinance';
}): TemporaryBuydown {
  const result: TemporaryBuydown = { plan: '', fullMonthlyPI: 0,
    periods: [], totalSubsidy: 0, errors: [] };
  if (input.buydownPlan == null || input.buydownPlan === '') return result;
  if (!isBuydownPlan(input.buydownPlan)) {
    result.errors.push('Choose a supported temporary buydown plan.');
    return result;
  }
  result.plan = input.buydownPlan;
  if (!supportsTemporaryBuydown(input.loanType) || input.interestOnly || input.transactionType === 'refinance') {
    result.errors.push('Temporary buydowns are available for amortizing Conventional, FHA, and VA purchase scenarios.');
  }
  const steps = reductions[result.plan];
  if (!Number.isFinite(input.loanAmount) || input.loanAmount <= 0 ||
      !Number.isFinite(input.termYears) || !Number.isInteger(input.termYears * 12) || input.termYears <= steps.length ||
      !Number.isFinite(input.noteRatePct) || input.noteRatePct < steps[0]) {
    result.errors.push('Enter a positive loan amount, a valid term, and a note rate at least as high as the initial buydown reduction.');
  }
  if (result.errors.length) return result;
  const fullCents = cents(monthlyPayment(input.loanAmount, input.noteRatePct, input.termYears * 12));
  if (!Number.isSafeInteger(fullCents)) {
    result.errors.push('Loan inputs exceed the supported calculation range.');
    return result;
  }
  result.fullMonthlyPI = fullCents / 100;
  let subsidyCents = 0;
  result.periods = steps.map((reduction, index) => {
    const paymentCents = cents(monthlyPayment(input.loanAmount, input.noteRatePct - reduction, input.termYears * 12));
    const drawCents = fullCents - paymentCents;
    subsidyCents += drawCents * 12;
    return { year: index + 1, ratePct: input.noteRatePct - reduction,
      monthlyPI: paymentCents / 100, monthlySubsidy: drawCents / 100 };
  });
  if (!Number.isSafeInteger(subsidyCents)) {
    result.periods = [];
    result.errors.push('Buydown funding exceeds the supported calculation range.');
    return result;
  }
  result.totalSubsidy = subsidyCents / 100;
  return result;
}

/** Illustration allocation: seller credit covers the buydown first. Only the
 * buyer-funded portion is a prepaid finance charge and reduces APR cash flows.
 * Cumulative cent allocation keeps the monthly reductions equal to that charge.
 * https://www.consumerfinance.gov/rules-policy/regulations/1026/17/#17-c-1 */
export function getBuydownAprAdjustment(buydown: TemporaryBuydown | undefined, sellerCredit: number) {
  const totalCents = Math.round((buydown?.totalSubsidy ?? 0) * 100);
  const sellerCents = Number.isFinite(sellerCredit) ? Math.max(0, Math.round(sellerCredit * 100)) : 0;
  const buyerCents = Math.max(0, totalCents - sellerCents);
  const monthlyReductions: number[] = [];
  if (!buydown || !totalCents || !buyerCents) return { upfrontCharge: 0, monthlyReductions };
  let cumulativeDraw = 0;
  let allocated = 0;
  for (const period of buydown.periods) {
    for (let month = 0; month < 12; month++) {
      cumulativeDraw += Math.round(period.monthlySubsidy * 100);
      const nextAllocated = Math.round(cumulativeDraw / totalCents * buyerCents);
      monthlyReductions.push((nextAllocated - allocated) / 100);
      allocated = nextAllocated;
    }
  }
  return { upfrontCharge: buyerCents / 100, monthlyReductions };
}
