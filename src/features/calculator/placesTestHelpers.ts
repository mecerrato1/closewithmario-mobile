// Small set-ups shared by the places tests.
import { getDefaultClosingCostFees } from '../../lib/websiteMortgage/lib/mortgage/closingCostCalculator';
import { DEFAULT_FORM, closingCostLines as lines, runCalculator, type CalculatorForm } from './model';
import { readForm } from './storage';

export const readableForm = (saved: string): CalculatorForm => readForm(saved, null);

/** The closing-cost lines of a Georgia purchase, with or without a quote applied. */
export function closingCostLines(quoted: boolean, extra: Record<string, unknown> = {}) {
  const form: CalculatorForm = { ...DEFAULT_FORM, state: 'GA', county: 'Lee County, Georgia' };
  const formula = runCalculator(form, 6.5, undefined, null);
  const quote = {
    state: 'GA', transactionType: 'purchase' as const, lendersTitle: 1100.5, ownersTitleBuyer: 0, mortgageTax: 1164,
    buyerTransferTax: 0, sellerTransferTax: 400, titleAgentFees: 750, recordingFees: 50,
    county: form.county, loanAmount: Math.round(formula.effectiveLoan), salesPrice: form.price,
    ...extra,
  };
  const result = quoted ? runCalculator(form, 6.5, undefined, quote) : formula;
  const all = lines(result, getDefaultClosingCostFees('GA', 'purchase') as unknown as Record<string, number>, 'GA');
  const total = all.reduce((sum, [, amount]) => sum + amount, 0);
  if (Math.abs(total - result.closingCosts.closingCostsTotal) > 0.01) {
    throw new Error(`Lines add to ${total}, not ${result.closingCosts.closingCostsTotal}`);
  }
  return all;
}
