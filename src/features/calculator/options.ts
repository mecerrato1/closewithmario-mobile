// Several versions of the same estimate ("options" A, B, C…) kept on this device,
// and the side-by-side comparison of them. No React, so it can be tested.
import {
  LOAN_LABEL, LOAN_NAME, UPFRONT_FEE_NAME, downPercent, formatMoney, formatNumber,
  type CalculatorForm, type CalculatorResult,
} from './model';
import { readForm } from './storage';

/** The website's options table holds at most this many columns. */
export const MAX_OPTIONS = 7;
export const OPTIONS_KEY = '@mortgage_calculator_options_v1';

export type Option = { id: string; form: CalculatorForm };
export type OptionSet = { activeId: string; options: Option[] };
/** `updating` is set while a live quote that will change the closing costs is still on its way. */
export type Computed = {
  option: Option;
  form: CalculatorForm;
  result: CalculatorResult;
  updating?: boolean;
  /** The place is half chosen: closing costs mean nothing until this is picked. */
  missing?: 'county' | 'township';
};

/** What stands in for closing costs and cash to close while they cannot be trusted. */
export const notReady = ({ updating, missing }: Pick<Computed, 'updating' | 'missing'>) =>
  missing ? `Choose ${missing}` : updating ? UPDATING : null;

export const UPDATING = 'Updating…';

let counter = 0;
const newId = () => `o${Date.now().toString(36)}${(counter++).toString(36)}`;

export const letterOf = (index: number) => 'ABCDEFG'[index] ?? String(index + 1);

const priceLabel = (price: number) =>
  price >= 1_000_000
    ? `$${formatNumber(Math.round(price / 10_000) / 100)}M`
    : price >= 1_000
      ? `$${formatNumber(Math.round(price / 100) / 10)}k`
      : formatMoney(price);

/** Enough to tell options apart in a narrow chip: "$450k Conv". */
export const optionLabel = (form: CalculatorForm) => `${priceLabel(form.price)} ${LOAN_LABEL[form.loanType]}`;

export const singleOption = (form: CalculatorForm): OptionSet => {
  const id = newId();
  return { activeId: id, options: [{ id, form }] };
};

export const activeOption = (set: OptionSet) => set.options.find((option) => option.id === set.activeId) ?? set.options[0];

export const setActiveForm = (set: OptionSet, form: CalculatorForm): OptionSet => {
  const active = activeOption(set);
  return { ...set, options: set.options.map((option) => (option === active ? { ...option, form } : option)) };
};

/** A copy of the current option, placed last and made current. Nothing changes once the set is full. */
export function addOption(set: OptionSet): OptionSet {
  if (set.options.length >= MAX_OPTIONS) return set;
  const id = newId();
  return { activeId: id, options: [...set.options, { id, form: activeOption(set).form }] };
}

/** The last option is never removed. Removing the current one moves to its neighbor. */
export function removeOption(set: OptionSet, id: string): OptionSet {
  const index = set.options.findIndex((option) => option.id === id);
  if (index < 0 || set.options.length <= 1) return set;
  const options = set.options.filter((option) => option.id !== id);
  const activeId = set.activeId === id ? options[Math.min(index, options.length - 1)].id : set.activeId;
  return { activeId, options };
}

/** Saved options, or one option from what the single-estimate calculator last saved. */
export function readOptionSet(savedSet: string | null, savedForm: string | null, legacy: string | null): OptionSet {
  try {
    const parsed = JSON.parse(savedSet ?? 'null');
    if (parsed && Array.isArray(parsed.options)) {
      const options: Option[] = parsed.options
        .filter((item: unknown) => item && typeof item === 'object' && typeof (item as Option).id === 'string')
        .slice(0, MAX_OPTIONS)
        .map((item: Option) => ({ id: item.id, form: readForm(JSON.stringify(item.form ?? {}), null) }));
      if (options.length > 0) {
        return { activeId: options.some((option) => option.id === parsed.activeId) ? parsed.activeId : options[0].id, options };
      }
    }
  } catch {
    // Unreadable options fall through to the single saved estimate.
  }
  return singleOption(readForm(savedForm, legacy));
}

// ── Quick options ──────────────────────────────────────────────────────────
// The parsing and the tax step follow the website's quickScenarioOptions.ts.

const MIN_PRICE = 10_000;
const MAX_PRICE = 50_000_000;
const MIN_RATE = 0.5;
const MAX_RATE = 20;
/** Typed property taxes rise this much for each higher listed price. */
export const TAX_STEP_PCT = 5;

