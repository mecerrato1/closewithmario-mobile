import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeRefinanceScenario } from '../../lib/websiteMortgage/lib/mortgage/refinanceScenarioCalculator';
import {
  buildRefinanceComputeInputs, buildRefinanceScenarioRecord, getRefinanceInputsFromRecord,
} from '../../lib/websiteMortgage/lib/mortgage/refinanceRecord';
import { computeSecondLienScenario } from '../../lib/websiteMortgage/lib/mortgage/secondLienScenario';
import {
  buildSecondLienComputeInputs, buildSecondLienScenarioRecord,
} from '../../lib/websiteMortgage/lib/mortgage/secondLienRecord';
import { getScenarioKind } from '../../lib/websiteMortgage/lib/mortgage/scenarioKind';
import {
  REFINANCE_SECOND_LIEN_GOLDEN_CLOCK, refinanceRecordCases, secondLienRecordCases,
} from '../../lib/websiteMortgage/lib/mortgage/refinanceSecondLienGoldenCases.fixture';
import {
  blankRefinanceRecord, buildRefinanceRecord, refiCash, refiFormFromRecord, refiNotes, refiSections, refinanceKept,
  refinanceName, refinanceSavedQuoted, refinanceViewOnlyReasons, runRefinance, savedRefinance,
} from './refinance';
import { planRefinanceQuote } from '../../lib/websiteMortgage/lib/closing-costs/refinanceQuote';
import { buildQuoteRequest, readQuote } from './places';
import { scenarioKey } from './useQuotes';
import { refinanceQuoteScenario, refinanceQuoteStatus } from './useRefinanceQuote';
import {
  blankSecondLienRecord, buildSecondLienRecord, lienCash, lienFormFromRecord, lienGroups, lienNeedsQuote, lienNotes,
  lienQuoteScenario, lienSections, runSecondLien,
  secondLienKept, secondLienName, secondLienViewOnlyReasons,
} from './secondLien';
import { shownLines } from './sections';

// The same recorded records the website tests itself against, then the app's own rule:
// opening a saved scenario and saving it unchanged must leave what was entered as it was.

process.env.TZ = 'America/New_York';

type Stored = Record<'scenarioData' | 'borrowerInputs' | 'qualificationState' | 'resultSnapshot', Record<string, any>>;
const golden: { refinance: { id: string; record: Stored }[]; secondLien: { id: string; record: Stored }[] } = JSON.parse(
  readFileSync(join(process.cwd(), 'src/lib/websiteMortgage/lib/mortgage/__fixtures__/refinance-second-lien-record-golden.json'), 'utf8'),
);
const refinance = new Map(golden.refinance.map((item) => [item.id, item.record]));
const secondLien = new Map(golden.secondLien.map((item) => [item.id, item.record]));
const asStored = <T>(value: T) => JSON.parse(JSON.stringify(value)) as T;
const clock = new Date(REFINANCE_SECOND_LIEN_GOLDEN_CLOCK);
const frozen = (t: { mock: { timers: { enable: (options: { apis: 'Date'[]; now: number }) => void } } }) =>
  t.mock.timers.enable({ apis: ['Date'], now: clock.getTime() });

test('refinance records match the website golden records', (t) => {
  frozen(t);
  const cases = refinanceRecordCases();
  assert.equal(cases.length, golden.refinance.length);
  for (const item of cases) {
    const result = computeRefinanceScenario(buildRefinanceComputeInputs(item.inputs));
    const record = buildRefinanceScenarioRecord({ inputs: item.inputs, result, lead: item.lead, now: clock });
    assert.deepEqual(asStored(record), refinance.get(item.id), item.id);
  }
});

test('2nd lien records match the website golden records', (t) => {
  frozen(t);
  const cases = secondLienRecordCases();
  assert.equal(cases.length, golden.secondLien.length);
  for (const item of cases) {
    const result = computeSecondLienScenario(buildSecondLienComputeInputs(item.inputs));
    const record = buildSecondLienScenarioRecord({ inputs: item.inputs, result, lead: item.lead, now: clock });
    assert.deepEqual(asStored(record), secondLien.get(item.id), item.id);
  }
});

