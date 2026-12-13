export type MortgageType = 'FHA' | 'VA' | 'Conventional' | 'USDA';
export type ProgramStructure = 'grant' | 'forgivable-loan' | 'deferred-loan' | 'amortizing-loan' | 'mixed-loan';
export type FirstTimeFact = 'required' | 'not-required';

export type CatalogColumn = { key: string; label: string; group: string; groupTitle: string };
export type CatalogLimitRow = { pdfPage?: number; guidePage?: number; values: Array<number | null>; warnings?: Record<string, string> };
export type HudCeiling = { tier: '50' | '80' | '100' | '120' | '140'; label: string; detail?: string };
export type IncomeBand = { label: string; amount: number };
export type CatalogSource = { title: string; revisionDate: string; originalUrl: string; snapshotUrl: string };

export type CatalogProgram = {
  id: string;
  label: string;
  counties: string[];
  place: 'county' | 'state' | 'lender';
  structure: ProgramStructure;
  mortgageTypes?: MortgageType[];
  structureLabel: string;
  assistance: string;
  assistanceDetail?: string;
  summary: string;
  qualifies: string[];
  terms?: string[];
  contributionNote?: string;
  callout?: { label?: string; text: string };
  alsoListed?: string[];
  incomeKind: 'florida-housing' | 'hud' | 'county-household' | 'text';
  incomeBasis?: string;
  incomeNotes?: string[];
  incomeText?: string;
  incomeBox?: { label: string; amount: number };
  incomeLimits?: Record<string, IncomeBand[]>;
  hudEntityId?: string;
  hudCeilings?: HudCeiling[];
  chartGroups?: Array<{ amount: string; title?: string; detail: string; ceilingTier: '80' | '140'; floorTier?: '80' }>;
  bands?: Array<{ tier: HudCeiling['tier']; label: string }>;
  tiers?: Array<{ assistance: string; ami: string }>;
  incomeSource?: { label: string; url: string };
  sources?: Array<{ label: string; url: string }>;
  sourceId?: string;
  updatedOn?: string | null;
  updatedLabel?: string;
  updatedDetail?: string;
};

export type FinderCatalog = {
  counties: string[];
  priorityCounties: string[];
  programs: CatalogProgram[];
  sources?: Record<string, CatalogSource>;
  floridaHousing?: { version: string; effectiveOn: string; verifiedOn: string };
  limitTables: Record<string, { columns: CatalogColumn[] }>;
  limits: Record<string, Record<string, CatalogLimitRow>>;
  browardCities?: Array<{ name: string; assistance: number; amiLimitPct?: number; maxSalesPrice?: number }>;
  browardDefaults?: { amiLimitPct?: number; maxSalesPrice?: number };
};

const STRUCTURES = new Set(['grant', 'forgivable-loan', 'deferred-loan', 'amortizing-loan', 'mixed-loan']);

function isProgram(value: unknown): value is CatalogProgram {
  if (!value || typeof value !== 'object') return false;
  const program = value as CatalogProgram;
  return typeof program.id === 'string' && typeof program.label === 'string'
    && Array.isArray(program.counties) && program.counties.every(county => typeof county === 'string')
    && (program.place === 'county' || program.place === 'state' || program.place === 'lender')
    && STRUCTURES.has(program.structure) && typeof program.assistance === 'string'
    && typeof program.summary === 'string' && Array.isArray(program.qualifies);
}

export function parseFinderCatalog(value: unknown): FinderCatalog {
  if (!value || typeof value !== 'object') throw new Error('Down payment catalog is unavailable.');
  const data = value as FinderCatalog;
  if (!Array.isArray(data.counties) || !Array.isArray(data.programs) || !data.programs.every(isProgram)) {
    throw new Error('Down payment catalog is unavailable.');
  }
  return data;
}

export function programsForCounty(catalog: FinderCatalog, county: string) {
  return catalog.programs.filter(program => program.counties.includes('*') || program.counties.includes(county));
}

function factText(program: CatalogProgram) {
  return [program.summary, ...program.qualifies, ...(program.terms || []), program.assistanceDetail || ''].join(' ');
}

