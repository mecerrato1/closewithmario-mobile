// Opening a lead's saved 2nd lien (HELOC or closed-end second) in the app and saving it
// back. The math and the record are the website's (secondLienScenario.ts,
// secondLienRecord.ts). No React, so it can be tested.
import {
  computeSecondLienScenario, type SecondLienScenarioResult,
} from '../../lib/websiteMortgage/lib/mortgage/secondLienScenario';
import {
  buildSecondLienComputeInputs, buildSecondLienScenarioRecord, getDefaultSecondLienInputs, getSecondLienInputsFromRecord,
  getSecondLienScenarioFeatures,
  type SecondLienScenarioRecord, type SecondLienScenarioRecordInputs, type SecondLienScenarioRecordLead,
} from '../../lib/websiteMortgage/lib/mortgage/secondLienRecord';
import { formatMoney } from './model';
import { yearly } from './refinance';
import type { Section } from './sections';

type Part = Record<string, unknown>;
export type LienRecord = { scenarioData?: Part | null; borrowerInputs?: Part | null; qualificationState?: Part | null; resultSnapshot?: Part | null };
type Groups = Required<SecondLienScenarioRecordInputs>;

const part = (value: unknown): Part => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Part) : {});
const stored = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export const LIEN_TERMS = [30, 20, 15, 10];
const TAX_PCT = 1.5;
const INS_PCT = 0.5;

export type LienForm = {
  propertyValue: number;
  firstBalance: number;
  firstPayment: number;
  amount: number;
  rate: number;
  termYears: number;
  interestOnly: boolean;
  /** Highest combined loan to value allowed, as a percent. */
  maxCltv: number;
  points: number;
  county: string;
  /** Null until typed here: the saved figure, or an estimate that follows the value. */
  annualTax: number | null;
  annualIns: number | null;
  monthlyHoa: number;
};

const groupsOf = (record: LienRecord): Groups => {
  const groups = getSecondLienInputsFromRecord(record);
  if (!groups) throw new Error('This is not a 2nd lien scenario.');
  return groups;
};

/** A blank 2nd lien for a lead, as the website starts one. */
export function blankSecondLienRecord(input: {
  state?: string | null; lead?: SecondLienScenarioRecordLead | null; now?: Date;
} = {}): SecondLienScenarioRecord {
  const inputs = getDefaultSecondLienInputs({ state: input.state });
  const result = computeSecondLienScenario(buildSecondLienComputeInputs(inputs));
  return stored(buildSecondLienScenarioRecord({ inputs, result, lead: input.lead, now: input.now }));
}

/** The saved 2nd lien as this screen's answers. */
export function lienFormFromRecord(record: LienRecord): LienForm {
  const { loan, property, closing } = groupsOf(record);
  return {
    propertyValue: loan.propertyValue,
    firstBalance: loan.firstMortgageBalance,
    firstPayment: loan.firstMortgagePayment,
    amount: loan.secondLienAmount,
    rate: loan.secondLienRate,
    termYears: loan.secondLienTermYears,
    interestOnly: loan.secondLienPaymentType === 'interest_only',
    maxCltv: loan.maxCltv,
    points: closing.discountPoints,
    county: property.county,
    annualTax: null,
    annualIns: null,
    monthlyHoa: property.monthlyHoa,
  };
}

/** The groups to price and save: this screen's answers over what the record holds. */
export function lienGroups(form: LienForm, existing: LienRecord): Groups & { taxEstimated: boolean; insEstimated: boolean } {
  const saved = groupsOf(existing);
  const tax = yearly(form.annualTax, saved.property.annualTax, form.propertyValue, saved.loan.propertyValue, undefined, TAX_PCT);
  const ins = yearly(form.annualIns, saved.property.annualIns, form.propertyValue, saved.loan.propertyValue, undefined, INS_PCT);
  return {
    loan: {
      propertyValue: form.propertyValue,
      firstMortgageBalance: form.firstBalance,
      firstMortgagePayment: form.firstPayment,
      secondLienAmount: form.amount,
      secondLienRate: form.rate,
      secondLienTermYears: form.termYears,
      secondLienPaymentType: form.interestOnly ? 'interest_only' : 'amortizing',
      maxCltv: form.maxCltv,
    },
    property: { ...saved.property, annualTax: tax.amount, annualIns: ins.amount, monthlyHoa: form.monthlyHoa, county: form.county },
    closing: { ...saved.closing, discountPoints: form.points },
    // Income, debts and ratio limits are set on the website and saved back as they are.
    qualification: saved.qualification,
    taxEstimated: tax.estimated,
    insEstimated: ins.estimated,
  };
}