test('a refinance opened and saved unchanged is the record the website saved', (t) => {
  frozen(t);
  for (const { id, record } of golden.refinance) {
    if (id.startsWith('USDA')) {
      assert.deepEqual(refinanceViewOnlyReasons(record), ['USDA refinances are edited on the website.'], id);
      continue;
    }
    assert.deepEqual(refinanceViewOnlyReasons(record), [], id);
    // A record saved without a rate takes today's rate, so none is given here.
    const again = asStored(buildRefinanceRecord({ form: refiFormFromRecord(record), marketRate: 0, existing: record, now: clock }));
    // The lead's address is supplied by the caller at save time, so the snapshot is compared without it.
    assert.deepEqual(again.scenarioData, record.scenarioData, `${id} scenarioData`);
    assert.deepEqual(again.borrowerInputs, record.borrowerInputs, `${id} borrowerInputs`);
    assert.deepEqual(again.qualificationState, record.qualificationState, `${id} qualificationState`);
  }
});

test('a 2nd lien opened and saved unchanged is the record the website saved', (t) => {
  frozen(t);
  for (const { id, record } of golden.secondLien) {
    assert.deepEqual(secondLienViewOnlyReasons(record), [], id);
    const again = asStored(buildSecondLienRecord({ form: lienFormFromRecord(record), existing: record, now: clock }));
    assert.deepEqual(again.scenarioData, record.scenarioData, `${id} scenarioData`);
    assert.deepEqual(again.borrowerInputs, record.borrowerInputs, `${id} borrowerInputs`);
    assert.deepEqual(again.qualificationState, record.qualificationState, `${id} qualificationState`);
  }
});

test('a refinance saved with a live quote opens for editing and shows its saved numbers', () => {
  const record = asStored(refinance.get('Conventional-other-state')!);
  record.scenarioData.closingCostFormulaStatus = 'quoted';
  assert.deepEqual(refinanceViewOnlyReasons(record), []);
  assert.equal(refinanceSavedQuoted(record), true);
  const { result } = savedRefinance(record);
  assert.equal(result.totalMonthlyPayment, record.scenarioData.totalMonthlyPayment);
  assert.equal(result.closingCosts.closingCostsTotal, record.scenarioData.closingFees.closingCostsTotal);
});

// A New York refinance and the quote the website's endpoint would return for it.
const newYork = () => ({
  ...refiFormFromRecord(blankRefinanceRecord({ state: 'NY', now: clock })),
  balance: 300000, state: 'NY', county: 'Suffolk County, New York', customRate: 7,
});
const quoteFor = (form: ReturnType<typeof newYork>, loanAmount: number, mortgageTax: number) => readQuote({
  provider: 'lodestar', state: 'NY', county: 'Suffolk', township: 'All Townships', transactionType: 'refinance',
  lendersTitle: 1400, ownersTitleBuyer: 0, ownersTitleSeller: 0, mortgageTax, buyerTransferTax: 0, sellerTransferTax: 0,
  recordingFees: 350, settlementFee: 0, titleAgentFeesBuyer: 900,
  mortgageTaxItems: [{ name: 'Mortgage Tax', amount: mortgageTax }], retrievedAt: '2026-12-07T12:00:00.000Z',
}, { county: form.county, loanAmount, salesPrice: 0, transactionType: 'refinance' })!;

test('a refinance outside Florida is quoted on the loan the formulas give, as a refinance', () => {
  const form = newYork();
  const blank = blankRefinanceRecord({ state: 'NY', now: clock });
  const formula = runRefinance(form, 7, blank);
  const loan = Math.round(formula.result.finalLoanAmount);
  const inputs = buildRefinanceComputeInputs(formula.groups);
  const asked = refinanceQuoteScenario(inputs, loan, 'Islip', null)!;
  assert.deepEqual(buildQuoteRequest(asked), {
    state: 'NY', county: 'Suffolk', transactionType: 'refinance', loanAmount: loan, purchasePrice: 0, loanType: 'Conventional',
  });
  // Florida and USDA stay on the formulas, and a purchase quote is never read as a refinance one.
  assert.equal(refinanceQuoteScenario({ ...inputs, state: 'FL' }, loan), null);
  assert.equal(refinanceQuoteScenario({ ...inputs, loanType: 'USDA' }, loan), null);
  assert.equal(readQuote({ state: 'NY', transactionType: 'purchase' }, asked), null);
  assert.notEqual(scenarioKey(asked), scenarioKey({ ...asked, transactionType: 'purchase', salesPrice: 400000 }));
});

