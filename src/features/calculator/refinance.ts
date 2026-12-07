// Opening a lead's saved refinance in the app and saving it back. The math and the
// record are the website's (refinanceScenarioCalculator.ts, refinanceRecord.ts), so a
// refinance saved here is the record the website's Scenario Builder would save.
// No React, so it can be tested.
import {
  computeRefinanceScenario, type RefinanceScenarioResult, type RefinanceType,
} from '../../lib/websiteMortgage/lib/mortgage/refinanceScenarioCalculator';
import {
  buildRefinanceComputeInputs, buildRefinanceScenarioRecord, getDefaultRefinanceInputs, getRefinanceInputsFromRecord,
  getRefinanceScenarioFeatures,
  type RefinanceScenarioRecord, type RefinanceScenarioRecordInputs, type RefinanceScenarioRecordLead,
} from '../../lib/websiteMortgage/lib/mortgage/refinanceRecord';
import type { ExternalStateClosingCosts } from '../../lib/websiteMortgage/lib/mortgage/closingCostCalculator';
import { planRefinanceQuote } from '../../lib/websiteMortgage/lib/closing-costs/refinanceQuote';
import { resolveRefinanceCustomLoan } from '../../lib/websiteMortgage/lib/mortgage/refinanceCustomLoan';
import {
  LOAN_TYPES, UPFRONT_FEE_NAME, bandOf, closingCostLines, creditScoreFor, formatMoney,
  type CreditBand, type LoanType, type VaUsage,
} from './model';
import { isStateCode } from './places';
import type { Section } from './sections';

type Part = Record<string, unknown>;
export type RefiRecord = { scenarioData?: Part | null; borrowerInputs?: Part | null; qualificationState?: Part | null; resultSnapshot?: Part | null };
type Groups = Required<RefinanceScenarioRecordInputs>;

const part = (value: unknown): Part => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Part) : {});
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const stored = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** USDA refinances have their own rules and settings, so they are left to the website. */
export const REFI_LOAN_TYPES: LoanType[] = LOAN_TYPES.filter((type) => type !== 'USDA');

export const REFI_TYPE_LABEL: Record<RefinanceType, string> = {
  rateAndTerm: 'Rate and term',
  cashout: 'Cash-out, maximum',
  specificAmount: 'Cash-out, set amount',
  customLoanAmount: 'Set loan amount',
};
export const REFI_TYPES = Object.keys(REFI_TYPE_LABEL) as RefinanceType[];

/** Taxes and insurance start at these shares of the value, as on the website. */
const TAX_PCT = 1.5;
const INS_PCT = 0.5;

export type RefiForm = {
  refinanceType: RefinanceType;
  loanType: LoanType;
  propertyValue: number;
  balance: number;
  currentPayment: number;
  /** The cash wanted, for a cash-out of a set amount. */
  cashOut: number;
  /** The loan amount, when it is set directly. */
  customAmount: number;
  /** Null uses today's rate. */
  customRate: number | null;
  termYears: number;
  creditBand: CreditBand;
  points: number;
  state: string;
  county: string;
  /** Null until typed here: the saved figure, or an estimate that follows the value. */
  annualTax: number | null;
  annualIns: number | null;
  monthlyHoa: number;
  vaUsage: VaUsage;
};

/**
 * The record's answers. An imported scenario keeps its discount points with the purchase
 * settings (calculatorState) and has none of its own; the website's screen reads them from
 * there, so this does too.
 */
const groupsOf = (record: RefiRecord, options?: { now?: Date }): Groups => {
  const groups = getRefinanceInputsFromRecord(record, options);
  if (!groups) throw new Error('This is not a refinance scenario.');
  const data = part(record.scenarioData);
  const imported = part(data.calculatorState).discountPoints;
  if (data.discountPoints === undefined && typeof imported === 'number' && Number.isFinite(imported)) {
    return { ...groups, loan: { ...groups.loan, discountPoints: imported } };
  }
  return groups;
};

/** A blank refinance for a lead, as the website starts one. */
export function blankRefinanceRecord(input: {
  state?: string | null; lead?: RefinanceScenarioRecordLead | null; now?: Date;
} = {}): RefinanceScenarioRecord {
  const inputs = getDefaultRefinanceInputs({ state: input.state, now: input.now });
  const result = computeRefinanceScenario(buildRefinanceComputeInputs(inputs));
  return stored(buildRefinanceScenarioRecord({ inputs, result, lead: input.lead, now: input.now }));
}

