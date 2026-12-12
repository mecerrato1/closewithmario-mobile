// Opening a lead's saved purchase scenario in the calculator and saving it back.
// The record itself is built by the website's shared code (scenarioRecord.ts), so a
// scenario saved here is the same record the website's Scenario Builder would save.
// No React, so it can be tested.
import { getDpaAssistanceOptions, type DpaProgram, type ExternalStateClosingCosts } from '../../lib/websiteMortgage/lib/mortgage/closingCostCalculator';
import { computeScenario } from '../../lib/websiteMortgage/lib/mortgage/computeScenario';
import {
  buildPurchaseScenarioRecord,
  getComputeInputsFromScenarioRecord,
  getDefaultPurchaseScenarioInputs,
  getPurchaseScenarioFeatures,
  getPurchaseScenarioInputsFromRecord,
  type PurchaseScenarioRecord,
  type PurchaseScenarioRecordLead,
  type PurchaseScenarioRecordParts,
} from '../../lib/websiteMortgage/lib/mortgage/scenarioRecord';
import {
  formatGeneratedPurchaseScenarioName,
  isGeneratedPurchaseScenarioName,
} from '../../lib/websiteMortgage/lib/mortgage/quickScenarioValues';
import {
  BROWARD_CITIES, DEFAULT_FORM, LOAN_TYPES, bandOf, creditScoreFor, downPercent, ownedCalculatorState,
  programsForCounty, runCalculator, yearlyTax,
  type Assistance, type CalculatorForm, type CalculatorResult, type LoanType, type ProgramName, type ScenarioBase,
} from './model';
import { isStateCode } from './places';
import { floridaHousingRateContext, type FloridaHousingRateRecord, type RateContext } from './floridaHousingRate';

type Part = Record<string, unknown>;
export type SavedRecord = PurchaseScenarioRecordParts;

const part = (value: unknown): Part => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Part) : {});
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const stored = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Refinance and 2nd lien scenarios are not purchase records. */
export const isPurchaseRecord = (record: SavedRecord) => getComputeInputsFromScenarioRecord(record) != null;

/** What the record holds beyond this screen's questions, priced into every result. */
export const baseOf = (record: SavedRecord): ScenarioBase => getComputeInputsFromScenarioRecord(record) ?? {};

/** A blank scenario for a lead, as the website starts one, at this price and rate. */
export function newLeadRecord(input: {
  form: CalculatorForm; marketRate: number; lead?: PurchaseScenarioRecordLead | null; now?: Date;
}): PurchaseScenarioRecord {
  const { form, marketRate, lead, now } = input;
  const groups = getDefaultPurchaseScenarioInputs({ loanType: form.loanType, state: form.state, county: form.county, now });
  const inputs = {
    ...groups,
    loan: { ...groups.loan, salesPrice: form.price, interestRate: form.customRate ?? marketRate, downPaymentPct: downPercent(form) },
    property: { ...groups.property, annualTax: yearlyTax(form), annualIns: form.annualIns, monthlyHoa: form.monthlyHoa },
  };
  const blank = buildPurchaseScenarioRecord({ inputs, result: runCalculator(form, form.customRate ?? marketRate), lead, now });
  // Built once more through the same path as every later save, so the first save
  // and a re-save of it are the same record.
  return buildLeadRecord({ form, marketRate, existing: stored(blank), lead, now });
}

function assistanceOf(cs: Part, second: boolean, baseLoan: number, price: number, county: string, state: string): Assistance | null | 'unknown' {
  if (cs[second ? 'useSecondDpa' : 'useDpa'] !== true) return null;
  const program = String(cs[second ? 'secondDpaProgram' : 'dpaProgram'] ?? '') as ProgramName;
  if (!program) return null;
  if (!programsForCounty(county, state).includes(program)) return 'unknown';
  const amount = num(cs[second ? 'secondDpaAmount' : 'dpaAmount']);
  const monthlyPayment = num(cs[second ? 'secondCustomDpaMonthlyPayment' : 'customDpaMonthlyPayment']);
  if (program === 'Custom DPA Amount') {
    return { program, option: 0, amount, monthlyPayment, minContributionPct: num(cs.customMinContributionPct) };
  }
  if (program === 'Broward County HPA') {
    const city = String(cs[second ? 'selectedSecondBrowardCity' : 'selectedBrowardCity'] ?? '');
    return BROWARD_CITIES.some((item) => item.city === city) ? { program, option: 0, city } : 'unknown';
  }
  const options = getDpaAssistanceOptions(program as DpaProgram, baseLoan, price);
  const option = options.findIndex((value) => Math.abs(value - amount) < 0.005);
  return { program, option: Math.max(option, 0) };
}

