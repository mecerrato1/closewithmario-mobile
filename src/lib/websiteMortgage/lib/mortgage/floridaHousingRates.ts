import type { ProgramId } from '../../dpa/programCaps';

export const FLORIDA_HOUSING_RATE_SOURCE = 'https://www.ehousingplus.com/homeownership/florida-housing-finance-corporation/program-highlights/';

const programGroups = {
  'FL Assist 10k Bond': 'standard-bond',
  'FL HLP 12,500 Bond': 'standard-bond',
  'FL Assist 10k TBA': 'standard-tba',
  'FL HLP 12,500 TBA': 'standard-tba',
  'Hometown Heroes Bond': 'heroes-bond',
  'Hometown Heroes TBA': 'heroes-tba',
  'FL Plus TBA 3% 4% 5%': 'plus-tba',
} as const satisfies Record<ProgramId, string>;

export type RateProgram = (typeof programGroups)[ProgramId];
export type Offering = 'government' | 'fannie' | 'freddie';
export type AmiTier = 'all' | 'up-to-80' | 'over-80';
export type AssistanceTier = 0 | 3 | 4 | 5;
export type RateKey = `${RateProgram}:${Offering}:${AmiTier}:${AssistanceTier}`;
export type FloridaHousingRateSheet = { publishedOn: string; rates: Record<RateKey, number | null> };
export type FloridaHousingRateSnapshot = FloridaHousingRateSheet & { checkedAt?: string };

export const PLUS_PROGRAM: ProgramId = 'FL Plus TBA 3% 4% 5%';
export const PLUS_TIERS = [3, 4, 5] as const;
const amiTiers = ['up-to-80', 'over-80'] as const;

export function rateKey(program: RateProgram, offering: Offering, ami: AmiTier, assistance: AssistanceTier): RateKey {
  return `${program}:${offering}:${ami}:${assistance}`;
}

export const EXPECTED_RATE_KEYS: readonly RateKey[] = [
  ...(['standard-bond', 'heroes-bond'] as const).flatMap(program =>
    (['government', 'fannie', 'freddie'] as const).map(offering => rateKey(program, offering, 'all', 0))),
  ...(['standard-tba', 'heroes-tba'] as const).flatMap(program => [
    rateKey(program, 'government', 'all', 0),
    ...amiTiers.map(ami => rateKey(program, 'freddie', ami, 0)),
  ]),
  ...amiTiers.flatMap(ami => PLUS_TIERS.map(tier => rateKey('plus-tba', 'freddie', ami, tier))),
];

export function getFloridaHousingRateProgram(program: string | null | undefined): RateProgram | null {
  return program && Object.prototype.hasOwnProperty.call(programGroups, program) ? programGroups[program as ProgramId] : null;
}

export function getFloridaHousingOfferings(program: RateProgram, loanType: string): readonly Offering[] {
  if (loanType === 'Conventional') {
    return program.endsWith('-bond') ? ['fannie', 'freddie'] : ['freddie'];
  }
  return program !== 'plus-tba' && ['FHA', 'USDA', 'VA'].includes(loanType) ? ['government'] : [];
}

export function needsFloridaHousingAmi(program: RateProgram, offering: Offering): boolean {
  return program.endsWith('-tba') && offering === 'freddie';
}

export function getPlusAssistanceTier(amount: number | null | undefined, loanAmount: number) {
  if (!amount || loanAmount <= 0) return null;
  const matching = PLUS_TIERS.filter(tier => Math.round(loanAmount * (tier / 100)) === amount);
  return matching.length === 1 ? matching[0] : null;
}

const easternDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function floridaHousingDate(now = new Date()): string {
  const parts = easternDateFormatter.formatToParts(now);
  return ['year', 'month', 'day'].map(part => parts.find(item => item.type === part)?.value).join('-');
}

export function isCurrentFloridaHousingRateSheet(sheet: FloridaHousingRateSheet, now = new Date()): boolean {
  return sheet.publishedOn === floridaHousingDate(now);
}
