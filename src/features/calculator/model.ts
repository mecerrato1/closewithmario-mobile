// What the calculator screen asks for, and how those answers are handed to the
// website's Scenario Builder math. No React, so it can be tested.
import { computeScenario, type ComputeScenarioInputs, type ComputeScenarioResult } from '../../lib/websiteMortgage/lib/mortgage/computeScenario';
import {
  CITY_OF_MIAMI_FTHB_BEDROOM_LIMITS,
  getAvailableDpaPrograms,
  getDpaAssistanceOptions,
  getDpaPriceLimitWarning,
  getMinBuyerContributionAmount,
  getSalesPriceDerivedDpaAmount,
  getStrictestDpaAdjustmentProgram,
  type DpaProgram,
  type ExternalStateClosingCosts,
} from '../../lib/websiteMortgage/lib/mortgage/closingCostCalculator';
import { getHometownHeroesLimitNote } from '../../lib/websiteMortgage/dpa/programs';
import browardHpa from '../../lib/websiteMortgage/data/broward-hpa.json';

export type LoanType = 'Conventional' | 'FHA' | 'VA' | 'USDA' | 'DSCR' | 'Jumbo';
export type VaUsage = 'firstUse' | 'subsequentUse' | 'exempt';
export type ProgramName = Exclude<DpaProgram, ''>;

/** The website's order and minimums. */
export const LOAN_TYPES: LoanType[] = ['Conventional', 'FHA', 'VA', 'USDA', 'DSCR', 'Jumbo'];
export const MIN_DOWN: Record<LoanType, number> = { Conventional: 3, FHA: 3.5, VA: 0, USDA: 0, DSCR: 20, Jumbo: 0 };
/** Short enough for six to share one row. The website also shows DSCR as Non-QM. */
export const LOAN_LABEL: Record<LoanType, string> = {
  Conventional: 'Conv', FHA: 'FHA', VA: 'VA', USDA: 'USDA', DSCR: 'Non-QM', Jumbo: 'Jumbo',
};
export const LOAN_NAME: Record<LoanType, string> = {
  Conventional: 'Conventional', FHA: 'FHA', VA: 'VA', USDA: 'USDA', DSCR: 'Non-QM', Jumbo: 'Jumbo',
};
export const TERMS = [30, 20, 15];
/** USDA Guaranteed loans are 30-year fixed only. */
export const termsFor = (loanType: LoanType) => (loanType === 'USDA' ? [30] : TERMS);
/** What the financed (or cash-paid) upfront fee is called for each loan type. */
export const UPFRONT_FEE_NAME: Partial<Record<LoanType, string>> = {
  FHA: 'UFMIP', VA: 'VA funding fee', USDA: 'USDA guarantee fee',
};

export const CREDIT_BANDS = [
  '760+', '740-759', '720-739', '700-719', '680-699', '660-679', '640-659', '620-639', 'Below 620',
] as const;
export type CreditBand = (typeof CREDIT_BANDS)[number];

export const VA_USAGE_LABEL: Record<VaUsage, string> = {
  firstUse: 'First use',
  subsequentUse: 'Subsequent use',
  exempt: 'Exempt (disabled veteran)',
};

export const BROWARD_CITIES = Object.entries(browardHpa.cities).map(([city, data]) => ({
  city,
  amount: (data as { assistance: number }).assistance,
}));

/** One assistance program. Dollar amounts are worked out from these on every run. */
export type Assistance = {
  program: ProgramName;
  /** Which of the program's amounts, when it offers more than one. */
  option: number;
  /** Broward County HPA only. */
  city?: string;
  /** Custom program only. */
  amount?: number;
  monthlyPayment?: number;
  minContributionPct?: number;
};