/** The saved refinance as this screen's answers. */
export function refiFormFromRecord(record: RefiRecord): RefiForm {
  const { loan, program, property } = groupsOf(record);
  const state = property.propertyState.trim().toUpperCase();
  return {
    refinanceType: loan.refinanceType,
    loanType: (LOAN_TYPES as string[]).includes(loan.loanType) ? (loan.loanType as LoanType) : 'Conventional',
    propertyValue: loan.propertyValue,
    balance: loan.currentLoanBalance,
    currentPayment: loan.currentMonthlyPayment,
    cashOut: loan.desiredCashout,
    customAmount: loan.customLoanAmount,
    customRate: loan.interestRate > 0 ? loan.interestRate : null,
    termYears: loan.termYears,
    creditBand: bandOf(loan.creditScore || 740),
    points: loan.discountPoints,
    state: isStateCode(state) ? state : 'FL',
    county: property.county,
    annualTax: null,
    annualIns: null,
    monthlyHoa: property.monthlyHoa,
    vaUsage: program.vaLoanUsage ?? 'firstUse',
  };
}

/**
 * A yearly figure that was not typed here. One entered on the website as a percent of the
 * value, or left at the starting estimate, follows the value; any other stays as saved.
 */
export function yearly(typed: number | null, saved: number, value: number, savedValue: number, percent: number | undefined, estimatePct: number) {
  if (typed != null) return { amount: typed, percentage: false, estimated: false };
  if (percent) return { amount: value === savedValue ? saved : Math.round(value * percent / 100), percentage: true, estimated: true };
  const estimated = saved === Math.round(savedValue * estimatePct / 100);
  return { amount: estimated ? Math.round(value * estimatePct / 100) : saved, percentage: false, estimated };
}

/** The four input groups to price and save: this screen's answers over what the record holds. */
export function refiGroups(form: RefiForm, marketRate: number, existing: RefiRecord): Groups & { taxEstimated: boolean; insEstimated: boolean } {
  const saved = groupsOf(existing);
  const value = form.propertyValue;
  const tax = yearly(form.annualTax, saved.property.annualTax, value, saved.loan.propertyValue,
    saved.property.annualTaxInputMode ? saved.property.annualTaxRatePct : undefined, TAX_PCT);
  const ins = yearly(form.annualIns, saved.property.annualIns, value, saved.loan.propertyValue,
    saved.property.annualInsInputMode ? saved.property.annualInsRatePct : undefined, INS_PCT);
  // A loan amount entered on the website as an LTV keeps following the value until an amount is typed here.
  const keepLtv = saved.loan.customLoanInputMode === 'ltv' && form.customAmount === saved.loan.customLoanAmount;
  const custom = resolveRefinanceCustomLoan(value, form.customAmount, keepLtv ? 'ltv' : 'amount', keepLtv ? saved.loan.customLtv : null);
  const { annualTaxInputMode, annualTaxRatePct, annualInsInputMode, annualInsRatePct, ...property } = saved.property;
  const savedState = saved.property.propertyState.trim().toUpperCase();
  return {
    loan: {
      ...saved.loan,
      refinanceType: form.refinanceType,
      loanType: form.loanType,
      propertyValue: value,
      currentLoanBalance: form.balance,
      currentMonthlyPayment: form.currentPayment,
      desiredCashout: form.cashOut,
      ...custom,
      interestRate: form.customRate ?? marketRate,
      termYears: form.termYears,
      creditScore: creditScoreFor(form.creditBand, saved.loan.creditScore),
      discountPoints: form.points,
    },
    program: { ...saved.program, ...(form.loanType === 'VA' ? { vaLoanUsage: form.vaUsage } : {}) },
    property: {
      ...property,
      annualTax: tax.amount,
      annualIns: ins.amount,
      monthlyHoa: form.monthlyHoa,
      county: form.county,
      propertyState: savedState === form.state ? saved.property.propertyState : form.state,
      ...(tax.percentage ? { annualTaxInputMode, annualTaxRatePct } : {}),
      ...(ins.percentage ? { annualInsInputMode, annualInsRatePct } : {}),
    },
    closing: saved.closing,
    taxEstimated: tax.estimated,
    insEstimated: ins.estimated,
  };
}

export type RefiRun = { result: RefinanceScenarioResult; groups: ReturnType<typeof refiGroups> };
/** Live quotes for a refinance: the first, and the one priced on the loan the first produced. */
export type RefiQuotes = { first?: ExternalStateClosingCosts | null; second?: ExternalStateClosingCosts | null };

/** The numbers shown for a refinance: the same ones the save will hold. */
export function runRefinance(form: RefiForm, marketRate: number, existing: RefiRecord, quotes?: RefiQuotes): RefiRun {
  const groups = refiGroups(form, marketRate, existing);
  const inputs = buildRefinanceComputeInputs(groups);
  // The website's rule for which quote applies; with none, this is the formulas.
  return { groups, result: planRefinanceQuote(inputs, quotes?.first, quotes?.second).result };
}

