import type { HudIncomeLimits } from '../../lib/hudIncomeLimits';
import { hudTierAmount } from '../../lib/hudIncomeLimits';
import type { CatalogProgram, FinderCatalog } from './catalog';

export type LimitAmount = { amount: number; label: string; key: string };
export type HouseholdLimit =
  | { status: 'amount'; amounts: LimitAmount[] }
  | { status: 'missing' }
  | { status: 'pending' };

export type HudLookup = Record<string, { status: 'loading' | 'error' | 'ready'; rows?: HudIncomeLimits['rows'] }>;

function labelSpan(label: string) {
  const text = label.toLowerCase().replace(/–/g, '-');
  if (/all household/.test(text)) return 8;
  const range = text.match(/(\d+)\s*-\s*(\d+)/);
  if (range) return Number(range[2]) - Number(range[1]) + 1;
  const plus = text.match(/(\d+)\s*\+/);
  if (plus) return 9 - Number(plus[1]);
  if (/^\d+(?:\s+(?:persons?|people))?$/.test(text.trim())) return 1;
  return 8;
}

function bandFor(label: string, householdSize: number) {
  const text = label.toLowerCase().replace(/–/g, '-');
  if (/all household/.test(text)) return { start: 1, end: 8 };
  const range = text.match(/(\d+)\s*-\s*(\d+)/);
  if (range) {
    const start = Number(range[1]);
    const end = Number(range[2]);
    return householdSize >= start && householdSize <= end ? { start, end } : null;
  }
  const plus = text.match(/(\d+)\s*\+/);
  if (plus) {
    const start = Number(plus[1]);
    return householdSize >= start ? { start, end: 8 } : null;
  }
  const exact = text.trim().match(/^(\d+)(?:\s+(?:persons?|people))?$/);
  if (exact) {
    const size = Number(exact[1]);
    return householdSize === size ? { start: size, end: size } : null;
  }
  return null;
}

function narrowest(options: LimitAmount[]) {
  return [...options].sort((left, right) => labelSpan(left.label) - labelSpan(right.label))[0] || null;
}

export function householdLimit(program: CatalogProgram, county: string, householdSize: number, catalog: FinderCatalog, hud: HudLookup): HouseholdLimit {
  if (!Number.isInteger(householdSize) || householdSize < 1 || householdSize > 8) return { status: 'missing' };
  if (program.incomeKind === 'text') {
    if (typeof program.incomeBox?.amount === 'number') {
      return { status: 'amount', amounts: [{ amount: program.incomeBox.amount, label: program.incomeBox.label, key: 'flat' }] };
    }
    return { status: 'missing' };
  }
  if (program.incomeKind === 'county-household') {
    const rows = program.incomeLimits?.[county] || [];
    const matches = rows.flatMap(row => {
      if (!bandFor(row.label, householdSize) || typeof row.amount !== 'number') return [];
      return [{ amount: row.amount, label: row.label, key: row.label }];
    });
    const chosen = narrowest(matches);
    return chosen ? { status: 'amount', amounts: [chosen] } : { status: 'missing' };
  }
  if (program.incomeKind === 'florida-housing') {
    const table = catalog.limitTables?.[program.id];
    const row = catalog.limits?.[county]?.[program.id];
    if (!table || !row) return { status: 'missing' };
    const matches: LimitAmount[] = [];
    let missingCell = false;
    for (const [index, column] of table.columns.entries()) {
      if (column.group !== 'program' || !bandFor(column.label, householdSize)) continue;
      const amount = row.values[index];
      if (typeof amount !== 'number') { missingCell = true; continue; }
      matches.push({ amount, label: column.label, key: column.key });
    }
    if (missingCell) return { status: 'missing' };
    const chosen = narrowest(matches);
    return chosen ? { status: 'amount', amounts: [chosen] } : { status: 'missing' };
  }
  const entityId = program.hudEntityId || '';
  const state = hud[entityId];
  if (!state || state.status === 'loading') return { status: 'pending' };
  if (state.status !== 'ready' || !state.rows) return { status: 'missing' };
  const ceilings = program.hudCeilings?.length ? program.hudCeilings : (program.chartGroups || []).map(group => ({
    tier: group.ceilingTier,
    label: `${group.amount} assistance`,
    detail: group.detail,
  }));
  if (!ceilings.length) return { status: 'missing' };
  const index = householdSize - 1;
  const amounts = ceilings.map(ceiling => ({
    amount: hudTierAmount(state.rows as HudIncomeLimits['rows'], ceiling.tier, index),
    label: ceiling.detail ? `${ceiling.label} · ${ceiling.detail}` : ceiling.label,
    key: `hud-${householdSize}-${ceiling.tier}`,
  }));
  if (amounts.some(amount => !Number.isFinite(amount.amount) || amount.amount <= 0)) return { status: 'missing' };
  return { status: 'amount', amounts };
}

export function formatDollars(amount: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);
}

export function limitLead(program: CatalogProgram, county: string, householdSize: number | null, income: number | null, catalog: FinderCatalog, hud: HudLookup) {
  if (!householdSize) return null;
  const limit = householdLimit(program, county, householdSize, catalog, hud);
  const household = `Household of ${householdSize === 8 ? '8+' : householdSize}`;
  if (limit.status === 'pending') return `${household}: checking the published income limit.`;
  if (limit.status === 'missing') return `${household}: No per-size limit on file — your loan officer will confirm.`;
  const amounts = [...limit.amounts].sort((left, right) => left.amount - right.amount);
  const listed = amounts.map(amount => `${amount.label} ${formatDollars(amount.amount)}`).join(' · ');
  const low = amounts[0].amount;
  const high = amounts[amounts.length - 1].amount;
  if (income == null) return `${household}: income limit ${amounts.length === 1 ? formatDollars(low) : listed}.`;
  const buyer = `Your buyer: ${formatDollars(income)}`;
  if (income < low) return `${household}: income limit ${amounts.length === 1 ? formatDollars(low) : listed} · ${buyer} · ${formatDollars(low - income)} under.`;
  if (income > high) return `${household}: income limit ${amounts.length === 1 ? formatDollars(high) : listed} · ${buyer} · ${formatDollars(income - high)} over.`;
  if (low === high || income === low) return `${household}: income limit ${amounts.length === 1 ? formatDollars(low) : listed} · ${buyer} · at the published limit.`;
  return `${household}: income limit ${listed} · ${buyer} · between the published ceilings.`;
}

export function incomeSummary(program: CatalogProgram, county: string, householdSize: number | null, catalog: FinderCatalog, hud: HudLookup) {
  if (householdSize) {
    const limit = householdLimit(program, county, householdSize, catalog, hud);
    if (limit.status === 'pending') return 'Checking HUD income limits';
    if (limit.status === 'missing') return 'No per-size limit on file';
    if (limit.amounts.length === 1) return formatDollars(limit.amounts[0].amount);
    return limit.amounts.map(amount => formatDollars(amount.amount)).join(' – ');
  }
  if (program.incomeKind === 'text') return typeof program.incomeBox?.amount === 'number' ? formatDollars(program.incomeBox.amount) : 'No income limit on file';
  if (program.incomeKind === 'hud') return 'HUD income limits by household size';
  return 'Limits vary by household size';
}