export type CalculatorForm = {
  price: number;
  loanType: LoanType;
  downMode: 'percent' | 'dollar';
  downValue: number;
  termYears: number;
  creditBand: CreditBand;
  /** Two-letter state of the property. */
  state: string;
  /** A Florida county by its short name; elsewhere as the website names it: "Lee County, Georgia". Empty until picked. */
  county: string;
  /** City or township the live quote is priced for, where a county has more than one. */
  township: string | null;
  /** Null estimates it from the price. */
  annualTax: number | null;
  annualIns: number;
  monthlyHoa: number;
  /** Null uses today's rate for the loan type. */
  customRate: number | null;
  vaUsage: VaUsage;
  /** USDA only: the 1% guarantee fee is paid at closing instead of added to the loan. */
  usdaFeeCash: boolean;
  sellerCreditType: 'percentage' | 'dollar';
  sellerCredit: number;
  discountPoints: number;
  buyerPaysSellerTransfer: boolean;
  /** At most two, as on the website. */
  assistance: Assistance[];
};

export const DEFAULT_FORM: CalculatorForm = {
  price: 450000,
  loanType: 'Conventional',
  downMode: 'percent',
  downValue: 3,
  termYears: 30,
  creditBand: '740-759',
  state: 'FL',
  county: 'Broward',
  township: null,
  annualTax: null,
  annualIns: 2400,
  monthlyHoa: 0,
  customRate: null,
  vaUsage: 'firstUse',
  usdaFeeCash: false,
  sellerCreditType: 'percentage',
  sellerCredit: 0,
  discountPoints: 0,
  buyerPaysSellerTransfer: false,
  assistance: [],
};

/** The website's estimate when it has a price but no tax figure. */
export const TAX_ESTIMATE_PCT = 1.5;

export const yearlyTax = (form: CalculatorForm) =>
  form.annualTax ?? Math.round((form.price * TAX_ESTIMATE_PCT) / 100);

export const creditScoreOf = (band: CreditBand) => (band === 'Below 620' ? 619 : parseInt(band, 10));

export const bandOf = (score: number): CreditBand =>
  CREDIT_BANDS.find((band) => score >= creditScoreOf(band)) ?? 'Below 620';

/** A saved scenario's exact score is kept while it still falls in the chosen range. */
export const creditScoreFor = (band: CreditBand, saved?: number | null) =>
  saved != null && Number.isFinite(saved) && bandOf(saved) === band ? saved : creditScoreOf(band);

export function downPercent(form: CalculatorForm): number {
  if (form.downMode === 'percent') return form.downValue;
  return form.price > 0 ? (form.downValue / form.price) * 100 : 0;
}

export function downDollars(form: CalculatorForm): number {
  return form.downMode === 'dollar' ? form.downValue : (form.price * form.downValue) / 100;
}

/** Keeps the down payment between the loan type's minimum and the price. */
export function clampDown(form: CalculatorForm): CalculatorForm {
  const percent = downPercent(form);
  const min = MIN_DOWN[form.loanType];
  if (form.price > 0 && percent < min - 1e-9) {
    return { ...form, downValue: form.downMode === 'percent' ? min : (form.price * min) / 100 };
  }
  if (form.price > 0 && percent > 100) {
    return { ...form, downValue: form.downMode === 'percent' ? 100 : form.price };
  }
  return form;
}

/** A new loan type starts at its minimum down payment and today's rate. */
export function withLoanType(form: CalculatorForm, loanType: LoanType): CalculatorForm {
  if (loanType === form.loanType) return form;
  return {
    ...form,
    loanType,
    downMode: 'percent',
    downValue: MIN_DOWN[loanType],
    customRate: null,
    termYears: termsFor(loanType).includes(form.termYears) ? form.termYears : 30,
  };
}

/** The listed programs are Florida's. Elsewhere only an amount typed by hand is offered. */
export function programsForCounty(county: string, state = 'FL'): ProgramName[] {
  return state === 'FL' ? (getAvailableDpaPrograms(county) as ProgramName[]) : ['Custom DPA Amount'];
}

export function withCounty(form: CalculatorForm, county: string): CalculatorForm {
  const offered = programsForCounty(county, form.state);
  return {
    ...form,
    county,
    township: county === form.county ? form.township : null,
    assistance: form.assistance.filter((item) => offered.includes(item.program)),
  };
}

