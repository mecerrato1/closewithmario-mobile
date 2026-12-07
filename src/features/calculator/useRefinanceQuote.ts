// Live title and tax quotes for a refinance outside Florida, by the website's rule:
// the first quote is priced on the loan the formulas give; if applying it moves the
// loan by more than the tolerance, one more is priced on the moved loan. So a
// scenario spends at most two of the quote service's monthly searches.
import { useMemo } from 'react';
import { planRefinanceQuote } from '../../lib/websiteMortgage/lib/closing-costs/refinanceQuote';
import type { RefinanceScenarioInputs } from '../../lib/websiteMortgage/lib/mortgage/refinanceScenarioCalculator';
import { quotesEnabled, type QuoteScenario } from './places';
import type { RefiQuotes } from './refinance';
import { useQuotes, type QuoteState, type QuoteStatus } from './useQuotes';

export type RefinanceQuote = {
  quotes: RefiQuotes;
  status: QuoteStatus;
  /** The quote service's areas for the county. More than one means the user can choose. */
  townships: string[];
  /** The area priced, when one was. */
  township: string | null;
};

/** The quote to ask for at a loan amount, or null when the scenario is not one to quote. */
export function refinanceQuoteScenario(
  inputs: RefinanceScenarioInputs, loanAmount: number | null, city?: string | null, township?: string | null,
): QuoteScenario | null {
  const state = (inputs.state || '').trim().toUpperCase();
  // USDA stays on the formulas, as on a purchase.
  if (loanAmount == null || !state || state === 'FL' || inputs.loanType === 'USDA') return null;
  return { state, county: inputs.county, city, township, loanAmount, salesPrice: 0, loanType: inputs.loanType, transactionType: 'refinance' };
}

/** One status for the two quotes, as the website reports it. */
export function refinanceQuoteStatus(first: QuoteState, second: QuoteState, applied: boolean, settled: boolean): QuoteStatus {
  if (first.status !== 'quoted') return first.status;
  if (!applied) return 'unavailable';
  // A second quote that cannot be had leaves the first one applied.
  return !settled && second.status === 'loading' ? 'loading' : 'quoted';
}

export function useRefinanceQuote(options: {
  /** False while the saved numbers are shown as they are: nothing is asked for. */
  enabled: boolean;
  /** Memoised by the caller. */
  inputs: RefinanceScenarioInputs;
  city?: string | null;
  township?: string | null;
}): RefinanceQuote {
  const { inputs, city, township } = options;
  const enabled = options.enabled && quotesEnabled();
  const unquoted = useMemo(() => planRefinanceQuote(inputs, null, null), [inputs]);
  const [first] = useQuotes([enabled ? refinanceQuoteScenario(inputs, unquoted.firstLoanAmount, city, township) : null], enabled);
  const firstCosts = first.outcome?.costs ?? null;
  const afterFirst = useMemo(() => planRefinanceQuote(inputs, firstCosts, null), [inputs, firstCosts]);
  const [second] = useQuotes(
    [enabled && firstCosts ? refinanceQuoteScenario(inputs, afterFirst.secondLoanAmount, city, township) : null], enabled);
  const secondCosts = second.outcome?.costs ?? null;
  const plan = useMemo(() => planRefinanceQuote(inputs, firstCosts, secondCosts), [inputs, firstCosts, secondCosts]);

  return {
    quotes: { first: firstCosts, second: secondCosts },
    status: refinanceQuoteStatus(first, second, plan.result.closingCosts.formulaStatus === 'quoted', plan.settled),
    townships: first.outcome?.townships ?? [],
    township: first.outcome?.township ?? null,
  };
}