test('a quote close to the formulas is final; one that moves the loan asks for one more, and no more', () => {
  const form = newYork();
  const blank = blankRefinanceRecord({ state: 'NY', now: clock });
  const formula = runRefinance(form, 7, blank);
  const inputs = buildRefinanceComputeInputs(formula.groups);
  const loan = Math.round(formula.result.finalLoanAmount);

  // The formulas' own figure for the tax keeps the loan where it was.
  const near = quoteFor(form, loan, formula.result.closingCosts.intangibleTax);
  const settled = planRefinanceQuote(inputs, near, null);
  assert.equal(settled.result.closingCosts.formulaStatus, 'quoted');
  assert.equal(settled.secondLoanAmount, null);
  assert.equal(settled.settled, true);

  // A much larger tax moves the loan: the first quote is used meanwhile and a second is priced on the moved loan.
  const far = quoteFor(form, loan, formula.result.closingCosts.intangibleTax + 9000);
  const moved = planRefinanceQuote(inputs, far, null);
  assert.equal(moved.settled, false);
  assert.ok(moved.secondLoanAmount! > loan + 2500);
  const run = runRefinance(form, 7, blank, { first: far });
  assert.equal(run.result.closingCosts.formulaStatus, 'quoted');
  assert.equal(Math.round(run.result.finalLoanAmount), moved.secondLoanAmount);

  const second = quoteFor(form, moved.secondLoanAmount!, formula.result.closingCosts.intangibleTax + 9100);
  const final = planRefinanceQuote(inputs, far, second);
  assert.equal(final.settled, true);
  assert.equal(final.result.closingCosts.intangibleTax + final.result.closingCosts.deedTax > 0, true);

  // A quote for another loan amount is not used.
  assert.equal(runRefinance(form, 7, blank, { first: quoteFor(form, loan + 50000, 1) }).result.closingCosts.formulaStatus === 'quoted', false);
});

test('one status covers both quotes', () => {
  const state = (status: 'off' | 'loading' | 'quoted' | 'needs_township' | 'unavailable') => ({ status, outcome: null });
  assert.equal(refinanceQuoteStatus(state('loading'), state('off'), false, false), 'loading');
  assert.equal(refinanceQuoteStatus(state('needs_township'), state('off'), false, false), 'needs_township');
  assert.equal(refinanceQuoteStatus(state('quoted'), state('off'), true, true), 'quoted');
  assert.equal(refinanceQuoteStatus(state('quoted'), state('loading'), true, false), 'loading');
  // A second quote that cannot be had leaves the first one applied.
  assert.equal(refinanceQuoteStatus(state('quoted'), state('unavailable'), true, false), 'quoted');
  assert.equal(refinanceQuoteStatus(state('quoted'), state('off'), false, false), 'unavailable');
});

test('a quoted refinance is saved as quoted, with the quoted figures', (t) => {
  frozen(t);
  const form = newYork();
  const blank = blankRefinanceRecord({ state: 'NY', now: clock });
  const formula = runRefinance(form, 7, blank);
  const first = quoteFor(form, Math.round(formula.result.finalLoanAmount), formula.result.closingCosts.intangibleTax);
  const saved = asStored(buildRefinanceRecord({ form, marketRate: 7, existing: blank, quotes: { first }, now: clock })) as unknown as Stored;
  assert.equal(refinanceSavedQuoted(saved as never), true);
  assert.equal(saved.scenarioData.closingFees.lendersTitle, 1400);
  assert.deepEqual(refinanceViewOnlyReasons(saved as never), []);
  // Opened again untouched, it shows what was saved without a new quote.
  assert.equal(savedRefinance(saved as never).result.closingCosts.closingCostsTotal, saved.scenarioData.closingFees.closingCostsTotal);
});

