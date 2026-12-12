// The Florida Housing first-mortgage rate on a saved purchase scenario, as the
// website's Scenario Builder works it out (useScenarioFloridaHousingRate.ts there).
// Which offerings a scenario can use comes from the website's shared rules
// (floridaHousingRates.ts); this file only says what to show and what to save.
// No React, so it can be tested.
import {
  EXPECTED_RATE_KEYS, getFloridaHousingOfferings, getFloridaHousingRateProgram, getPlusAssistanceTier,
  isCurrentFloridaHousingRateSheet, needsFloridaHousingAmi, rateKey,
  type AmiTier, type AssistanceTier, type FloridaHousingRateSnapshot, type Offering, type RateKey, type RateProgram,
} from '../../lib/websiteMortgage/lib/mortgage/floridaHousingRates';
import { dpaProgramLabel } from '../../lib/websiteMortgage/lib/dpaProgramLabel';

export type { FloridaHousingRateSnapshot, RateKey };

/** The DPA part of the website's calculator state. */
export type ScenarioDpa = {
  useDpa?: unknown;
  dpaProgram?: unknown;
  dpaAmount?: unknown;
  useSecondDpa?: unknown;
  secondDpaProgram?: unknown;
  secondDpaAmount?: unknown;
};

/** Saved at scenarioData.calculatorState.floridaHousingRate, in the website's shape. */
export type FloridaHousingRateRecord = { offering: RateKey; rate: number; publishedOn?: string };

export type RateOption = { value: RateKey; offering: Offering; ami: AmiTier };

export type RateChoice = {
  value: RateKey;
  /** Product, AMI tier and assistance tier, as one line. */
  label: string;
  product: string;
  /** AMI and assistance tiers, empty for government loans without assistance tiers. */
  tiers: string;
  rate: number | null;
  disabled: boolean;
};

/** The website's names, so a choice reads the same in the app and on the website. */
export const PROGRAM_LABELS: Record<RateProgram, string> = {
  'standard-bond': 'Standard Bond',
  'standard-tba': 'Standard TBA',
  'heroes-bond': 'Hometown Heroes Program - Bond',
  'heroes-tba': 'Hometown Heroes Program - TBA',
  'plus-tba': 'Plus TBA',
};
const OFFERING_LABELS: Record<Offering, string> = {
  government: 'FHA, USDA-RD, VA',
  fannie: 'Fannie Mae (HFA Preferred)',
  freddie: 'Freddie Mac (HFA Advantage)',
};
const AMI_LABELS: Record<AmiTier, string> = {
  all: '≤ 80% AMI or Over 80% AMI',
  'up-to-80': '≤ 80% AMI',
  'over-80': 'Over 80% AMI',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const amount = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const programName = (value: unknown) => (typeof value === 'string' ? value : null);

/** A real calendar date written as YYYY-MM-DD, or nothing. */
export function readPublicationDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : undefined;
}

/** The rate API's answer, or null unless every expected offering has a plausible rate or none. */
export function parseFloridaHousingRateSnapshot(data: unknown): FloridaHousingRateSnapshot | null {
  if (!isRecord(data) || !readPublicationDate(data.publishedOn) || !isRecord(data.rates)) return null;
  if (data.checkedAt !== undefined && (typeof data.checkedAt !== 'string' || !Number.isFinite(Date.parse(data.checkedAt)))) return null;
  const rates = data.rates;
  const complete = EXPECTED_RATE_KEYS.every((key) => {
    const rate = rates[key];
    return rate === null || (typeof rate === 'number' && Number.isFinite(rate) && rate >= 0.5 && rate <= 25);
  });
  return complete ? (data as FloridaHousingRateSnapshot) : null;
}

/** The sheet to keep: a check that finishes late never replaces a newer one. */
export function newerSheet(
  current: FloridaHousingRateSnapshot | undefined, incoming: FloridaHousingRateSnapshot,
): FloridaHousingRateSnapshot {
  if (!current) return incoming;
  const olderCheck = Boolean(current.checkedAt)
    && (!incoming.checkedAt || Date.parse(current.checkedAt!) > Date.parse(incoming.checkedAt));
  return olderCheck || current.publishedOn > incoming.publishedOn ? current : incoming;
}

export const rateOf = (sheet: FloridaHousingRateSnapshot, key: RateKey): number | null => {
  const rate = sheet.rates[key];
  return typeof rate === 'number' ? rate : null;
};

export type RateContext = {
  program: RateProgram | null;
  /** Two Florida Housing programs at once: no single first-mortgage rate applies. */
  conflicting: boolean;
  assistance: AssistanceTier | null;
  options: RateOption[];
  /** Changes whenever the offerings that could apply change. */
  key: string;
};

/**
 * The offerings a scenario could be priced on: a 30-year fixed Florida purchase,
 * not interest-only, with one Florida Housing program, on a loan type it offers.
 * FL Plus also needs its 3%, 4% or 5% assistance to match the loan amount exactly.
 */