/** The saved scenario as this screen's answers. */
export function formFromRecord(record: SavedRecord): CalculatorForm {
  const base = baseOf(record);
  const scenarioData = part(record.scenarioData);
  const cs = part(scenarioData.calculatorState);
  const loanType = (LOAN_TYPES as string[]).includes(String(base.loanType)) ? (base.loanType as LoanType) : 'Conventional';
  const price = num(base.salesPrice);
  const savedState = String(scenarioData.propertyState || 'FL').trim().toUpperCase();
  const state = isStateCode(savedState) ? savedState : 'FL';
  const county = typeof base.county === 'string' ? base.county : state === 'FL' ? DEFAULT_FORM.county : '';
  const plain = computeScenario({ ...base, calculatorState: { ...base.calculatorState, useDpa: false, useSecondDpa: false } } as never);
  const assistance = [assistanceOf(cs, false, plain.baseLoan, price, county, state), assistanceOf(cs, true, plain.baseLoan, price, county, state)]
    .filter((item): item is Assistance => item != null && item !== 'unknown');
  const sellerCreditType = base.calculatorState?.sellerCreditType === 'dollar' ? 'dollar' : 'percentage';
  return {
    ...DEFAULT_FORM,
    price,
    loanType,
    downMode: 'percent',
    downValue: num(base.downPaymentPct),
    termYears: num(base.termYears) || 30,
    creditBand: bandOf(num(base.creditScore) || 740),
    state,
    county,
    township: typeof cs.closingCostTownship === 'string' && cs.closingCostTownship ? cs.closingCostTownship : null,
    annualTax: num(base.annualTax),
    annualIns: num(base.annualIns),
    monthlyHoa: num(base.monthlyHoa),
    customRate: num(base.noteRatePct) > 0 ? num(base.noteRatePct) : null,
    vaUsage: base.vaLoanUsage ?? DEFAULT_FORM.vaUsage,
    usdaFeeCash: part(scenarioData.usda ?? cs.usda).upfrontFeePayment === 'cash',
    sellerCreditType,
    sellerCredit: Number(base.calculatorState?.sellerCredit) || 0,
    discountPoints: num(cs.discountPoints),
    buyerPaysSellerTransfer: cs.buyerPaysSellerTransfer === true,
    assistance,
  };
}

/** The result shown for a lead scenario: the same numbers the save will hold. */
export function runLeadScenario(
  form: CalculatorForm, marketRate: number, existing: SavedRecord, quote?: ExternalStateClosingCosts | null,
): CalculatorResult {
  return runCalculator(form, form.customRate ?? marketRate, baseOf(existing), quote);
}

/**
 * A view-only scenario exactly as the website worked it out. The screen's answers
 * are not applied, because they cannot express everything the record holds.
 */
export function savedResult(record: SavedRecord, form: CalculatorForm): CalculatorResult {
  const cs = part(part(record.scenarioData).calculatorState);
  const result = computeScenario(baseOf(record) as never);
  return {
    ...result,
    assistanceAmounts: form.assistance.map((item) =>
      num(item.program === cs.dpaProgram ? cs.dpaAmount : cs.secondDpaAmount)),
    notes: [...(result.usdaErrors ?? []), ...(result.usdaReviewMessages ?? [])],
  };
}

const same = (a: unknown, b: unknown) =>
  a === b || ((a == null || a === '' || a === 0 || a === false) && (b == null || b === '' || b === 0 || b === false))
  || (typeof a !== 'object' && typeof b !== 'object' && a != null && b != null && String(a) === String(b));