export function firstTimeFact(program: CatalogProgram): FirstTimeFact | null {
  const text = factText(program);
  if (/not limited to first-time/i.test(text)) return 'not-required';
  if (/first-time (?:homebuyer|buyer) required|IRS first-time buyer|first-time (?:homebuyer|buyer): no home owned/i.test(text)) return 'required';
  return null;
}

export function firstMortgages(program: CatalogProgram): MortgageType[] | null {
  const text = factText(program);
  if (/conventional only/i.test(text)) return ['Conventional'];
  if (/FHA\s*\/\s*VA\s*\/\s*USDA\s*\/\s*Conventional/i.test(text)) return ['FHA', 'VA', 'USDA', 'Conventional'];
  return program.mortgageTypes?.length ? program.mortgageTypes : null;
}

export function isForgivable(program: CatalogProgram) {
  return program.structure === 'forgivable-loan' || /forgiven/i.test(factText(program));
}

export function isGrant(program: CatalogProgram) {
  return program.structure === 'grant';
}

/** Preserve the catalog's full forgiveness sentence, including any conditions or yearly schedule. */
export function forgivenessDetail(program: CatalogProgram): string | null {
  if (!isForgivable(program)) return null;
  return program.terms?.find(term => /^forgiven\b/i.test(term.trim()) && /\byears?\b/i.test(term))
    ?? 'Forgiveness period not on file; confirm with your loan officer.';
}

const FLORIDA_DEFERRED_PROGRAMS = new Set([
  'FL Assist 10k Bond', 'FL Assist 10k TBA', 'Hometown Heroes Bond', 'Hometown Heroes TBA',
]);
const FLORIDA_HLP_PROGRAMS = new Set(['FL HLP 12,500 Bond', 'FL HLP 12,500 TBA']);

export function repaymentDetail(program: CatalogProgram): string | null {
  if (FLORIDA_DEFERRED_PROGRAMS.has(program.id)) {
    return 'No monthly payments. Full balance remains due upon sale, transfer, refinance, payoff, or non-occupancy.';
  }
  if (FLORIDA_HLP_PROGRAMS.has(program.id)) {
    return '$53 monthly payment. Remaining balance is due upon sale, transfer, refinance, payoff, or non-occupancy.';
  }
  return forgivenessDetail(program);
}

export function repaymentLabel(program: CatalogProgram) {
  if (FLORIDA_DEFERRED_PROGRAMS.has(program.id)) return 'Deferred — not forgiven';
  if (FLORIDA_HLP_PROGRAMS.has(program.id)) return 'Repayable — not forgiven';
  if (isGrant(program) && isForgivable(program)) return 'Forgivable grant';
  if (isGrant(program)) return 'Grant';
  if (program.structure === 'forgivable-loan') return 'Forgivable';
  if (program.structure === 'deferred-loan') return 'Deferred';
  if (program.structure === 'amortizing-loan') return 'Repayable';
  return 'Mixed loan';
}

export function mortgageLabel(program: CatalogProgram) {
  const types = firstMortgages(program);
  if (!types) return 'First mortgage not on file';
  if (types.length === 1) return `${types[0]} only`;
  return `Pairs with ${types.join(', ')}`;
}

export function firstTimeLabel(program: CatalogProgram) {
  const fact = firstTimeFact(program);
  if (fact === 'required') return 'First-time buyer required';
  if (fact === 'not-required') return 'Not limited to first-time buyers';
  return 'First-time rule not on file';
}


// Editorial guidance supplied by the business; this is not a live funding balance.
const GENERALLY_FUNDED_PROGRAMS = new Set([
  'PHCD', 'MDEAT HAP', 'RWorld Closing Cost Grant',
  'FL Assist 10k Bond', 'FL Assist 10k TBA', 'FL HLP 12,500 Bond', 'FL HLP 12,500 TBA',
  'Hometown Heroes Bond', 'Hometown Heroes TBA', 'FL Plus TBA 3% 4% 5%',
]);

export function fundingAvailability(program: CatalogProgram) {
  const checkRequired = !GENERALLY_FUNDED_PROGRAMS.has(program.id);
  return {
    checkRequired,
    label: checkRequired ? 'Confirm funding before you plan on this assistance.' : 'Funding generally available',
    detail: checkRequired
      ? 'Your loan officer needs to check current availability.'
      : 'Your loan officer will confirm availability and eligibility.',
  };
}
