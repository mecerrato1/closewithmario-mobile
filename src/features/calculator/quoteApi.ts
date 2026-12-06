// County lists and live closing-cost quotes from the website, the same calls its
// Scenario Builder makes. A failure never blocks an estimate: the built-in formula
// stays until a quote arrives.
import type { ExternalStateClosingCosts } from '../../lib/websiteMortgage/lib/mortgage/closingCostCalculator';
import { CRM_API_BASE_URL } from '../leads/crmLeadApi';
import { buildQuoteRequest, chooseTownship, quoteKey, readQuote, type QuoteScenario } from './places';

const QUOTE_URL = `${CRM_API_BASE_URL}/api/crm/lodestar-closing-costs`;
const FAILURE_RETRY_MS = 5 * 60 * 1000;

export type Post = (body: unknown) => Promise<{ ok: boolean; data: unknown }>;

const post: Post = async (body) => {
  // Loaded on first use so tests of the rules never pull in the session client.
  const { authenticatedFetch } = await import('../../lib/authenticatedFetch');
  const response = await authenticatedFetch(QUOTE_URL, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data: unknown = await response.json().catch(() => null);
  return { ok: response.ok, data };
};

export type QuoteOutcome = {
  costs: ExternalStateClosingCosts | null;
  retryAt: number;
  /** The quote service's areas for the county, when the list loaded. */
  townships?: string[];
  /** The area that was priced, or null when one has to be picked first. */
  township?: string | null;
};

const countyCache = new Map<string, Promise<string[]>>();
const townshipCache = new Map<string, Promise<string[] | null>>();
const quoteCache = new Map<string, Promise<QuoteOutcome>>();
// Set once the website reports that quotes are not set up, so nothing more is sent.
let notConfigured = false;

/** Test-only. */
export function resetQuoteCachesForTests() {
  countyCache.clear();
  townshipCache.clear();
  quoteCache.clear();
  notConfigured = false;
}

/** A state's counties as the website names them: "Lee County, Georgia". */
export function fetchCounties(state: string, request: typeof fetch = fetch): Promise<string[]> {
  let pending = countyCache.get(state);
  if (!pending) {
    pending = request(`${CRM_API_BASE_URL}/api/census/geographies?state=${encodeURIComponent(state)}`, {
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const data = response.ok ? await response.json() : null;
        const names: string[] = (Array.isArray(data?.counties) ? data.counties : [])
          .map((county: { name?: unknown }) => (typeof county?.name === 'string' ? county.name : ''))
          .filter(Boolean)
          .sort((a: string, b: string) => a.localeCompare(b));
        if (names.length === 0) throw new Error('The county list is not available right now. Try again.');
        return names;
      })
      .catch((error) => {
        countyCache.delete(state);
        throw error instanceof Error && /county list/.test(error.message)
          ? error
          : new Error('The county list is not available right now. Try again.');
      });
    countyCache.set(state, pending);
  }
  return pending;
}

function tracked(send: Post): Post {
  return async (body) => {
    const result = await send(body);
    if (!result.ok && (result.data as { code?: unknown } | null)?.code === 'not_configured') notConfigured = true;
    return result;
  };
}

/** The quote service's townships for a county, or null when the list did not load. */
export function loadTownships(state: string, county: string, send: Post = post): Promise<string[] | null> {
  const key = `${state}|${county.toLowerCase()}`;
  let pending = townshipCache.get(key);
  if (!pending) {
    pending = tracked(send)({ operation: 'townships', input: { state, county } })
      .then(({ ok, data }) => {
        const list = (data as { townships?: unknown } | null)?.townships;
        if (!ok || !Array.isArray(list) || list.some((item) => typeof item !== 'string')) {
          townshipCache.delete(key);
          return null;
        }
        return list as string[];
      })
      .catch(() => {
        townshipCache.delete(key);
        return null;
      });
    townshipCache.set(key, pending);
  }
  return pending;
}

/** One quote for a scenario. Identical scenarios share one request. */
export async function loadQuote(scenario: QuoteScenario, send: Post = post): Promise<QuoteOutcome> {
  const request = buildQuoteRequest(scenario);
  if (!request || notConfigured) return { costs: null, retryAt: Number.POSITIVE_INFINITY };
  const failed = (): QuoteOutcome => ({ costs: null, retryAt: Date.now() + FAILURE_RETRY_MS });
  const townships = await loadTownships(request.state, request.county, send);
  if (!townships) return failed();
  const township = chooseTownship(townships, scenario.city, scenario.township);
  // No county-wide entry and nothing picked: keep the formula until the user chooses.
  if (!township) return { costs: null, retryAt: Number.POSITIVE_INFINITY, townships, township: null };

  const key = quoteKey(request, township);
  const cached = quoteCache.get(key);
  if (cached) {
    const outcome = await cached;
    if (outcome.costs || outcome.retryAt > Date.now()) return { ...outcome, townships, township };
    quoteCache.delete(key);
  }
  const pending = tracked(send)({ operation: 'quote', input: { ...request, township } })
    .then(({ ok, data }): QuoteOutcome => {
      const costs = ok ? readQuote((data as { quote?: unknown } | null)?.quote, scenario) : null;
      return costs ? { costs, retryAt: Number.POSITIVE_INFINITY } : failed();
    })
    .catch(failed);
  quoteCache.set(key, pending);
  return { ...(await pending), townships, township };
}
