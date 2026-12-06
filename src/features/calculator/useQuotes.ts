// Live quotes for the options on screen, one per distinct scenario.
import { useEffect, useMemo, useState } from 'react';
import { buildQuoteRequest, quoteKey, quotesEnabled, type QuoteScenario } from './places';
import { loadQuote, type QuoteOutcome } from './quoteApi';

// The quote service caps searches per month: wait until the numbers have been still
// for three seconds, so entering a scenario spends one search, not one per field.
const DEBOUNCE_MS = 3000;

export type QuoteStatus = 'off' | 'loading' | 'quoted' | 'needs_township' | 'needs_county' | 'unavailable';
export type QuoteState = { status: QuoteStatus; outcome: QuoteOutcome | null };

const OFF: QuoteState = { status: 'off', outcome: null };

/** What makes two scenarios the same quote, city and picked township included. */
export function scenarioKey(scenario: QuoteScenario | null): string {
  const request = scenario && buildQuoteRequest(scenario);
  if (!scenario || !request) return '';
  return `${quoteKey(request, scenario.township ?? null)}|${(scenario.city || '').trim().toLowerCase()}`;
}

export function statusOf(scenario: QuoteScenario | null, outcome: QuoteOutcome | undefined, enabled: boolean): QuoteState {
  // USDA stays on the formula: its loan amount is solved from the closing costs.
  if (!enabled || !scenario || scenario.state === 'FL' || scenario.loanType === 'USDA') return OFF;
  if (!scenarioKey(scenario)) return { status: scenario.county ? 'off' : 'needs_county', outcome: null };
  if (!outcome) return { status: 'loading', outcome: null };
  if (outcome.costs) return { status: 'quoted', outcome };
  return { status: outcome.townships && outcome.township === null ? 'needs_township' : 'unavailable', outcome };
}

/** One entry per scenario given, in order. Null scenarios are never quoted. */
export function useQuotes(scenarios: (QuoteScenario | null)[], enabled: boolean = quotesEnabled()): QuoteState[] {
  const [outcomes, setOutcomes] = useState<Record<string, QuoteOutcome>>({});
  const wanted = scenarios.map((scenario) =>
    enabled && scenario && scenario.loanType !== 'USDA' ? scenarioKey(scenario) : '');
  const signature = wanted.join('\n');

  useEffect(() => {
    const pending = new Map<string, QuoteScenario>();
    wanted.forEach((key, index) => {
      if (key && !outcomes[key]) pending.set(key, scenarios[index] as QuoteScenario);
    });
    if (pending.size === 0) return;
    // A quote already asked for is kept even if the inputs move on: going back to it costs nothing.
    const timer = setTimeout(() => {
      pending.forEach((scenario, key) => {
        void loadQuote(scenario).then((outcome) => setOutcomes((current) => ({ ...current, [key]: outcome })));
      });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // The signature covers every input that changes a quote.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return useMemo(
    () => scenarios.map((scenario, index) => statusOf(scenario, wanted[index] ? outcomes[wanted[index]] : undefined, enabled)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signature, outcomes, enabled],
  );
}