/** A new state starts without a county, except Florida, which starts in Broward. */
export function withState(form: CalculatorForm, state: string): CalculatorForm {
  if (state === form.state) return form;
  return withCounty({ ...form, state, township: null }, state === 'FL' ? DEFAULT_FORM.county : '');
}

/**
 * What a saved lead scenario holds that this screen does not ask about (flood
 * insurance, a buydown, custom fees, the property's state). It is priced in, and
 * the screen's own answers go on top.
 */
export type ScenarioBase = Partial<ComputeScenarioInputs>;

/** The part of the website's calculator state this screen owns. */
export function ownedCalculatorState(form: CalculatorForm, funded: { item: Assistance; amount: number }[]) {
  const [first, second] = funded;
  return {
    vaLoanUsage: form.vaUsage,
    ...(form.loanType === 'USDA' ? { usda: { upfrontFeePayment: form.usdaFeeCash ? 'cash' as const : 'financed' as const } } : {}),
    sellerCredit: form.sellerCredit,
    sellerCreditType: form.sellerCreditType,
    discountPoints: form.discountPoints,
    buyerPaysSellerTransfer: form.buyerPaysSellerTransfer,
    useDpa: Boolean(first),
    dpaProgram: first?.item.program ?? '',
    dpaAmount: first?.amount ?? 0,
    customDpaMonthlyPayment: first?.item.monthlyPayment ?? 0,
    selectedBrowardCity: first?.item.city,
    useSecondDpa: Boolean(second),
    secondDpaProgram: second?.item.program ?? '',
    secondDpaAmount: second?.amount ?? 0,
    secondCustomDpaMonthlyPayment: second?.item.monthlyPayment ?? 0,
    selectedSecondBrowardCity: second?.item.city,
    customMinContributionPct: customMinimumPct(form),
  };
}

function scenario(
  form: CalculatorForm,
  noteRatePct: number,
  funded: { item: Assistance; amount: number }[],
  base: ScenarioBase = {},
  quote?: ExternalStateClosingCosts | null,
) {
  const owned = ownedCalculatorState(form, funded);
  return computeScenario({
    ...base,
    loanType: form.loanType,
    salesPrice: form.price,
    downPaymentPct: downPercent(form),
    noteRatePct,
    termYears: form.termYears,
    creditScore: creditScoreFor(form.creditBand, base.creditScore),
    annualTax: yearlyTax(form),
    annualIns: form.annualIns,
    monthlyHoa: form.monthlyHoa,
    county: form.county,
    state: form.state,
    calculatorState: {
      ...base.calculatorState,
      // A live quote replaces a saved one. The math ignores either unless it fits these numbers.
      ...(quote !== undefined ? { externalStateCosts: quote } : {}),
      ...owned,
      // A saved scenario keeps its own USDA settings; only the fee choice is asked here.
      ...(owned.usda ? { usda: { ...base.calculatorState?.usda, ...owned.usda } } : {}),
    },
    ...(owned.usda ? { usda: { ...base.usda, ...owned.usda } } : {}),
  } as ComputeScenarioInputs);
}

const customMinimumPct = (form: CalculatorForm) =>
  form.assistance.find((item) => item.program === 'Custom DPA Amount')?.minContributionPct ?? 0;

/** The dollar choices a program offers for this loan. Empty for city and custom programs. */
export function amountOptions(program: ProgramName, baseLoan: number, price: number): { label: string; amount: number }[] {
  return getDpaAssistanceOptions(program, baseLoan, price).map((amount) => {
    const bedrooms = program === 'City of Miami FTHB'
      ? CITY_OF_MIAMI_FTHB_BEDROOM_LIMITS.find((limit) => limit.amount === amount)?.label
      : undefined;
    const money = formatMoney(amount);
    return { amount, label: bedrooms ? `${bedrooms}, up to ${money}` : money };
  });
}