test('changing a refinance changes only what was changed', (t) => {
  frozen(t);
  const record = refinance.get('Conventional-flood-hoa')!;
  const form = { ...refiFormFromRecord(record), balance: 250_000, customRate: 6.125 };
  const again = asStored(buildRefinanceRecord({ form, marketRate: 7, existing: record, now: clock }));
  assert.equal(again.scenarioData.currentLoanBalance, 250_000);
  assert.equal(again.scenarioData.interestRate, 6.125);
  assert.equal(again.scenarioData.annualFloodIns, record.scenarioData.annualFloodIns);
  assert.equal(again.scenarioData.monthlyHoa, record.scenarioData.monthlyHoa);
  assert.deepEqual(again.scenarioData.customFees, record.scenarioData.customFees);
  assert.equal(getScenarioKind(again), 'refinance');
  assert.deepEqual(refinanceKept(record), ['flood insurance']);
});

test('a tax entered as a percent follows a new value, and a typed figure replaces it', (t) => {
  frozen(t);
  const record = refinance.get('Conventional-percentage-tax-ins')!;
  const before = getRefinanceInputsFromRecord(record)!;
  const form = refiFormFromRecord(record);
  const moved = runRefinance({ ...form, propertyValue: before.loan.propertyValue + 100_000 }, 7, record).groups;
  assert.equal(moved.property.annualTax, Math.round((before.loan.propertyValue + 100_000) * before.property.annualTaxRatePct! / 100));
  assert.equal(moved.property.annualTaxInputMode, 'percentage');
  const typed = runRefinance({ ...form, annualTax: 5000 }, 7, record).groups;
  assert.equal(typed.property.annualTax, 5000);
  assert.equal(typed.property.annualTaxInputMode, undefined);
  assert.equal(typed.property.annualInsInputMode, 'percentage');
});

test('a new refinance starts as the website starts one and saves as a refinance', (t) => {
  frozen(t);
  const blank = blankRefinanceRecord({ state: 'FL', now: clock });
  assert.deepEqual(asStored({ ...blank, resultSnapshot: null }), { ...refinance.get('blank-defaults')!, resultSnapshot: null });
  const form = { ...refiFormFromRecord(blank), propertyValue: 600_000, balance: 300_000, currentPayment: 2600 };
  assert.equal(form.customRate, null);
  const run = runRefinance(form, 6.5, blank);
  // The starting tax and insurance estimates follow the value until one is typed.
  assert.equal(run.groups.property.annualTax, 9000);
  assert.equal(run.groups.property.annualIns, 3000);
  assert.ok(run.groups.taxEstimated);
  assert.ok(run.result.finalLoanAmount > 300_000);
  assert.equal(refiCash(run.result).label, 'Cash to close');
  assert.ok(refiNotes(run, form).length > 0);
  const lines = shownLines(refiSections(run, form)[1].lines);
  assert.equal(lines[0].amount, run.result.finalLoanAmount);
  const saved = asStored(buildRefinanceRecord({ form, marketRate: 6.5, existing: blank, now: clock }));
  assert.equal(saved.scenarioData.interestRate, 6.5);
  assert.equal(saved.scenarioData.propertyValue, 600_000);
  assert.deepEqual(refinanceViewOnlyReasons(saved), []);
  assert.equal(refinanceName({ subjectAddress: ' 1 Example Way ' }), '1 Example Way Refi');
  assert.equal(refinanceName(null), 'Refinance Scenario');
});

test('a cash-out refinance shows the cash to the borrower', (t) => {
  frozen(t);
  const record = refinance.get('Conventional-cashout')!;
  const run = runRefinance(refiFormFromRecord(record), 7, record);
  assert.equal(refiCash(run.result).label, 'Cash to borrower');
  assert.equal(refiCash(run.result).amount, record.scenarioData.cashOutAmount);
});