export type LienRun = { result: SecondLienScenarioResult; groups: ReturnType<typeof lienGroups> };

/** The numbers shown for a 2nd lien: the same ones the save will hold. */
export function runSecondLien(form: LienForm, existing: LienRecord): LienRun {
  const groups = lienGroups(form, existing);
  return { groups, result: computeSecondLienScenario(buildSecondLienComputeInputs(groups)) };
}

/** The record to save. */
export function buildSecondLienRecord(input: {
  form: LienForm; existing: LienRecord; lead?: SecondLienScenarioRecordLead | null; now?: Date;
}): SecondLienScenarioRecord {
  const { groups: { loan, property, closing }, result } = runSecondLien(input.form, input.existing);
  // Left out, the qualification group is read from the record exactly as it was saved.
  return buildSecondLienScenarioRecord({ inputs: { loan, property, closing }, result, existing: input.existing, lead: input.lead, now: input.now });
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted((value as Part)[key])]));
  }
  return value;
}

/** Why a saved 2nd lien opens for viewing only. Empty when a save without changes keeps everything entered. */
export function secondLienViewOnlyReasons(record: LienRecord): string[] {
  try {
    const again = stored(buildSecondLienRecord({ form: lienFormFromRecord(record), existing: record }));
    const same = JSON.stringify(sorted(getSecondLienInputsFromRecord(again)))
      === JSON.stringify(sorted(getSecondLienInputsFromRecord(stored(record))));
    return same ? [] : ['It uses settings the app cannot show yet. Edit it on the website.'];
  } catch {
    return ['It could not be read. Edit it on the website.'];
  }
}

const KEPT: [keyof ReturnType<typeof getSecondLienScenarioFeatures>, string][] = [
  ['investor', 'investor fee sheet'], ['customFees', 'custom fees'], ['debtsPaidOff', 'debts paid off at closing'],
  ['closingCostOverrides', 'typed title and tax amounts'], ['prepaidInterestDays', 'prepaid interest days'],
  ['floodInsurance', 'flood insurance'],
];

/** Things set on the website that the app keeps and prices in but does not show. */
export function secondLienKept(record: LienRecord): string[] {
  const features = getSecondLienScenarioFeatures(record);
  const names = KEPT.filter(([key]) => features[key]).map(([, name]) => name);
  const income = part(record.qualificationState).monthlyIncome;
  if (typeof income === 'number' && income > 0) names.push('income and debts');
  return names;
}

/** The name a new 2nd lien is saved with, as the website names one. */
export const secondLienName = (lead?: SecondLienScenarioRecordLead | null) =>
  (lead?.subjectAddress?.trim() ? `${lead.subjectAddress.trim()} 2nd Lien` : '2nd Lien Scenario');

/** The second total at the top: cash the borrower receives, or brings. */
export function lienCash(result: SecondLienScenarioResult): { label: string; amount: number } {
  const fees = result.closingFees;
  return fees.isCashToClose
    ? { label: 'Cash to close', amount: fees.cashToClose }
    : { label: 'Cash to borrower', amount: fees.cashToBorrower };
}

/** What needs attention about this 2nd lien. */
export function lienNotes({ result, groups }: LienRun): string[] {
  const notes: string[] = [];
  if (!(result.amount > 0)) notes.push('Enter the 2nd lien amount.');
  if (!result.isWithinMaxCltv) {
    notes.push(`${formatMoney(result.overMaxCltvAmount)} over the ${result.maxCltv}% combined limit. The most available is ${formatMoney(result.availableSecondLien)}.`);
  }
  if (groups.property.propertyState.trim().toUpperCase() !== 'FL') {
    notes.push('2nd lien title and tax costs use the Florida formulas. Check them for this state.');
  }
  return notes;
}