/** The record to save: this screen's answers over everything else the record holds. */
export function buildLeadRecord(input: {
  form: CalculatorForm; marketRate: number; existing: SavedRecord; lead?: PurchaseScenarioRecordLead | null; now?: Date;
  /** The live quote in use, or null for none. Leave out to keep whatever quote the record holds. */
  quote?: ExternalStateClosingCosts | null;
  /**
   * The Florida Housing offering and publication date of the rate entered, or null
   * when the rate is not one of them. Leave out to keep whatever the record holds.
   */
  floridaHousingRate?: FloridaHousingRateRecord | null;
}): PurchaseScenarioRecord {
  const { form, marketRate, existing, lead, now, quote, floridaHousingRate } = input;
  const saved = getPurchaseScenarioInputsFromRecord(existing);
  if (!saved) throw new Error('Only purchase scenarios can be saved from the app.');
  const base = baseOf(existing);
  const rate = form.customRate ?? marketRate;
  const result = runCalculator(form, rate, base, quote);
  const funded = form.assistance
    .map((item, index) => ({ item, amount: result.assistanceAmounts[index] }))
    .filter((entry) => entry.amount > 0);

  // Values this screen did not change keep the exact form the website saved them in.
  const scenarioData = part(existing.scenarioData);
  const calculatorState = { ...part(scenarioData.calculatorState) };
  for (const [key, value] of Object.entries(ownedCalculatorState(form, funded))) {
    if (key === 'usda' || key === 'vaLoanUsage' || key === 'sellerCredit' || key === 'sellerCreditType') continue;
    if (!same(calculatorState[key], value)) calculatorState[key] = value;
  }
  // Saved where the website keeps them: the township picked for the quote, and the quote.
  if (!same(calculatorState.closingCostTownship, form.township)) calculatorState.closingCostTownship = form.township;
  if (quote !== undefined && JSON.stringify(calculatorState.externalStateCosts ?? null) !== JSON.stringify(quote)) {
    calculatorState.externalStateCosts = quote;
  }
  // Where the website keeps it, in the website's shape: { offering, rate, publishedOn? }.
  if (floridaHousingRate === null) delete calculatorState.floridaHousingRate;
  else if (floridaHousingRate && JSON.stringify(calculatorState.floridaHousingRate) !== JSON.stringify(floridaHousingRate)) {
    calculatorState.floridaHousingRate = {
      offering: floridaHousingRate.offering,
      rate: floridaHousingRate.rate,
      ...(floridaHousingRate.publishedOn ? { publishedOn: floridaHousingRate.publishedOn } : {}),
    };
  }

  const annualTax = yearlyTax(form);
  const taxChanged = !same(saved.property.annualTax, annualTax);
  const insChanged = !same(saved.property.annualIns, form.annualIns);
  const { annualTaxInputMode, annualTaxRatePct, annualInsInputMode, annualInsRatePct, ...property } = saved.property;
  const savedScore = saved.loan.creditScore;
  const score = creditScoreFor(form.creditBand, savedScore ?? 740);

  return buildPurchaseScenarioRecord({
    inputs: {
      loan: {
        ...saved.loan,
        loanType: form.loanType,
        salesPrice: form.price,
        downPaymentPct: downPercent(form),
        interestRate: rate,
        termYears: form.termYears,
        creditScore: savedScore == null && score === 740 ? null : score,
        ...(form.loanType === 'USDA'
          ? { usda: { ...saved.loan.usda, upfrontFeePayment: form.usdaFeeCash ? 'cash' as const : 'financed' as const } }
          : {}),
        ...(form.loanType === 'VA' || saved.loan.vaLoanUsage ? { vaLoanUsage: form.vaUsage } : {}),
      },
      property: {
        ...property,
        annualTax,
        annualIns: form.annualIns,
        monthlyHoa: form.monthlyHoa,
        county: form.county,
        propertyState: String(property.propertyState || 'FL').trim().toUpperCase() === form.state ? property.propertyState : form.state,
        // A figure typed here replaces one the website worked out from a percentage.
        ...(taxChanged ? {} : { annualTaxInputMode, annualTaxRatePct }),
        ...(insChanged ? {} : { annualInsInputMode, annualInsRatePct }),
      },
      credits: { ...saved.credits, sellerCredit: form.sellerCredit, sellerCreditType: form.sellerCreditType },
    },
    result,
    existing: { ...existing, scenarioData: { ...scenarioData, calculatorState } },
    lead,
    now,
  });
}

/**
 * The Florida Housing offerings this screen's answers could be priced on, worked
 * out from the DPA state the save would hold. Interest-only is set on the website.
 */
export function floridaHousingRateContextFor(
  form: CalculatorForm, result: CalculatorResult, record: SavedRecord | null, scenario = '',
): RateContext {
  const funded = form.assistance
    .map((item, index) => ({ item, amount: result.assistanceAmounts[index] }))
    .filter((entry) => entry.amount > 0);
  const cs = part(part(record?.scenarioData).calculatorState);
  return floridaHousingRateContext({
    scenario,
    dpa: ownedCalculatorState(form, funded),
    propertyState: form.state,
    termYears: form.termYears,
    interestOnly: cs.interestOnly === true,
    loanType: form.loanType,
    loanAmount: result.baseLoan,
  });
}