test('changing a 2nd lien keeps the investor, fees, debts and income set on the website', (t) => {
  frozen(t);
  const record = secondLien.get('investor-loandepot')!;
  const form = { ...lienFormFromRecord(record), amount: 80_000, interestOnly: true };
  const again = asStored(buildSecondLienRecord({ form, existing: record, now: clock })) as Stored;
  assert.equal(again.scenarioData.secondLienAmount, 80_000);
  assert.equal(again.scenarioData.secondLienPaymentType, 'interest_only');
  assert.equal(again.scenarioData.closingFees.investor, 'loanDepot');
  assert.equal(again.scenarioData.closingFees.originationFee, record.scenarioData.closingFees.originationFee);
  assert.ok(secondLienKept(record).includes('investor fee sheet'));
  const withIncome = secondLien.get('income-and-debts')!;
  const kept = asStored(buildSecondLienRecord({ form: { ...lienFormFromRecord(withIncome), amount: 60_000 }, existing: withIncome, now: clock }));
  assert.equal(kept.qualificationState.monthlyIncome, withIncome.qualificationState.monthlyIncome);
  assert.ok(secondLienKept(withIncome).includes('income and debts'));
  assert.equal(getScenarioKind(kept), 'second_lien');
});

test('a new 2nd lien starts as the website starts one and warns over the limit', (t) => {
  frozen(t);
  const blank = blankSecondLienRecord({ state: 'FL', now: clock });
  assert.deepEqual(asStored({ ...blank, resultSnapshot: null }), { ...secondLien.get('blank-defaults')!, resultSnapshot: null });
  const form = { ...lienFormFromRecord(blank), propertyValue: 500_000, firstBalance: 400_000, firstPayment: 2400, amount: 75_000 };
  const run = runSecondLien(form, blank);
  assert.equal(run.result.cltv, 95);
  assert.match(lienNotes(run)[0], /over the 90% combined limit/);
  assert.equal(lienCash(run.result).label, 'Cash to borrower');
  assert.equal(shownLines(lienSections(run, form)[1].lines)[0].amount, 75_000);
  assert.equal(secondLienName({ subjectAddress: '1 Example Way' }), '1 Example Way 2nd Lien');
  assert.match(lienNotes(runSecondLien(lienFormFromRecord(blank), blank))[0], /Enter the 2nd lien amount/);
});

test('an imported refinance with answers but no totals opens for editing with worked-out numbers', () => {
  const record = {
    id: 'imported', name: 'Imported from XML', borrowerInputs: {}, qualificationState: {}, resultSnapshot: {},
    scenarioData: {
      scenarioKind: 'refinance', refinanceType: 'customLoanAmount', loanType: 'Conventional', propertyState: 'NY', county: 'Kings',
      propertyValue: 650000, salesPrice: 650000, customLoanAmount: 367601, loanAmount: 367601, interestRate: 7.25, termYears: 30,
      creditScore: 750, annualTax: 9000, annualIns: 2400, monthlyHoa: 0, downPaymentPct: 0, financedFeeRate: 0,
      calculatorState: { discountPoints: 1.253, sellerCredit: 0, sellerCreditType: 'amount', useDpa: false, xmlImport: { file: 'loan.xml' } },
    },
  } as unknown as Parameters<typeof savedRefinance>[0];
  assert.deepEqual(refinanceViewOnlyReasons(record), []);
  const { result } = savedRefinance(record);
  assert.ok(Number.isFinite(result.totalMonthlyPayment) && result.totalMonthlyPayment > 0);
  assert.ok(Number.isFinite(result.cashToClose));
  // Its discount points sit with the purchase settings; they are read from there, as on the website, and saved as the refinance's own.
  assert.equal(refiFormFromRecord(record).points, 1.253);
  assert.equal(Math.round(result.discountPointsAmount * 100) / 100, Math.round(367601 * 1.253) / 100);
  const again = asStored(buildRefinanceRecord({ form: refiFormFromRecord(record), marketRate: 0, existing: record, now: clock })) as unknown as Stored;
  assert.deepEqual(again.scenarioData.calculatorState.xmlImport, { file: 'loan.xml' });
  assert.equal(again.scenarioData.discountPoints, 1.253);
});