/** The detail behind the totals. */
export function lienSections({ result, groups }: LienRun, form: LienForm): Section[] {
  const fees = result.closingFees;
  const cash = lienCash(result);
  return [
    {
      title: 'EACH MONTH',
      lines: [
        { label: form.interestOnly ? '2nd lien, interest only' : '2nd lien payment', amount: result.secondLienPayment },
        { label: 'First mortgage payment', amount: result.firstMortgagePayment },
        { label: 'Property tax', amount: groups.property.annualTax / 12 },
        { label: 'Insurance', amount: groups.property.annualIns / 12 },
        { label: 'Flood insurance', amount: groups.property.annualFloodIns / 12, hideZero: true },
        { label: 'HOA', amount: groups.property.monthlyHoa, hideZero: true },
        { label: 'Total housing', amount: result.totalHousingPayment, total: true },
      ],
    },
    {
      title: 'AT CLOSING',
      lines: [
        { label: '2nd lien amount', amount: result.amount },
        {
          label: 'Closing costs',
          amount: fees.closingCosts,
          negative: true,
          details: [
            { label: 'Origination', amount: fees.originationFee, hideZero: true },
            { label: 'Processing', amount: fees.processingFee, hideZero: true },
            { label: 'Credit report', amount: fees.creditReportFee, hideZero: true },
            { label: 'Flood certificate', amount: fees.floodCertFee, hideZero: true },
            { label: 'Appraisal', amount: fees.appraisalFee, hideZero: true },
            { label: 'Tax service', amount: fees.taxServiceFee, hideZero: true },
            { label: 'Title search', amount: fees.titleSearchFee, hideZero: true },
            { label: 'Title closing', amount: fees.titleClosingFee, hideZero: true },
            { label: 'Recording', amount: fees.recordingFee, hideZero: true },
            { label: "Lender's title", amount: fees.lendersTitle, hideZero: true },
            { label: 'Intangible tax', amount: fees.intangibleTax, hideZero: true },
            { label: 'Doc stamps', amount: fees.deedTax, hideZero: true },
            { label: 'Discount points', amount: fees.discountPointsAmount, hideZero: true },
            { label: `Interest (${fees.prepaidInterestDays} days)`, amount: fees.prepaidInterest, hideZero: true },
          ],
        },
        { label: 'Debts paid off', amount: fees.debtsPaidOff, hideZero: true, negative: true },
        { label: cash.label, amount: cash.amount, total: true },
      ],
    },
    {
      title: 'EQUITY',
      lines: [
        { label: 'Both loans together', amount: result.combinedLoanBalance },
        { label: 'Combined loan to value', text: `${result.cltv.toFixed(2)}%` },
        { label: 'Limit', text: result.maxCltv > 0 ? `${result.maxCltv}%` : 'No limit' },
        { label: 'Most available for a 2nd lien', amount: result.availableSecondLien },
        { label: 'Equity left', amount: result.remainingEquity },
        { label: 'Rate', text: `${result.rate.toFixed(3)}%` },
        { label: 'APR', text: `${fees.aprRate.toFixed(3)}%` },
      ],
    },
  ];
}

/** The summary to copy or text. */
export function lienShareText(run: LienRun, form: LienForm): string {
  const { result } = run;
  const cash = lienCash(result);
  return [
    '2nd lien estimate',
    `Home value: ${formatMoney(form.propertyValue)}`,
    `2nd lien: ${formatMoney(result.amount)} at ${result.rate.toFixed(3)}% (APR ${result.closingFees.aprRate.toFixed(3)}%)`,
    `2nd lien payment: ${formatMoney(result.secondLienPayment)}${form.interestOnly ? ' interest only' : ''}`,
    `Total housing payment: ${formatMoney(result.totalHousingPayment)}`,
    `${cash.label}: ${formatMoney(cash.amount)}`,
    '',
    'Estimate only, not a Loan Estimate or a commitment to lend.',
  ].join('\n');
}