export type ListResult = { values: number[]; error: string | null };

const splitList = (text: string) =>
  text
    .replace(/,(?!(?<=\d,)\d{3}(?![\dkm]))/gi, ' ')
    .split(/[\s;/]+/)
    .map((token) => token.trim())
    .filter(Boolean);

const dedupe = (values: number[]) => values.filter((value, index) => values.indexOf(value) === index);

/** Sales prices: "425k", "$425,000", "1.2m", or a bare "425" meaning $425,000. */
export function parsePrices(text: string): ListResult {
  const values: number[] = [];
  for (const token of splitList(text)) {
    const match = /^\$?(\d+(?:,\d{3})*(?:\.\d+)?)(k|m)?$/i.exec(token);
    if (!match) return { values: [], error: `“${token}” is not a price. Use amounts like 425k, 450,000 or 1.2m.` };
    let value = Number(match[1].replace(/,/g, ''));
    const suffix = match[2]?.toLowerCase();
    if (suffix === 'k') value *= 1_000;
    else if (suffix === 'm') value *= 1_000_000;
    else if (value < MIN_PRICE) value *= 1_000;
    value = Math.round(value);
    if (!Number.isFinite(value) || value < MIN_PRICE || value > MAX_PRICE) {
      return { values: [], error: `“${token}” is outside the price range. Separate prices with a comma and space, like 425k, 450k.` };
    }
    values.push(value);
  }
  return { values: dedupe(values), error: null };
}

/** Note rates in percent: "6.875", "7%". */
export function parseRates(text: string): ListResult {
  const values: number[] = [];
  for (const token of splitList(text)) {
    const match = /^(\d+(?:\.\d+)?)%?$/.exec(token);
    const value = match ? Number(match[1]) : NaN;
    if (!Number.isFinite(value) || value < MIN_RATE || value > MAX_RATE) {
      return { values: [], error: `“${token}” is not a rate. Use rates like 6.875 or 7%.` };
    }
    values.push(Math.round(value * 1000) / 1000);
  }
  return { values: dedupe(values), error: null };
}

/**
 * One new option per price and rate, copied from the current option and added after
 * the existing ones. An empty list keeps the current price or rate. A typed property
 * tax stays with the lowest price and rises 5% for each higher one; an estimated tax
 * is simply re-estimated from each price.
 */
export function addQuickOptions(set: OptionSet, pricesText: string, ratesText: string): { set: OptionSet; error: string | null } {
  const prices = parsePrices(pricesText);
  if (prices.error) return { set, error: prices.error };
  const rates = parseRates(ratesText);
  if (rates.error) return { set, error: rates.error };
  if (prices.values.length === 0 && rates.values.length === 0) return { set, error: 'Enter at least one price or rate.' };

  const base = activeOption(set).form;
  const priceList: (number | null)[] = prices.values.length > 0 ? prices.values : [null];
  const rateList: (number | null)[] = rates.values.length > 0 ? rates.values : [null];
  const count = priceList.length * rateList.length;
  const room = MAX_OPTIONS - set.options.length;
  if (count > room) {
    return {
      set,
      error: room <= 0
        ? `You already have ${MAX_OPTIONS} options. Remove one first.`
        : `That makes ${count} new options and there is room for ${room}. Use fewer prices or rates.`,
    };
  }

  const ascending = [...prices.values].sort((a, b) => a - b);
  const taxFor = (price: number | null) =>
    price == null || base.annualTax == null
      ? base.annualTax
      : Math.round(base.annualTax * (1 + TAX_STEP_PCT / 100) ** ascending.indexOf(price) * 100) / 100;

  const added: Option[] = priceList.flatMap((price) => rateList.map((rate) => ({
    id: newId(),
    form: {
      ...base,
      ...(price != null ? { price, annualTax: taxFor(price) } : {}),
      ...(rate != null ? { customRate: rate } : {}),
      // A dollar down payment would be the wrong share of a different price.
      ...(price != null && base.downMode === 'dollar'
        ? { downMode: 'percent' as const, downValue: Math.round(downPercent(base) * 1000) / 1000 }
        : {}),
    },
  })));
  return { set: { activeId: added[0].id, options: [...set.options, ...added] }, error: null };
}

// ── Comparison ─────────────────────────────────────────────────────────────

export type CompareRow =
  | { kind: 'section'; title: string }
  | { kind: 'value'; label: string; values: string[]; strong?: boolean };

