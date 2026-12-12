// Florida Housing's published first-mortgage rates, read from the website's shared
// snapshot (GET /api/florida-housing-rates). The website keeps that snapshot up to
// date on its own schedule; the app only reads it when someone taps "Check rates",
// so there is no polling here. Separate from the market rates in utils/rateService.
import { API_BASE_URL } from '../../lib/apiBaseUrl';
import { parseFloridaHousingRateSnapshot, type FloridaHousingRateSnapshot } from './floridaHousingRate';

/** As on the website: room for the server's own 10-second look at the source. */
const TIMEOUT_MS = 12_000;

export async function fetchFloridaHousingRates(
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = TIMEOUT_MS,
): Promise<FloridaHousingRateSnapshot> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, timeoutMs);
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop);
  try {
    // The website asks for a fresh copy the same way when a rate is checked by hand.
    const response = await fetchImpl(`${API_BASE_URL}/api/florida-housing-rates`, {
      signal: controller.signal,
      headers: { Accept: 'application/json', Pragma: 'no-cache' },
    });
    if (!response.ok) throw new Error('Florida Housing rates are unavailable');
    const sheet = parseFloridaHousingRateSnapshot(await response.json());
    if (!sheet) throw new Error('Incomplete Florida Housing rate sheet');
    return sheet;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}
