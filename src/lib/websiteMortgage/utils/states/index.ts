// src/utils/states/index.ts
//
// Factory + exports for state-specific closing-cost models.
// Source: ported from Loandock/mloengine (frontend/app/src/models/geoState).
// Only states with real manual formulas were ported — CA/IL/NY were
// placeholders relying on LodeStar API and were intentionally skipped.
//
// FL keeps its existing legacy class (with `buyerPaysOwnersTitle` and a
// 4-arg getDeedTax signature) — it predates this folder reorg and is
// consumed directly by closingCostCalculator.ts. Use `getStateModel('FL')`
// only when the GeoState-style 3-arg signature is needed.

import { GeoState } from './GeoState';
import { AZ } from './AZ';
import { CO } from './CO';
import { GA } from './GA';
import { KS } from './KS';
import { KY } from './KY';
import { MA } from './MA';
import { MD } from './MD';
import { NC } from './NC';
import { NJ } from './NJ';
import { NV } from './NV';
import { OH } from './OH';
import { SC } from './SC';
import { TN } from './TN';
import { TX } from './TX';
import { UT } from './UT';
import { WV } from './WV';

export { GeoState, AZ, CO, GA, KS, KY, MA, MD, NC, NJ, NV, OH, SC, TN, TX, UT, WV };
export { FL } from './FL';

/**
 * States supported via manual formulas (excluding FL which uses its
 * own legacy class).
 */
export const SUPPORTED_GEO_STATES = [
  'AZ', 'CO', 'GA', 'KS', 'KY', 'MA', 'MD', 'NC',
  'NJ', 'NV', 'OH', 'SC', 'TN', 'TX', 'UT', 'WV',
] as const;

export type SupportedGeoState = typeof SUPPORTED_GEO_STATES[number];

/**
 * Returns a GeoState instance for the given state code. Throws for
 * unsupported states so callers can fall back to FL or surface a
 * "not supported" message.
 */
export function getStateModel(state: string, county = ''): GeoState {
  switch (state) {
    case 'AZ': return new AZ();
    case 'CO': return new CO();
    case 'GA': return new GA();
    case 'KS': return new KS();
    case 'KY': return new KY();
    case 'MA': return new MA();
    case 'MD': return new MD(county);
    case 'NC': return new NC();
    case 'NJ': return new NJ();
    case 'NV': return new NV();
    case 'OH': return new OH(county);
    case 'SC': return new SC();
    case 'TN': return new TN(county);
    case 'TX': return new TX();
    case 'UT': return new UT();
    case 'WV': return new WV();
    default:
      throw new Error(`State "${state}" not supported by manual closing-cost formulas`);
  }
}

/**
 * Safe variant: returns null instead of throwing.
 */
export function tryGetStateModel(state: string, county = ''): GeoState | null {
  try {
    return getStateModel(state, county);
  } catch {
    return null;
  }
}

export function isStateSupported(state: string): state is SupportedGeoState {
  return (SUPPORTED_GEO_STATES as readonly string[]).includes(state);
}
