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
  refinanceName, refinanceViewOnlyReasons, runRefinance, savedRefinance,
} from './refinance';
import {
  blankSecondLienRecord, buildSecondLienRecord, lienCash, lienFormFromRecord, lienNotes, lienSections, runSecondLien,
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

test('a refinance with quoted title and tax figures opens view-only with its saved numbers', () => {
  const record = asStored(refinance.get('Conventional-other-state')!);
  record.scenarioData.closingCostFormulaStatus = 'quoted';
  assert.match(refinanceViewOnlyReasons(record)[0], /live quote/);
  const { result } = savedRefinance(record);
  assert.equal(result.totalMonthlyPayment, record.scenarioData.totalMonthlyPayment);
  assert.equal(result.closingCosts.closingCostsTotal, record.scenarioData.closingFees.closingCostsTotal);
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
      scenarioKind: 'refinance', refinanceType: 'custom', loanType: 'Conventional', propertyState: 'NY', county: 'Kings',
      propertyValue: 650000, salesPrice: 650000, customLoanAmount: 367601, loanAmount: 367601, interestRate: 7.25, termYears: 30,
      creditScore: 750, annualTax: 9000, annualIns: 2400, monthlyHoa: 0, downPaymentPct: 0, financedFeeRate: 0,
      calculatorState: { discountPoints: 0, sellerCredit: 0, sellerCreditType: 'amount', useDpa: false, xmlImport: { file: 'loan.xml' } },
    },
  } as unknown as Parameters<typeof savedRefinance>[0];
  assert.deepEqual(refinanceViewOnlyReasons(record), []);
  const { result } = savedRefinance(record);
  assert.ok(Number.isFinite(result.totalMonthlyPayment) && result.totalMonthlyPayment > 0);
  assert.ok(Number.isFinite(result.cashToClose));
  const again = asStored(buildRefinanceRecord({ form: refiFormFromRecord(record), marketRate: 0, existing: record, now: clock })) as unknown as Stored;
  assert.deepEqual(again.scenarioData.calculatorState.xmlImport, { file: 'loan.xml' });
});