export function floridaHousingRateContext(input: {
  scenario: string;
  dpa: ScenarioDpa | null;
  propertyState: string;
  termYears: number;
  interestOnly: boolean;
  loanType: string;
  /** The base loan amount, which FL Plus assistance is a percentage of. */
  loanAmount: number;
}): RateContext {
  const { scenario, dpa, propertyState, termYears, interestOnly, loanType, loanAmount } = input;
  const useDpa = dpa?.useDpa === true;
  const primary = useDpa ? getFloridaHousingRateProgram(programName(dpa?.dpaProgram)) : null;
  const secondary = useDpa && dpa?.useSecondDpa === true ? getFloridaHousingRateProgram(programName(dpa?.secondDpaProgram)) : null;
  const program = primary ?? secondary;
  const conflicting = Boolean(primary && secondary);
  const eligible = !conflicting && propertyState === 'FL' && termYears === 30 && !interestOnly;
  const offerings = eligible && program ? getFloridaHousingOfferings(program, loanType) : [];
  const assistance = program === 'plus-tba'
    ? getPlusAssistanceTier(amount(primary ? dpa?.dpaAmount : dpa?.secondDpaAmount), loanAmount)
    : 0;
  const options: RateOption[] = program && assistance !== null
    ? offerings.flatMap((offering) => {
        const tiers: AmiTier[] = needsFloridaHousingAmi(program, offering) ? ['up-to-80', 'over-80'] : ['all'];
        return tiers.map((ami) => ({ value: rateKey(program, offering, ami, assistance), offering, ami }));
      })
    : [];
  return {
    program,
    conflicting,
    assistance,
    options,
    key: `${scenario}:${program}:${loanType}:${assistance}:${options.map((option) => option.value).join(',')}`,
  };
}

/**
 * The offering and date of the rate on screen. Only when a saved or just-applied
 * offering is one this scenario can still use and its rate is the rate entered:
 * an offering is never guessed from a rate that happens to match.
 */
export function rateSourceOf(options: RateOption[], source: unknown, enteredRate: number | null): FloridaHousingRateRecord | null {
  if (!isRecord(source) || enteredRate === null || source.rate !== enteredRate) return null;
  const option = options.find((item) => item.value === source.offering);
  if (!option) return null;
  const publishedOn = readPublicationDate(source.publishedOn);
  return { offering: option.value, rate: enteredRate, ...(publishedOn ? { publishedOn } : {}) };
}

/** Each offering with its product, AMI and assistance tier, and published rate. */
export function rateChoices(context: RateContext, sheet: FloridaHousingRateSnapshot): RateChoice[] {
  return context.options.map(({ value, offering, ami }) => {
    const rate = rateOf(sheet, value);
    const tiers: string[] = [];
    if (offering !== 'government') tiers.push(AMI_LABELS[ami]);
    if (context.assistance) tiers.push(`${context.assistance}% DPA`);
    const product = OFFERING_LABELS[offering];
    return { value, label: [product, ...tiers].join(' · '), product, tiers: tiers.join(' · '), rate, disabled: rate === null };
  });
}

export type CheckOutcome =
  | { kind: 'apply'; offering: RateKey; rate: number; publishedOn: string }
  | { kind: 'choose' }
  | { kind: 'unavailable' }
  | { kind: 'older' };

/**
 * What a rate check does with the sheet it got back: apply the rate of the one
 * offering that applies, ask which one, or keep the rate entered and say why.
 */
export function decideCheck(input: {
  options: RateOption[];
  /** The offering already chosen for this scenario, if any. */
  selectedKey: RateKey | undefined;
  rateSource: FloridaHousingRateRecord | null;
  sheet: FloridaHousingRateSnapshot | undefined;
}): CheckOutcome {
  const { options, selectedKey, rateSource, sheet } = input;
  if (!sheet || options.every((option) => rateOf(sheet, option.value) === null)) return { kind: 'unavailable' };
  if (rateSource?.publishedOn && rateSource.publishedOn > sheet.publishedOn) return { kind: 'older' };
  const match = options.length === 1 ? options[0] : options.find((option) => option.value === selectedKey);
  const rate = match ? rateOf(sheet, match.value) : null;
  if (match && rate !== null) return { kind: 'apply', offering: match.value, rate, publishedOn: sheet.publishedOn };
  return { kind: 'choose' };
}

export const isCurrentSheet = (sheet: FloridaHousingRateSnapshot, now?: Date) => isCurrentFloridaHousingRateSheet(sheet, now);

/** "Dec 11", with the year when it is not this year. */
export function formatPublicationDate(value: string, now = new Date()): string {
  const date = new Date(`${value}T00:00:00Z`);
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][date.getUTCMonth()];
  const day = `${month} ${date.getUTCDate()}`;
  return date.getUTCFullYear() === now.getUTCFullYear() ? day : `${day}, ${date.getUTCFullYear()}`;
}

/** true, or "true" as some older records hold it, as the website reads it. */
const isOn = (value: unknown) => value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true');

/** Display names of the DPA programs turned on in a calculator state, primary first. */
export function activeDpaProgramNames(state: unknown): string[] {
  if (!isRecord(state) || !isOn(state.useDpa)) return [];
  const names: string[] = [];
  const add = (value: unknown) => {
    const name = typeof value === 'string' ? value.trim() : '';
    if (name) names.push(dpaProgramLabel(name));
  };
  add(state.dpaProgram);
  if (isOn(state.useSecondDpa)) add(state.secondDpaProgram);
  return names;
}
