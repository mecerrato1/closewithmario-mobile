import { programsForCounty, type CatalogProgram, type FinderCatalog, type HudCeiling } from './catalog';
import { householdLimit, type HouseholdLimit, type HudLookup } from './incomeLimit';

/** HUD tiers the CRM income tool derives for households of 9 or more. */
export type DerivedHudTiers = Partial<Record<'50' | '80' | '100' | '120' | '140', number | null>>;

export type IncomeToolGroup = { id: 'county' | 'state' | 'lender'; title: string; programs: CatalogProgram[] };

const GROUP_TITLES: Record<IncomeToolGroup['id'], string> = {
  county: 'Local programs',
  state: 'Florida Housing',
  lender: 'Lender programs',
};

/** Match a CRM county label such as "Miami-Dade County, Florida" to the catalog's county name. */
export function catalogCountyName(catalog: FinderCatalog, countyInput: string): string | null {
  const key = countyInput.trim().replace(/,\s*(?:Florida|FL)$/i, '').replace(/\s+County$/i, '').trim().toLowerCase();
  if (!key) return null;
  return catalog.counties.find(name => name.toLowerCase() === key) ?? null;
}

/** Every catalog program offered in the county, grouped local → statewide → lender. */
export function incomeToolGroups(catalog: FinderCatalog, county: string): IncomeToolGroup[] {
  const programs = programsForCounty(catalog, county);
  return (['county', 'state', 'lender'] as const).flatMap(id => {
    const matches = programs.filter(program => program.place === id);
    return matches.length ? [{ id, title: GROUP_TITLES[id], programs: matches }] : [];
  });
}

/** HUD AMI tiers a program's income limit uses, or null when its limit does not come from HUD. */
export function programHudTiers(program: CatalogProgram): HudCeiling['tier'][] | null {
  if (program.incomeKind !== 'hud') return null;
  const tiers = program.hudCeilings?.length
    ? program.hudCeilings.map(ceiling => ceiling.tier)
    : (program.chartGroups || []).map(group => group.ceilingTier);
  return tiers.length ? [...new Set(tiers)] : null;
}

/**
 * Published limit for one program and household size. Sizes 1–8 use the finder's shared lookup.
 * Larger households reuse the "N+" or all-household band, and HUD-based programs use the tool's
 * derived 9+ tiers so the program rows match the HUD cards above them.
 */
export function incomeToolLimit(
  program: CatalogProgram,
  county: string,
  householdSize: number,
  catalog: FinderCatalog,
  hud: HudLookup,
  derivedHudTiers: DerivedHudTiers = {},
): HouseholdLimit {
  if (!Number.isInteger(householdSize) || householdSize < 1) return { status: 'missing' };
  if (householdSize <= 8) return householdLimit(program, county, householdSize, catalog, hud);
  if (program.incomeKind !== 'hud') return householdLimit(program, county, 8, catalog, hud);

  const state = hud[program.hudEntityId || ''];
  if (!state || state.status === 'loading') return { status: 'pending' };
  if (state.status !== 'ready') return { status: 'missing' };
  const ceilings = program.hudCeilings?.length ? program.hudCeilings : (program.chartGroups || []).map(group => ({
    tier: group.ceilingTier,
    label: `${group.amount} assistance`,
    detail: group.detail,
  }));
  if (!ceilings.length) return { status: 'missing' };
  const amounts = ceilings.map(ceiling => ({
    amount: derivedHudTiers[ceiling.tier] ?? NaN,
    label: ceiling.detail ? `${ceiling.label} · ${ceiling.detail}` : ceiling.label,
    key: `hud-${householdSize}-${ceiling.tier}`,
  }));
  if (amounts.some(amount => !Number.isFinite(amount.amount) || amount.amount <= 0)) return { status: 'missing' };
  return { status: 'amount', amounts };
}