/** True when the saved title and tax figures came from a live quote. */
export const refinanceSavedQuoted = (record: RefiRecord) => getRefinanceScenarioFeatures(record).quotedClosingCosts;

/** A saved refinance exactly as it was worked out: shown until something is changed, and when view-only. */
export function savedRefinance(record: RefiRecord): RefiRun {
  const data = part(record.scenarioData);
  const groups = { ...groupsOf(record), taxEstimated: false, insEstimated: false };
  // Imported scenarios hold the answers but no totals: work them out as the website does on opening.
  if (typeof data.totalMonthlyPayment !== 'number' || !Number.isFinite(data.totalMonthlyPayment)) {
    return { groups, result: computeRefinanceScenario(buildRefinanceComputeInputs(groups)) };
  }
  const result = {
    ...data,
    qualified: true,
    qualificationReason: null,
    ltvExceedsMax: false,
    monthlyHoa: num(data.monthlyHoa),
    interestOnly: data.interestOnly === true,
    closingCosts: part(data.closingFees),
  } as unknown as RefinanceScenarioResult;
  return { groups, result };
}

/** The record to save. */
export function buildRefinanceRecord(input: {
  form: RefiForm; marketRate: number; existing: RefiRecord; lead?: RefinanceScenarioRecordLead | null; now?: Date;
  quotes?: RefiQuotes;
}): RefinanceScenarioRecord {
  const { groups: { taxEstimated, insEstimated, ...inputs }, result } = runRefinance(input.form, input.marketRate, input.existing, input.quotes);
  return buildRefinanceScenarioRecord({ inputs, result, existing: input.existing, lead: input.lead, now: input.now });
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted((value as Part)[key])]));
  }
  return value;
}

/**
 * Why a saved refinance opens for viewing only. Empty when opening it and saving it
 * unchanged leaves everything that was entered exactly as it was.
 */
/** Every saved setting is still there with the same value; settings the save adds at their defaults are fine. */
const keptAsSaved = (after: Part, before: Part) =>
  Object.keys(before).every((key) => JSON.stringify(sorted(after[key])) === JSON.stringify(sorted(before[key])));

export function refinanceViewOnlyReasons(record: RefiRecord): string[] {
  const data = part(record.scenarioData);
  if (data.loanType === 'USDA') return ['USDA refinances are edited on the website.'];
  if (!(LOAN_TYPES as string[]).includes(String(data.loanType))) return ['This loan type is edited on the website.'];
  try {
    const now = new Date();
    const again = stored(buildRefinanceRecord({ form: refiFormFromRecord(record), marketRate: 0, existing: record, now }));
    const same = JSON.stringify(sorted(groupsOf(again, { now })))
      === JSON.stringify(sorted(groupsOf(stored(record), { now })))
      && keptAsSaved(part(part(again.scenarioData).calculatorState), stored(part(data.calculatorState)));
    return same ? [] : ['It uses settings the app cannot show yet. Edit it on the website.'];
  } catch {
    return ['It could not be read. Edit it on the website.'];
  }
}

const KEPT: [keyof ReturnType<typeof getRefinanceScenarioFeatures>, string][] = [
  ['interestOnly', 'interest-only'], ['waivedEscrows', 'waived escrows'], ['floodInsurance', 'flood insurance'],
  ['customFees', 'custom fees'], ['closingCostOverrides', 'typed title and tax amounts'],
  ['prepaidMonthOverrides', 'typed prepaid months'], ['prepaymentPenalty', 'prepayment penalty'],
  ['customLoanLtvMode', 'loan amount set as an LTV'],
];

/** Things set on the website that the app keeps and prices in but does not show. */
export function refinanceKept(record: RefiRecord): string[] {
  const features = getRefinanceScenarioFeatures(record);
  return KEPT.filter(([key]) => features[key]).map(([, name]) => name);
}

/** The name a new refinance is saved with, as the website names one. */
export const refinanceName = (lead?: RefinanceScenarioRecordLead | null) =>
  (lead?.subjectAddress?.trim() ? `${lead.subjectAddress.trim()} Refi` : 'Refinance Scenario');

/** The second total at the top: cash the borrower receives, or brings. */
export function refiCash(result: RefinanceScenarioResult): { label: string; amount: number } {
  return result.cashOutAmount > 0
    ? { label: 'Cash to borrower', amount: result.cashOutAmount }
    : { label: 'Cash to close', amount: Math.max(0, result.cashToClose) };
}