test('a 2nd lien outside Florida takes its taxes and recording charges from a quote priced as a refinance', () => {
  const base = blankSecondLienRecord({ state: 'NY' });
  const form = { ...lienFormFromRecord(base), propertyValue: 600000, firstBalance: 200000, amount: 80000, county: 'Suffolk' };
  const scenario = lienQuoteScenario(lienGroups(form, base), null, 'Islip');
  assert.deepEqual(scenario, {
    state: 'NY', county: 'Suffolk', city: null, township: 'Islip', loanAmount: 80000, salesPrice: 0,
    loanType: 'Conventional', transactionType: 'refinance',
  });
  assert.equal(lienQuoteScenario(lienGroups({ ...form, amount: 0 }, base)), null);
  assert.equal(lienQuoteScenario(lienGroups({ ...form, state: 'FL' }, base)), null);

  const quote = {
    state: 'NY', transactionType: 'refinance' as const, county: 'Suffolk', loanAmount: 80000, salesPrice: 0,
    lendersTitle: 900, ownersTitleBuyer: 0, mortgageTax: 640, buyerTransferTax: 0, sellerTransferTax: 0,
    titleAgentFees: 1200, recordingFees: 455,
    recordingFeeItems: [{ name: 'Mortgage Fee', amount: 355 }, { name: 'Affidavit Fee', amount: 100 }],
    mortgageTaxItems: [{ name: 'Mortgage Tax', amount: 640 }],
  };
  const plain = runSecondLien(form, base);
  const run = runSecondLien(form, base, quote);
  const fees = run.result.closingFees;
  assert.equal(fees.intangibleTax, 640);
  assert.equal(fees.deedTax, 0);
  assert.equal(fees.recordingFee, 455);
  // Title is not taken from the quote.
  assert.equal(fees.lendersTitle, plain.result.closingFees.lendersTitle);
  assert.equal(fees.titleClosingFee, plain.result.closingFees.titleClosingFee);
  assert.ok(plain.result.closingFees.intangibleTax !== 640);

  const details = lienSections(run, form)[1].lines.find((line) => line.label === 'Closing costs')?.details ?? [];
  const labels = details.filter((line) => !(line.hideZero && !line.amount)).map((line) => line.label);
  assert.ok(labels.includes('Mortgage Fee') && labels.includes('Affidavit Fee') && labels.includes('Mortgage Tax'));
  assert.ok(!labels.includes('Intangible tax') && !labels.includes('Doc stamps'));
  assert.ok(!lienNotes(run).some((note) => note.includes('Florida formulas')));
  assert.ok(lienNotes(plain).some((note) => note.includes('Florida formulas')));

  // Saved, the quoted amounts are what the website reads back.
  const saved = asStored(buildSecondLienRecord({ form, existing: base, quote, now: clock }));
  assert.deepEqual(secondLienViewOnlyReasons(saved), []);
  const reopened = runSecondLien(lienFormFromRecord(saved), saved);
  assert.equal(reopened.result.closingFees.closingCosts, fees.closingCosts);
  assert.equal(reopened.quote, null);

  // A quote for another amount, county or state is set aside.
  assert.equal(runSecondLien({ ...form, amount: 90000 }, base, quote).quote, null);
  assert.equal(runSecondLien({ ...form, county: 'Nassau' }, base, quote).quote, null);
  assert.equal(runSecondLien({ ...form, state: 'FL' }, base, quote).quote, null);
  assert.equal(lienFormFromRecord(saved).state, 'NY');
});

test('a saved 2nd lien asks for a new quote only when the amount, county or township changes', () => {
  const opened = { ...lienFormFromRecord(blankSecondLienRecord({ state: 'NY' })), amount: 80000, county: 'Suffolk' };
  assert.equal(lienNeedsQuote(opened, opened, false, false), false);
  assert.equal(lienNeedsQuote({ ...opened, rate: 8, monthlyHoa: 50 }, opened, false, false), false);
  assert.equal(lienNeedsQuote({ ...opened, amount: 85000 }, opened, false, false), true);
  assert.equal(lienNeedsQuote({ ...opened, county: 'Nassau' }, opened, false, false), true);
  assert.equal(lienNeedsQuote({ ...opened, state: 'NJ' }, opened, false, false), true);
  assert.equal(lienNeedsQuote(opened, opened, false, true), true);
  assert.equal(lienNeedsQuote(opened, opened, true, false), true);
});
