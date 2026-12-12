/** Public Florida Housing limits, served from reviewed, versioned PDF snapshots. */
export const FLORIDA_HOUSING_PROGRAM_IDS = [
  'FL Assist 10k Bond', 'FL Assist 10k TBA',
  'FL HLP 12,500 Bond', 'FL HLP 12,500 TBA',
  'Hometown Heroes Bond', 'Hometown Heroes TBA', 'FL Plus TBA 3% 4% 5%',
] as const;
export type ProgramId = typeof FLORIDA_HOUSING_PROGRAM_IDS[number];
export type ProgramBucket = '1_2' | '3_plus' | 'all_households' | '1_4' | '5_plus';
export type IncomeGroup = 'program' | 'targeted' | 'usda';
export type ProgramSource = {
  title: string;
  revisionDate: string;
  originalUrl: string;
  snapshotUrl: string;
  pdfPage: number;
  guidePage: number;
};
export type ProgramLimit = {
  value: number | null;
  sourceColumn: string;
  note?: string;
  effectiveOn?: string;
  version?: string;
  source?: ProgramSource;
};
export type CountyProgramMap = Record<string, Record<ProgramId, Partial<Record<ProgramBucket, ProgramLimit>>>>;
export type ProgramCapView = {
  county: string;
  program: ProgramId;
  version: string;
  effectiveOn: string;
  verifiedOn: string;
  source: ProgramSource;
  incomeBasis: string;
  groups: { id: IncomeGroup; title: string; limits: { key: string; label: string; value: number | null; warning?: string }[] }[];
  notes: string[];
};

export function isFloridaHousingProgram(value?: string | null): value is ProgramId {
  return FLORIDA_HOUSING_PROGRAM_IDS.some(program => program === value);
}

export function buildProgramCapViewUrl(county: string, program: ProgramId, asOf?: string): string {
  const query = new URLSearchParams({ county, program, view: 'program' });
  if (asOf) query.set('asOf', asOf);
  // The local API runtime preserves '+' in query values. Percent-encoded spaces
  // work with both that parser and standard URLSearchParams parsers.
  return `/api/fl-caps?${query.toString().replace(/\+/g, '%20')}`;
}

async function fetchJSON<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error('Florida Housing limits are temporarily unavailable.');
  return res.json() as Promise<T>;
}

// Do not keep unbounded browser caches across an effective-date change.
export function loadProgramCaps(): Promise<CountyProgramMap> {
  return fetchJSON('/api/fl-caps');
}
export function loadCountyCaps(countyName: string): Promise<CountyProgramMap[string]> {
  return fetchJSON(`/api/fl-caps?county=${encodeURIComponent(countyName)}`);
}
export async function getProgramCap(countyName: string, programId: ProgramId, bucket: ProgramBucket): Promise<ProgramLimit | undefined> {
  const county = await loadCountyCaps(countyName);
  const program = county[programId];
  return program?.all_households ?? program?.[bucket];
}
export function annualToMonthly(value?: number | null): number | null {
  return typeof value === 'number' ? Math.round(value / 12) : null;
}