/** What needs attention about this refinance, most serious first. */
export function refiNotes({ result }: RefiRun, form: RefiForm): string[] {
  const notes: string[] = [];
  if (!result.qualified && result.qualificationReason) notes.push(result.qualificationReason);
  if (result.ltvExceedsMax) notes.push(`The loan is over the ${result.maxLtv}% limit for this loan type.`);
  if (form.refinanceType === 'specificAmount' && result.cashOutAmount + 1 < form.cashOut) {
    notes.push(`Only ${formatMoney(result.cashOutAmount)} of the ${formatMoney(form.cashOut)} wanted fits under the ${result.maxLtv}% limit.`);
  }
  if (form.currentPayment > 0) {
    notes.push(result.monthlySavings > 0
      ? `Saves ${formatMoney(result.monthlySavings)} a month. The costs are earned back in ${Math.ceil(result.breakEvenMonths)} months.`
      : `${formatMoney(-result.monthlySavings)} a month more than the current payment.`);
  }
  return notes;
}

/** The detail behind the totals. */
export function refiSections({ result, groups }: RefiRun, form: RefiForm): Section[] {
  const costs = result.closingCosts;
  const fees = groups.closing.customFees as unknown as Record<string, number>;
  const monthly: Section['lines'] = [
    { label: result.interestOnly ? 'Interest only' : 'Principal & interest', amount: result.monthlyPI },
    { label: 'Property tax', amount: result.monthlyTax },
    { label: 'Insurance', amount: result.monthlyIns },
    { label: 'Flood insurance', amount: result.monthlyFloodIns, hideZero: true },
    { label: 'Mortgage insurance', amount: result.monthlyMI, hideZero: true },
    { label: 'HOA', amount: result.monthlyHoa, hideZero: true },
    { label: 'Total', amount: result.totalMonthlyPayment, total: true },
  ];
  if (form.currentPayment > 0) monthly.push({ label: 'Current payment', amount: form.currentPayment });
  const cash = refiCash(result);
  return [
    { title: 'EACH MONTH', lines: monthly },
    {
      title: 'WHERE THE LOAN GOES',
      lines: [
        { label: 'Loan amount', amount: result.finalLoanAmount },
        { label: `Financed ${UPFRONT_FEE_NAME[form.loanType] ?? 'fee'}`, amount: result.financedFee, hideZero: true, negative: true },
        { label: 'Current loan payoff', amount: form.balance, negative: true },
        {
          label: 'Closing costs',
          amount: result.closingCostsTotal,
          negative: true,
          details: [
            ...closingCostLines({ closingCosts: costs } as never, fees, form.state).map(([label, amount]) => ({ label, amount })),
            { label: 'Discount points', amount: result.discountPointsAmount, hideZero: true },
          ],
        },
        {
          label: 'Prepaids',
          amount: result.prepaidsTotal,
          negative: true,
          details: [
            { label: `Property tax (${result.taxEscrowMonths} months)`, amount: result.prepaidTaxes, hideZero: true },
            { label: `Insurance (${result.insuranceEscrowMonths} months)`, amount: result.prepaidInsurance, hideZero: true },
            { label: `Flood insurance (${result.floodInsuranceEscrowMonths} months)`, amount: result.prepaidFloodInsurance, hideZero: true },
            { label: 'Interest', amount: result.prepaidInterest },
          ],
        },
        { label: cash.label, amount: cash.amount, total: true },
      ],
    },
    {
      title: 'LOAN',
      lines: [
        { label: 'Rate', text: `${groups.loan.interestRate.toFixed(3)}%` },
        { label: 'APR', text: `${num(result.aprRate).toFixed(3)}%` },
        { label: 'LTV', text: `${num(result.actualLtv).toFixed(2)}%` },
        { label: 'Most this loan type allows', text: result.maxLtv > 0 ? `${result.maxLtv}%` : 'No limit' },
      ],
    },
  ];
}

/** The summary to copy or text. */
export function refiShareText(run: RefiRun, form: RefiForm): string {
  const { result } = run;
  const cash = refiCash(result);
  return [
    'Refinance estimate',
    `Home value: ${formatMoney(form.propertyValue)}`,
    `New loan: ${formatMoney(result.finalLoanAmount)} at ${run.groups.loan.interestRate.toFixed(3)}% (APR ${num(result.aprRate).toFixed(3)}%)`,
    `Monthly payment: ${formatMoney(result.totalMonthlyPayment)}`,
    `${cash.label}: ${formatMoney(cash.amount)}`,
    form.currentPayment > 0 && result.monthlySavings > 0 ? `Monthly savings: ${formatMoney(result.monthlySavings)}` : null,
    '',
    'Estimate only, not a Loan Estimate or a commitment to lend.',
  ].filter((line) => line != null).join('\n');
}
