// Decides which loan amount a refinance quote is priced on. Pure, so it can be
// tested without a browser or a network.
//
// A refinance loan is sized from its own closing costs, and the quote is priced
// on the loan, so the two depend on each other. The first quote is priced on the
// loan the built-in formulas give. If applying it moves the loan by more than
// the tolerance, one more quote is priced on the moved loan, and that is final.
// So a scenario spends at most two searches.

import type { ExternalStateClosingCosts } from '../mortgage/closingCostCalculator';
import {
  computeRefinanceScenario,
  type RefinanceScenarioInputs,
  type RefinanceScenarioResult,
} from '../mortgage/refinanceScenarioCalculator';

/** A quote stays in use while the loan it produces is within this many dollars of the loan it was priced on. */
export const REFINANCE_QUOTE_LOAN_TOLERANCE = 2500;

export type RefinanceQuotePlan = {
  /** The estimate to show now: the latest usable quote applied, or the formulas. */
  result: RefinanceScenarioResult;
  /** Loan amount for the first quote. */
  firstLoanAmount: number;
  /** Loan amount for the second quote, when the first one moved the loan too far. */
  secondLoanAmount: number | null;
  /** True once no further quote is wanted for these inputs. */
  settled: boolean;
};

function pricedOn(costs: ExternalStateClosingCosts | null | undefined, loanAmount: number) {
  return Boolean(costs) && typeof costs?.loanAmount === 'number' && Math.abs(costs.loanAmount - loanAmount) < 1;
}

function withQuote(inputs: RefinanceScenarioInputs, costs: ExternalStateClosingCosts) {
  const result = computeRefinanceScenario({ ...inputs, externalStateCosts: costs });
  // The calculator sets a quote aside when its state or county is not the scenario's.
  return result.closingCosts.formulaStatus === 'quoted' ? result : null;
}

export function planRefinanceQuote(
  inputs: RefinanceScenarioInputs,
  first: ExternalStateClosingCosts | null | undefined,
  second: ExternalStateClosingCosts | null | undefined
): RefinanceQuotePlan {
  const formula = computeRefinanceScenario({ ...inputs, externalStateCosts: null });
  const firstLoanAmount = Math.round(formula.finalLoanAmount);
  const unquoted: RefinanceQuotePlan = { result: formula, firstLoanAmount, secondLoanAmount: null, settled: false };
  if (!first || !pricedOn(first, firstLoanAmount)) return unquoted;
  const afterFirst = withQuote(inputs, first);
  if (!afterFirst) return unquoted;

  const movedLoanAmount = Math.round(afterFirst.finalLoanAmount);
  if (Math.abs(movedLoanAmount - firstLoanAmount) <= REFINANCE_QUOTE_LOAN_TOLERANCE) {
    return { result: afterFirst, firstLoanAmount, secondLoanAmount: null, settled: true };
  }
  const afterSecond = second && pricedOn(second, movedLoanAmount) ? withQuote(inputs, second) : null;
  return {
    // Until the second quote arrives, the first one is closer than the formulas.
    result: afterSecond ?? afterFirst,
    firstLoanAmount,
    secondLoanAmount: movedLoanAmount,
    settled: afterSecond !== null,
  };
}
