// What the Income Limits tool shows for a county, household size and DPA program.
// Every figure and rule comes from the website's shared helpers in
// src/lib/websiteMortgage; this file only arranges them for the phone. No React,
// so it can be tested.
import { FLORIDA_COUNTY_GEOGRAPHIES } from '../../lib/websiteMortgage/data/floridaCountyGeographies';
import type { CatalogProgram, FinderCatalog } from '../../lib/websiteMortgage/dpa/finder/catalog';
import type { HouseholdLimit, HudLookup } from '../../lib/websiteMortgage/dpa/finder/incomeLimit';
import {
  catalogCountyName, incomeToolGroups, incomeToolLimit, programHudTiers, type DerivedHudTiers,
} from '../../lib/websiteMortgage/dpa/finder/incomeToolPrograms';
import {
  FLORIDA_HOUSING_PROGRAM_IDS, buildProgramCapViewUrl, isFloridaHousingProgram, type ProgramId,
} from '../../lib/websiteMortgage/dpa/programCaps';
import {
  HUD_LIMIT_EFFECTIVE_DATES, hudToolTierAmounts, isHudIncomeLimits, type HudIncomeLimits, type HudToolTier,
} from '../../lib/websiteMortgage/lib/hudIncomeLimits';

export const ALL_PROGRAMS = '__all';
export const HUD_TIERS: HudToolTier[] = ['30', '50', '80', '120', '140'];
export const HOUSEHOLD_SIZES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const DEFAULT_HOUSEHOLD = 4;
export const HUD_SOURCE_URL = 'https://www.huduser.gov/portal/datasets/il.html';
export const NOT_AN_APPROVAL = 'These are published annual income limits, not a loan approval.';
export const NINE_PLUS_NOTE =
  "HUD publishes 30%, 50%, and 80%. For 9+ person households, 50% uses HUD's four-person family-size adjustment, 80%, 120%, and 140% are derived from the 50% line, and 30% should be verified with HUD.";

export type County = { name: string; geoid: string };

/** Florida's 67 counties by short name ("Miami-Dade"). The geoid is the HUD entity id. */
export const COUNTIES: County[] = FLORIDA_COUNTY_GEOGRAPHIES.map((county) => ({
  name: county.name.replace(/\s+County,\s*Florida$/i, ''),
  geoid: county.geoid,
}));

const countyKey = (value: string) => value
  .replace(/,\s*(?:Florida|FL)$/i, '')
  .replace(/\s+County$/i, '')
  .toLowerCase()
  .replace(/\bsaint\b/g, 'st')
  .replace(/[^a-z]/g, '');

/** A county from a lead's record, however it was typed: "Miami-Dade County, FL", "miami dade", "St Lucie". */
export function findCounty(input?: string | null): County | null {
  const key = countyKey(input ?? '');
  if (!key) return null;
  return COUNTIES.find((county) => countyKey(county.name) === key) ?? null;
}

// Used until the catalog has loaded; the catalog's own list replaces it.
const COMMON_COUNTIES = ['Miami-Dade', 'Broward', 'Palm Beach'];

/** The county list, with the website's most-used counties first. */
export function countyPicker(catalog: FinderCatalog | null): PickerGroup[] {
  const wanted = catalog?.priorityCounties?.length ? catalog.priorityCounties : COMMON_COUNTIES;
  const common = wanted.flatMap((name) => COUNTIES.filter((county) => county.name === name));
  const option = (county: County) => ({ id: county.geoid, label: county.name });
  if (!common.length) return [{ options: COUNTIES.map(option) }];
  return [
    { title: 'Common counties', options: common.map(option) },
    { title: 'All other counties', options: COUNTIES.filter((county) => !common.includes(county)).map(option) },
  ];
}

/** 10 stands for "10 or more", as on the website's list. */
export const householdLabel = (size: number) => (size >= 10 ? '10+' : String(size));

export function startingHousehold(size?: number | null) {
  return typeof size === 'number' && Number.isInteger(size) && size >= 1 ? Math.min(size, 10) : DEFAULT_HOUSEHOLD;
}

export function formatDollars(value?: number | null) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—';
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

export const monthly = (value?: number | null) =>
  (typeof value === 'number' && value > 0 ? `${formatDollars(Math.round(value / 12))}/mo` : '—/mo');