const money = (value: number) => formatMoney(value);
const credit = (value: number) => (value > 0 ? `-${money(value)}` : '—');
const orDash = (value: number) => (value > 0 ? money(value) : '—');

/** Every row the options differ on or a borrower asks about. Rows that are zero for every option are left out. */
export function compareRows(items: Computed[]): CompareRow[] {
  const value = (label: string, pick: (item: Computed) => string, strong?: boolean): CompareRow =>
    ({ kind: 'value', label, values: items.map(pick), strong });
  const any = (pick: (item: Computed) => number) => items.some((item) => pick(item) > 0.005);
  const rows: (CompareRow | false)[] = [
    { kind: 'section', title: 'LOAN' },
    value('Program', ({ form }) => LOAN_NAME[form.loanType]),
    value('Price', ({ form }) => money(form.price)),
    value('Down', ({ form, result }) => `${money(result.closingCosts.downPayment)} · ${formatNumber(Math.round(downPercent(form) * 100) / 100)}%`),
    value('Rate', ({ result }) => `${result.noteRate.toFixed(3)}%`),
    value('APR', ({ result }) => `${result.aprRate.toFixed(3)}%`),
    value('Term', ({ form }) => `${form.termYears} yr`),
    value('Loan', ({ result }) => money(result.effectiveLoan)),
    any(({ result }) => result.financedFee) && value('Financed fee', ({ result }) => orDash(result.financedFee)),

    { kind: 'section', title: 'EACH MONTH' },
    value('P&I', ({ result }) => money(result.monthlyPI)),
    value('Tax', ({ result }) => money(result.monthlyTax)),
    value('Insurance', ({ result }) => money(result.monthlyIns)),
    any(({ result }) => result.monthlyMI) && value('MI', ({ result }) => orDash(result.monthlyMI)),
    any(({ result }) => result.monthlyHoa) && value('HOA', ({ result }) => orDash(result.monthlyHoa)),
    any(({ result }) => result.dpaMonthlyPayment) && value('Assistance', ({ result }) => orDash(result.dpaMonthlyPayment)),
    value('Payment', ({ result }) => money(result.totalPayment), true),

    { kind: 'section', title: 'AT CLOSING' },
    value('Down payment', ({ result }) => money(result.closingCosts.downPayment)),
    value('Closing costs', (item) => notReady(item) ?? money(item.result.closingCosts.closingCostsTotal)),
    value('Prepaids', ({ result }) => money(result.closingCosts.prepaidsTotal)),
    any(({ result }) => result.closingCosts.discountPointsAmount) && value('Points', ({ result }) => orDash(result.closingCosts.discountPointsAmount)),
    any(({ result }) => result.closingCosts.dpaCredit) && value('Assistance', ({ result }) => credit(result.closingCosts.dpaCredit)),
    any(({ result }) => result.closingCosts.sellerCredit) && value('Seller credit', ({ result }) => credit(result.closingCosts.sellerCredit)),
    value('Cash to close', (item) => notReady(item) ?? money(item.result.closingCosts.cashToClose), true),
  ];
  return rows.filter((row): row is CompareRow => Boolean(row));
}

/** The message Copy and Text produce from the comparison. */
export function compareText(items: Computed[]): string {
  const blocks = items.map(({ form, result }, index) => {
    const programs = form.assistance.filter((_, i) => result.assistanceAmounts[i] > 0).map((item) => item.program);
    const feeName = UPFRONT_FEE_NAME[form.loanType];
    return [
      `Option ${letterOf(index)}: ${money(form.price)}, ${LOAN_NAME[form.loanType]}${programs.length ? ` + ${programs.join(', ')}` : ''}`,
      `• Down Payment: ${money(result.closingCosts.downPayment)} (${formatNumber(Math.round(downPercent(form) * 100) / 100)}%)`,
      `• Rate: ${result.noteRate.toFixed(3)}% | APR: ${result.aprRate.toFixed(3)}%`,
      `• Loan Amount: ${money(result.effectiveLoan)}${result.financedFee > 0 && feeName ? ` (includes ${feeName} ${money(result.financedFee)})` : ''}`,
      `• Monthly Payment: ${formatMoney(result.totalPayment, true)}`,
      `• Cash to Close: ${formatMoney(result.closingCosts.cashToClose, true)}`,
    ].join('\n');
  });
  return `Hi,

🏠 Here are ${items.length} mortgage options to compare:

${blocks.join('\n\n')}

⚠️ This is an illustration only and not a commitment to lend. Actual rates, payments, and costs may vary. Please contact me for a personalized quote.`;
}