/** The rate the scenario was saved with, and the Florida Housing offering it came from, as saved. */
export function savedRateOf(record: SavedRecord | null | undefined): { rate: number | null; source: unknown } {
  const scenarioData = part(record?.scenarioData);
  const rate = num(scenarioData.interestRate);
  return { rate: rate > 0 ? rate : null, source: part(scenarioData.calculatorState).floridaHousingRate };
}

const RECALCULATED = ['apr', 'financedFeeRate', 'extraMonthlyHousingPayment'];
const entered = (value: unknown) =>
  Object.fromEntries(Object.entries(part(value)).filter(([key]) => !RECALCULATED.includes(key)));

/**
 * Why a saved scenario opens for viewing only. Empty when opening it and saving it
 * unchanged leaves everything that was entered exactly as it was.
 */
export function viewOnlyReasons(record: SavedRecord, marketRate: number): string[] {
  if (!isPurchaseRecord(record)) return ['Refinance and 2nd lien scenarios are edited on the website.'];
  const scenarioData = part(record.scenarioData);
  if (!(LOAN_TYPES as string[]).includes(String(scenarioData.loanType))) return ['This loan type is edited on the website.'];
  if (!(num(scenarioData.interestRate) > 0)) return [];
  const differences = roundTripDifferences(record, marketRate);
  if (differences === null) return ['It could not be read. Edit it on the website.'];
  return differences.length === 0 ? [] : ['It uses settings the app cannot show yet. Edit it on the website.'];
}

/**
 * Where saving a scenario unchanged would not give back the record as it was:
 * the paths of the fields that differ, never their values. Null when it cannot be read.
 * Fields the website added later are filled in on save with their empty values,
 * which mean what their absence meant, so they do not count.
 */
export function roundTripDifferences(record: SavedRecord, marketRate: number): string[] | null {
  try {
    const again = stored(buildLeadRecord({ form: formFromRecord(record), marketRate, existing: record }));
    const before = stored({ ...record });
    return [
      ...differingPaths(entered(again.scenarioData), entered(before.scenarioData), 'scenarioData'),
      ...differingPaths(again.borrowerInputs, part(before.borrowerInputs), 'borrowerInputs'),
      ...differingPaths(again.qualificationState, part(before.qualificationState), 'qualificationState'),
    ];
  } catch {
    return null;
  }
}

function differingPaths(a: unknown, b: unknown, path: string): string[] {
  const isObject = (value: unknown) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  if (isObject(a) && isObject(b)) {
    const keys = Array.from(new Set([...Object.keys(a as Part), ...Object.keys(b as Part)])).sort();
    return keys.flatMap((key) => differingPaths((a as Part)[key], (b as Part)[key], `${path}.${key}`));
  }
  // A field an older record does not have reads the same as its empty value ("" or 0),
  // and "0" the same as 0, by the rule the save itself uses (same()).
  return same(a, b) || JSON.stringify(sorted(a)) === JSON.stringify(sorted(b)) ? [] : [path];
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted((value as Part)[key])]));
  }
  return value;
}

const FEATURE_NAMES: [keyof ReturnType<typeof getPurchaseScenarioFeatures>, string][] = [
  ['buydown', 'temporary buydown'], ['miBuyout', 'MI buyout'], ['customFees', 'custom fees'],
  ['interestOnly', 'interest-only'], ['waivedEscrows', 'waived escrows'], ['newConstruction', 'new construction dates'],
  ['reserves', 'reserves'], ['floodInsurance', 'flood insurance'], ['earnestMoneyDeposit', 'earnest money'],
  ['grant', 'grant'], ['customMiFactor', 'custom MI factor'], ['usdaOptions', 'USDA settings'],
];

/** Things set on the website that the app keeps and prices in but does not show. */
export function keptFromWebsite(record: SavedRecord): string[] {
  const features = getPurchaseScenarioFeatures(record);
  const names = FEATURE_NAMES.filter(([key]) => features[key]).map(([, name]) => name);
  if (num(part(record.qualificationState).monthlyIncome) > 0) names.push('income and debts');
  return names;
}

/** The name the website gives a scenario nobody named, kept in step with the price. */
export function scenarioNameFor(form: CalculatorForm, currentName?: string | null): string | undefined {
  if (currentName && !isGeneratedPurchaseScenarioName(currentName)) return undefined;
  return formatGeneratedPurchaseScenarioName(form.price) || undefined;
}