/** "May 1, 2026" from "2026-05-01", without the device's time zone moving the day. */
export function dateLabel(value: string) {
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function hudEffectiveLabel(year: number) {
  const effectiveOn = HUD_LIMIT_EFFECTIVE_DATES[year];
  return `HUD FY${year} limits · ${effectiveOn ? `Effective ${dateLabel(effectiveOn)}` : 'Effective date not verified'}`;
}

export type PickerGroup = { title?: string; options: { id: string; label: string }[] };

/**
 * The DPA program list for a county. Without the catalog only the Florida Housing
 * products are offered: their limits load from their own service.
 */
export function programPicker(catalog: FinderCatalog | null, county: County | null): PickerGroup[] {
  if (!county) return [];
  const name = catalog ? catalogCountyName(catalog, county.name) : null;
  const groups = catalog && name ? incomeToolGroups(catalog, name) : [];
  if (!groups.length) {
    return [{ title: 'Florida Housing', options: FLORIDA_HOUSING_PROGRAM_IDS.map((id) => ({ id, label: id })) }];
  }
  return [
    { options: [{ id: ALL_PROGRAMS, label: 'All programs in this county' }] },
    ...groups.map((group) => ({
      title: group.title,
      options: group.programs.map((program) => ({ id: program.id, label: program.label })),
    })),
  ];
}

/** One line for a program in the "All programs" list. */
export function limitSummary(program: CatalogProgram, limit: HouseholdLimit, hudLoading: boolean) {
  if (limit.status === 'pending') return hudLoading ? 'Loading HUD limits…' : 'HUD limits not loaded';
  if (limit.status === 'missing') return program.incomeKind === 'text' ? 'No income limit stated' : 'No per-size limit on file';
  return limit.amounts.map((amount) => formatDollars(amount.amount)).join(' / ');
}

/** What to say in place of amounts for a program that has none to show. */
export function noLimitText(program: CatalogProgram, limit: HouseholdLimit, hudLoading: boolean) {
  if (limit.status === 'pending') {
    return hudLoading ? 'Loading HUD income limits for this county…' : 'The HUD income limits for this county did not load.';
  }
  return program.incomeKind === 'text'
    ? 'No income limit is stated for this program. Confirm current overlays with the program.'
    : 'No per-household-size income limit is on file for this program. Confirm with the program guidelines.';
}

export type HudState = { status: 'idle' | 'loading' | 'error' | 'ready'; data?: HudIncomeLimits; error?: string };

export type HudCard = {
  /** 'folded' when the chosen program does not use HUD limits. */
  mode: 'plain' | 'used' | 'folded';
  /** HUD tiers to highlight; a program may name one the card does not show (100%). */
  highlighted: string[];
  /** "Used by HCD: 140% AMI" */
  usedBy?: string;
  /** "Not used by MIMA" */
  notUsedBy?: string;
};

export type ToolRow = { program: CatalogProgram; limit: HouseholdLimit; summary: string };

export type ToolView = {
  tiers: Record<HudToolTier, number | null>;
  /** 30% is not published for 9 or more people. */
  referToHud: boolean;
  groups: { id: string; title: string; rows: ToolRow[] }[];
  /** The chosen program when it is a local or lender program with its own panel. */
  selected: ToolRow | null;
  floridaHousing: ProgramId | null;
  showAll: boolean;
  hudCard: HudCard;
};

/** Everything on the HUD County tab, from what has loaded so far. */
export function toolView({ catalog, county, householdSize, hud, programId }: {
  catalog: FinderCatalog | null;
  county: County | null;
  householdSize: number;
  hud: HudState;
  programId: string;
}): ToolView {
  const rows = hud.status === 'ready' ? hud.data?.rows : undefined;
  const tiers = hudToolTierAmounts(rows, householdSize);
  // The county's HUD answer doubles as the lookup for local programs: their entity id is the county geoid.
  const lookup: HudLookup = !county ? {}
    : rows ? { [county.geoid]: { status: 'ready', rows } }
      : hud.status === 'loading' ? { [county.geoid]: { status: 'loading' } }
        : {};
  const derived: DerivedHudTiers = { '50': tiers['50'], '80': tiers['80'], '120': tiers['120'], '140': tiers['140'] };
  const catalogCounty = catalog && county ? catalogCountyName(catalog, county.name) : null;
  const hudLoading = hud.status === 'loading';
  const rowFor = (program: CatalogProgram): ToolRow => {
    const limit = catalog && catalogCounty
      ? incomeToolLimit(program, catalogCounty, householdSize, catalog, lookup, derived)
      : { status: 'missing' } as const;
    return { program, limit, summary: limitSummary(program, limit, hudLoading) };
  };
  const groups = catalog && catalogCounty
    ? incomeToolGroups(catalog, catalogCounty).map((group) => ({ id: group.id, title: group.title, rows: group.programs.map(rowFor) }))
    : [];

  const picked = Boolean(programId) && programId !== ALL_PROGRAMS;
  const program = picked ? groups.flatMap((group) => group.rows).find((row) => row.program.id === programId) ?? null : null;
  const floridaHousing = picked && isFloridaHousingProgram(programId) ? programId : null;
  const usedTiers = program ? programHudTiers(program.program) : null;
  const label = program?.program.label ?? (floridaHousing || 'this program');
  const hudCard: HudCard = !picked ? { mode: 'plain', highlighted: ['80'] }
    : usedTiers ? {
      mode: 'used',
      highlighted: usedTiers,
      usedBy: `Used by ${label}: ${usedTiers.map((tier) => `${tier}%`).join(', ')} AMI`,
    }
      : { mode: 'folded', highlighted: [], notUsedBy: `Not used by ${label}` };

  return {
    tiers,
    referToHud: householdSize > 8,
    groups,
    selected: floridaHousing ? null : program,
    floridaHousing,
    showAll: programId === ALL_PROGRAMS && groups.length > 0,
    hudCard,
  };
}

// ---- Requests. All public reference data on the website; nothing is sent about a borrower but a property address.

export const hudUrl = (base: string, geoid: string) => `${base}/api/hud/il?entityid=${encodeURIComponent(geoid)}`;
export const catalogUrl = (base: string) => `${base}/down-payment-assistance.data.json`;
/** Spaces go as %20: the website's own helper does the encoding. */
export const programCapUrl = (base: string, county: string, program: ProgramId, asOf?: string) =>
  `${base}${buildProgramCapViewUrl(county, program, asOf)}`;

export type PropertyAddress = { street: string; city: string; state: string; zip: string };

const query = (pairs: [string, string][]) => pairs.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');

export function homePossibleUrl(base: string, by: { address: PropertyAddress } | { county: County }) {
  if ('county' in by) return `${base}/api/eligibility/homepossible?${query([['county', by.county.geoid], ['income', '1']])}`;
  const { street, city, state, zip } = by.address;
  const pairs: [string, string][] = [['street', street.trim()], ['city', city.trim()], ['state', state.trim()], ['income', '1']];
  if (zip.trim()) pairs.push(['zip', zip.trim()]);
  return `${base}/api/eligibility/homepossible?${query(pairs)}`;
}

export function readHud(value: unknown): HudIncomeLimits {
  if (!isHudIncomeLimits(value)) throw new Error('HUD income limits are temporarily unavailable. Please try again later.');
  return value;
}

export type HomePossibleResult = {
  year: number;
  tractId?: string;
  countyName?: string;
  mfi: number | null;
  ami80: number;
  countyEstimate: boolean;
  tractCount?: number;
  range?: { min?: number; max?: number };
};

export function readHomePossible(value: unknown, county?: County | null): HomePossibleResult {
  const json = (value ?? {}) as Record<string, any>;
  const ami80 = Number(json.ami80);
  if (!Number.isFinite(ami80) || ami80 <= 0) throw new Error('Unexpected HomeReady/Home Possible response.');
  const mfi = Number(json.mfi);
  const tractCount = Number(json.tractCount);
  return {
    year: Number(json.year) || 2025,
    tractId: typeof json.tractId === 'string' ? json.tractId : undefined,
    countyName: county?.name ?? (typeof json.county?.name === 'string' ? json.county.name : undefined),
    mfi: Number.isFinite(mfi) && mfi > 0 ? mfi : null,
    ami80,
    countyEstimate: Boolean(json.countyEstimate),
    tractCount: Number.isFinite(tractCount) && tractCount > 0 ? tractCount : undefined,
    range: json.range && typeof json.range === 'object' ? json.range : undefined,
  };
}

export function homePossibleFootnote(result: HomePossibleResult) {
  if (!result.countyEstimate) return 'Exact address lookup resolves the property census tract. Use DU/LPA or agency tools for final eligibility.';
  const { min, max } = result.range ?? {};
  const spread = min && max && min !== max ? ` (${formatDollars(min)}-${formatDollars(max)})` : '';
  return `County estimate uses the highest 80% AMI found across ${result.tractCount || 'the'} county tracts${spread}. Use address lookup, DU/LPA, or agency tools for final eligibility.`;
}

export function friendlyHomePossibleError(message: string) {
  const lower = message.toLowerCase();
  if (lower.includes('no tract/county match') || lower.includes('no tract match') || lower.includes('geocode failed')) {
    return 'Could not find a census tract for that address. Check the street/city/ZIP, or use a real property address.';
  }
  if (lower.includes('income must be a positive number')) return 'Enter a valid income amount.';
  if (lower.includes('no ami80 found')) return 'No HomeReady/Home Possible AMI data was found for that tract or county.';
  return 'Failed to load HomeReady/Home Possible limit.';
}
