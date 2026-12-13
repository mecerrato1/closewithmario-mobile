// The Income Limits tool's four reads from the website. All are public reference
// data, so no sign-in is sent. Nothing is cached across an app restart.
import { API_BASE_URL } from '../../lib/apiBaseUrl';
import { parseFinderCatalog, type FinderCatalog } from '../../lib/websiteMortgage/dpa/finder/catalog';
import type { ProgramCapView, ProgramId } from '../../lib/websiteMortgage/dpa/programCaps';
import type { HudIncomeLimits } from '../../lib/websiteMortgage/lib/hudIncomeLimits';
import {
  catalogUrl, friendlyHomePossibleError, homePossibleUrl, hudUrl, programCapUrl, readHomePossible, readHud,
  type County, type HomePossibleResult, type PropertyAddress,
} from './incomeLimits';

type Request = typeof fetch;
const TIMEOUT_MS = 12000;

async function get(url: string, request: Request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await request(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
  } catch {
    throw new Error('Network error. Please check your connection and try again.');
  } finally {
    clearTimeout(timer);
  }
}

let catalogRequest: Promise<FinderCatalog> | null = null;
const hudRequests = new Map<string, Promise<HudIncomeLimits>>();

/** Test-only. */
export function resetIncomeLimitCachesForTests() {
  catalogRequest = null;
  hudRequests.clear();
}

/** The published DPA catalog. Fetched once per app session; a failure is not remembered. */
export function loadCatalog(request: Request = fetch): Promise<FinderCatalog> {
  catalogRequest ??= get(catalogUrl(API_BASE_URL), request)
    .then(async (response) => {
      if (!response.ok) throw new Error('unavailable');
      return parseFinderCatalog(await response.json());
    })
    .catch((error) => {
      catalogRequest = null;
      throw error;
    });
  return catalogRequest;
}

/** A county's HUD limits. Kept for the session, so a program never causes a second fetch. */
export function loadHud(geoid: string, request: Request = fetch): Promise<HudIncomeLimits> {
  let pending = hudRequests.get(geoid);
  if (!pending) {
    pending = get(hudUrl(API_BASE_URL, geoid), request)
      .then(async (response) => {
        if (response.status === 404) throw new Error('No HUD income limits found for this county.');
        if (!response.ok) throw new Error('HUD income limits are temporarily unavailable. Please try again later.');
        return readHud(await response.json());
      })
      .catch((error) => {
        hudRequests.delete(geoid);
        throw error;
      });
    hudRequests.set(geoid, pending);
  }
  return pending;
}

/** A Florida Housing product's published limits for a county, optionally as of a reservation date. */
export async function loadProgramCap(county: string, program: ProgramId, asOf?: string, request: Request = fetch): Promise<ProgramCapView> {
  const response = await get(programCapUrl(API_BASE_URL, county, program, asOf), request);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || !Array.isArray(body.groups)) {
    throw new Error(typeof body?.error === 'string' ? body.error : 'Unable to load program limits.');
  }
  return body as ProgramCapView;
}

export async function loadHomePossible(
  by: { address: PropertyAddress } | { county: County },
  request: Request = fetch,
): Promise<HomePossibleResult> {
  let response: Response;
  try {
    response = await get(homePossibleUrl(API_BASE_URL, by), request);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'Failed to load HomeReady/Home Possible limit.');
  }
  if (!response.ok) throw new Error(friendlyHomePossibleError(await response.text().catch(() => '')));
  try {
    return readHomePossible(await response.json(), 'county' in by ? by.county : null);
  } catch (error) {
    throw new Error(friendlyHomePossibleError(error instanceof Error ? error.message : ''));
  }
}