export function assistanceAmount(item: Assistance, baseLoan: number, price: number): number {
  if (item.program === 'Custom DPA Amount') return item.amount ?? 0;
  if (item.program === 'Broward County HPA') return BROWARD_CITIES.find((c) => c.city === item.city)?.amount ?? 0;
  const derived = getSalesPriceDerivedDpaAmount(item.program, price);
  if (derived != null) return derived;
  const options = getDpaAssistanceOptions(item.program, baseLoan, price);
  return options[item.option] ?? options[0] ?? 0;
}

export type CalculatorResult = ComputeScenarioResult & {
  /** Dollar amount of each entry in form.assistance, in order. */
  assistanceAmounts: number[];
  /** Plain-language notes about what the assistance rules did. */
  notes: string[];
};

export function runCalculator(
  form: CalculatorForm,
  noteRatePct: number,
  base?: ScenarioBase,
  /** A live quote for title and government charges. Leave out to use whatever the base holds. */
  quote?: ExternalStateClosingCosts | null,
): CalculatorResult {
  const plain = scenario(form, noteRatePct, [], base, quote);
  const assistanceAmounts = form.assistance.map((item) => assistanceAmount(item, plain.baseLoan, form.price));
  const funded = form.assistance
    .map((item, index) => ({ item, amount: assistanceAmounts[index] }))
    .filter((entry) => entry.amount > 0);
  if (funded.length === 0) return { ...plain, assistanceAmounts, notes: usdaNotes(plain) };

  const result = scenario(form, noteRatePct, funded, base, quote);
  const notes: string[] = [];
  if (result.effectiveLoan < result.baseLoan - 1) {
    notes.push(`Program rules lowered the loan from ${formatMoney(result.baseLoan)} to ${formatMoney(result.effectiveLoan)}.`);
  }
  const strictest = getStrictestDpaAdjustmentProgram(funded[0].item.program, funded[1]?.item.program ?? '');
  const minimum = getMinBuyerContributionAmount(strictest, form.price, customMinimumPct(form));
  if (minimum > 0) notes.push(`Minimum from the buyer for ${strictest}: ${formatMoney(minimum)}.`);
  for (const { item } of funded) {
    const warning = getDpaPriceLimitWarning(item.program, form.price);
    if (warning) notes.push(warning);
    if (item.program.startsWith('Hometown Heroes')) {
      const limit = getHometownHeroesLimitNote(plain.baseLoan);
      if (limit) notes.push(limit);
    }
  }
  if (result.cltv > 105.005) notes.push(`CLTV is ${result.cltv.toFixed(2)}%, over the 105% maximum.`);
  return { ...result, assistanceAmounts, notes: [...notes, ...usdaNotes(result)] };
}

/** What the website's USDA checks say about this loan: problems first, then reminders. */
const usdaNotes = (result: ComputeScenarioResult) => [...(result.usdaErrors ?? []), ...(result.usdaReviewMessages ?? [])];

export function formatMoney(value: number, cents = false): string {
  const [whole, fraction] = Math.abs(value).toFixed(cents ? 2 : 0).split('.');
  const sign = value < 0 && Number(`${whole}.${fraction ?? 0}`) !== 0 ? '-' : '';
  return `${sign}$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction ? `.${fraction}` : ''}`;
}

/** Up to three decimals, without trailing zeros: 3, 3.5, 4.444. */
export const formatNumber = (value: number) => String(Math.round(value * 1000) / 1000);

/** One key of the number pad applied to what has been typed so far. */
export function pressKey(typed: string, key: string, decimals: number): string {
  if (key === 'delete') return typed.slice(0, -1);
  if (key === '.') {
    if (decimals === 0 || typed.includes('.')) return typed;
    return `${typed || '0'}.`;
  }
  const next = typed === '0' ? key : typed + key;
  const [whole, fraction = ''] = next.split('.');
  if (whole.length > 9 || fraction.length > decimals) return typed;
  return next;
}

