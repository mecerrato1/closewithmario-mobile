/** Normalized public HUD data shared by the income tool and DPA forms. */
export type HudIncomeLimits = {
  areaName: string;
  year: number;
  mfi: number;
  rows: Record<'30' | '50' | '80', number[]>;
};

export const HUD_LIMIT_EFFECTIVE_DATES: Readonly<Record<number, string>> = {
  2023: '2023-05-15',
  2024: '2024-04-01',
  2025: '2025-04-01',
  2026: '2026-05-01',
};

/** Household sizes 1–8. 50% and 80% are published. 100%, 120%, and 140% match the income limits tool: round(50% × 2), round(50% × 2.4), and round(50% × 2.8). */
export function hudTierAmount(rows: HudIncomeLimits['rows'], tier: '50' | '80' | '100' | '120' | '140', index: number): number {
  const fifty = rows['50'][index];
  if (tier === '50') return fifty;
  if (tier === '80') return rows['80'][index];
  if (tier === '100') return Math.round(fifty * 2);
  if (tier === '120') return Math.round(fifty * 2.4);
  return Math.round(fifty * 2.8);
}

export type HudToolTier = '30' | '50' | '80' | '120' | '140';

function hudHouseholdValue(row: number[] | undefined, householdSize: number, deriveAboveEight = true): number | null {
  if (!row?.length || householdSize < 1) return null;
  const index = householdSize - 1;
  if (index < row.length) return row[index] ?? null;
  if (!deriveAboveEight) return null;
  const fourPersonLimit = row[3];
  if (!Number.isFinite(fourPersonLimit)) return null;
  // HUD family-size adjustment: 9 people = 140% of the four-person limit, plus 8 points per extra person.
  return Math.round(fourPersonLimit * (1.32 + (householdSize - 8) * 0.08));
}

/**
 * Income limits tool tiers for any household size. Sizes 1–8 use the published rows (120% and 140% are
 * round(50% × 2.4) and round(50% × 2.8)). For 9+, 50% uses HUD's four-person family-size adjustment,
 * 80% is round(50% × 1.6), and 30% is null because it must be verified with HUD.
 */
export function hudToolTierAmounts(
  rows: Partial<HudIncomeLimits['rows']> | null | undefined,
  householdSize: number,
): Record<HudToolTier, number | null> {
  const fifty = hudHouseholdValue(rows?.['50'], householdSize);
  return {
    '30': hudHouseholdValue(rows?.['30'], householdSize, false),
    '50': fifty,
    '80': householdSize > 8 && fifty ? Math.round(fifty * 1.6) : hudHouseholdValue(rows?.['80'], householdSize),
    '120': fifty ? Math.round(fifty * 2.4) : null,
    '140': fifty ? Math.round(fifty * 2.8) : null,
  };
}

/** Whole-dollar HUD amount printed as currency with cents, matching the MDEAT chart. */
export function formatHudChartDollars(dollars: number): string {
  const cents = Math.round(dollars) * 100;
  const whole = Math.floor(Math.abs(cents) / 100);
  const remainder = Math.abs(cents) % 100;
  return `$${whole.toLocaleString('en-US')}.${String(remainder).padStart(2, '0')}`;
}

/**
 * MDEAT chart bands from the FY 2026 income-limits PDF.
 * Very low is up to the 50% ceiling. Each later band starts one cent above the previous ceiling.
 */
export function mdeatChartRange(
  rows: HudIncomeLimits['rows'],
  tiers: readonly ('50' | '80' | '100' | '140')[],
  householdIndex: number,
  bandIndex: number,
): string | null {
  const amount = hudTierAmount(rows, tiers[bandIndex], householdIndex);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (bandIndex === 0) return `Up to ${formatHudChartDollars(amount)}`;
  const previous = hudTierAmount(rows, tiers[bandIndex - 1], householdIndex);
  if (!Number.isFinite(previous) || previous <= 0) return null;
  const startCents = Math.round(previous) * 100 + 1;
  const startWhole = Math.floor(startCents / 100);
  const startRemainder = startCents % 100;
  return `$${startWhole.toLocaleString('en-US')}.${String(startRemainder).padStart(2, '0')} to ${formatHudChartDollars(amount)}`;
}

/** One income ceiling per MDEAT assistance amount. $28,000 ends at 80% AMI. $14,000 runs from that ceiling through 140% AMI. */
export function mdeatGroupRange(
  rows: HudIncomeLimits['rows'],
  ceilingTier: '80' | '140',
  householdIndex: number,
  floorTier?: '80',
): string | null {
  const amount = hudTierAmount(rows, ceilingTier, householdIndex);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (!floorTier) return `Up to ${formatHudChartDollars(amount)}`;
  const previous = hudTierAmount(rows, floorTier, householdIndex);
  if (!Number.isFinite(previous) || previous <= 0) return null;
  const startCents = Math.round(previous) * 100 + 1;
  const startWhole = Math.floor(startCents / 100);
  const startRemainder = startCents % 100;
  return `$${startWhole.toLocaleString('en-US')}.${String(startRemainder).padStart(2, '0')} to ${formatHudChartDollars(amount)}`;
}

export function isHudIncomeLimits(value: unknown): value is HudIncomeLimits {
  if (!value || typeof value !== 'object') return false;
  const data = value as HudIncomeLimits;
  return typeof data.areaName === 'string' && Number.isInteger(data.year) && data.year >= 2000
    && data.year <= new Date().getUTCFullYear() && Number.isFinite(data.mfi) && data.mfi > 0
    && Boolean(data.rows) && (['30', '50', '80'] as const).every(tier => Array.isArray(data.rows[tier])
      && data.rows[tier].length === 8 && data.rows[tier].every(n => typeof n === 'number' && Number.isFinite(n) && n > 0));
}