/** Closing-cost lines that add up to the closing-cost total. */
/** The quote service names tax lines in camel case ("MansionTax"); shown as words ("Mansion tax"), as on the website. */
export function tidyTaxName(name: string): string {
  const words = name.trim().replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return words ? words.charAt(0).toUpperCase() + words.slice(1).toLowerCase() : name;
}

export type CostLine = { label: string; amount: number; /** The amount came from the live quote. */ live?: boolean };

export function closingCostLines(result: ComputeScenarioResult, fees: Record<string, number>, state = 'FL'): [string, number][] {
  return closingCostDetail(result, fees, state).map(({ label, amount }) => [label, amount]);
}

/** The closing-cost lines, each marked when a live quote supplied it. */
export function closingCostDetail(result: ComputeScenarioResult, fees: Record<string, number>, state = 'FL'): CostLine[] {
  const c = result.closingCosts;
  const quoted = c.formulaStatus === 'quoted';
  const agentLive = c.quotedTitleAgentFees !== undefined;
  const recordingLive = c.quotedRecordingFees !== undefined;
  // A live quote brings its own title agent and recording charges, to the cent.
  // Each charge by the name the quote gave it, when the names account for the whole amount.
  const quotedLines = (items: { name: string; amount: number }[] | undefined, total: number, label: string): [string, number][] => {
    const named = (items ?? []).filter((item) => item.amount > 0);
    const sum = named.reduce((all, item) => all + item.amount, 0);
    return named.length > 0 && Math.abs(sum - total) < 0.01 ? named.map((item) => [item.name.trim() || label, item.amount]) : [[label, total]];
  };
  const agent: [string, number][] = c.quotedTitleAgentFees !== undefined
    ? quotedLines(c.quotedTitleAgentFeeItems, c.quotedTitleAgentFees, 'Title agent fees (quoted)')
    : [['Title closing', fees.titleClosingFee], ['Title search', fees.titleSearchFee], ['Endorsements', fees.endorsements]];
  const recording: [string, number][] = c.quotedRecordingFees !== undefined
    ? quotedLines(c.quotedRecordingFeeItems, c.quotedRecordingFees, 'Recording (quoted)')
    : [['Recording', fees.recordingFee]];
  const florida = state === 'FL';
  const taxLines = (named: { name: string; amount: number }[] | undefined, single: [string, number]): [string, number][] =>
    named?.length ? named.map((item) => [tidyTaxName(item.name), item.amount]) : [single];
  const mark = (lines: [string, number][], live: boolean): CostLine[] => lines.map(([label, amount]) => ({ label, amount, live }));
  const lines: CostLine[] = [
    ...mark([
    ['Underwriting', fees.underwritingFee],
    ['Processing', fees.processingFee],
    ['Appraisal', fees.appraisalFee],
    ['Tax service', fees.taxServiceFee],
    ['Flood certificate', fees.floodCertFee],
    ['Credit report', fees.creditReportFee],
    ['Realtor fee', fees.realtorFee],
    ['Buffer', fees.bufferFee],
    ['Survey', fees.surveyFee],
    ], false),
    ...mark(agent, agentLive),
    ...mark(recording, recordingLive),
    ...mark([
    ["Lender's title", c.lendersTitle],
    ["Owner's title", c.ownersTitleBuyerSide],
    // A live quote that named its taxes shows each by name; the lists add up to the totals.
    ...taxLines(c.quotedMortgageTaxItems, [florida ? 'Intangible tax' : 'Mortgage tax', c.intangibleTax]),
    ...taxLines(c.quotedTransferTaxItems, [florida ? 'Doc stamps / deed tax' : 'Transfer tax', c.deedTax]),
    ], quoted),
    ...mark([
    ['Assistance program fee', c.dpaProgramFee],
    ['USDA guarantee fee', c.usdaCashGuaranteeFee ?? 0],
    ['USDA technology fee', c.usdaTechnologyFee ?? 0],
    ], false),
  ];
  return lines.filter(({ amount }) => amount > 0);
}
