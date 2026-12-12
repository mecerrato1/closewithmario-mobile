import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeScenario } from '../../lib/websiteMortgage/lib/mortgage/computeScenario';
import {
  getComputeInputsFromScenarioRecord,
  getPurchaseScenarioFeatures,
} from '../../lib/websiteMortgage/lib/mortgage/scenarioRecord';
import { RECORD_GOLDEN_CLOCK } from '../../lib/websiteMortgage/lib/mortgage/scenarioRecordGoldenCases.fixture';
import {
  buildLeadRecord, formFromRecord, keptFromWebsite, newLeadRecord, runLeadScenario, savedResult, scenarioNameFor, viewOnlyReasons,
  type SavedRecord,
} from './leadScenario';
import { DEFAULT_FORM, withCounty, withLoanType, withState } from './model';

process.env.TZ = 'America/New_York';

type Stored = Record<'scenarioData' | 'borrowerInputs' | 'qualificationState' | 'resultSnapshot', Record<string, any>>;
const golden: { cases: { id: string; record: Stored }[] } = JSON.parse(
  readFileSync(join(process.cwd(), 'src/lib/websiteMortgage/lib/mortgage/__fixtures__/scenario-record-golden.json'), 'utf8'),
);
const clock = new Date(RECORD_GOLDEN_CLOCK);
const freeze = (t: { mock: { timers: { enable: (options: { apis: ['Date']; now: number }) => void } } }) =>
  t.mock.timers.enable({ apis: ['Date'], now: clock.getTime() });
const asStored = <T>(value: T) => JSON.parse(JSON.stringify(value)) as T;
const record = (id: string) => golden.cases.find((item) => item.id === id)!.record;
const MARKET = 6.5;

test('every website record opens for editing with the website numbers, or opens view-only', (t) => {
  freeze(t);
  let editable = 0;
  for (const { id, record: saved } of golden.cases) {
    if (viewOnlyReasons(saved, MARKET).length > 0) continue;
    editable += 1;
    if (!(saved.scenarioData.interestRate > 0)) continue;
    const website = computeScenario(getComputeInputsFromScenarioRecord(saved)!);
    const app = runLeadScenario(formFromRecord(saved), MARKET, saved);
    assert.equal(app.totalPayment, website.totalPayment, `${id} payment`);
    assert.equal(app.closingCosts.cashToClose, website.closingCosts.cashToClose, `${id} cash to close`);
  }
  assert.ok(editable >= 50, `${editable} editable`);
});

test('what the app cannot show is opened view-only instead of being rewritten', (t) => {
  freeze(t);
  // A partly financed USDA fee.
  assert.equal(viewOnlyReasons(record('USDA-partial-fee-student-loan'), MARKET).length, 1);
  // Its totals are the website's own, including the part of the fee paid in cash.
  const partial = record('USDA-partial-fee-student-loan');
  assert.equal(savedResult(partial, formFromRecord(partial)).totalPayment, partial.resultSnapshot.totalPayment);
  assert.equal(savedResult(partial, formFromRecord(partial)).closingCosts.cashToClose, partial.resultSnapshot.cashToClose);
  const refinance = { ...record('Conventional-blank-defaults'), scenarioData: { scenarioKind: 'refinance' } };
  assert.match(viewOnlyReasons(refinance, MARKET)[0], /Refinance/);
});

test('a scenario saved before the website added newer fields still opens for editing', (t) => {
  freeze(t);
  // As the website saved scenarios in mid-2026: no grant, flood insurance or property
  // state, and the seller credit as text. Saving fills these in with what their absence meant.
  const older = asStored(record('Conventional-blank-defaults'));
  for (const part of [older.scenarioData, older.scenarioData.calculatorState, older.borrowerInputs]) {
    delete part.grant;
    delete part.annualFloodIns;
  }
  delete older.scenarioData.propertyState;
  older.scenarioData.calculatorState.sellerCredit = '0';
  assert.deepEqual(viewOnlyReasons(older, MARKET), []);

  // A real grant is not an empty value: it is kept as the website saved it.
  const funded = asStored(older);
  funded.scenarioData.calculatorState.grant = 5000;
  funded.borrowerInputs.grant = 5000;
  assert.deepEqual(viewOnlyReasons(funded, MARKET), []);
  assert.ok(keptFromWebsite(funded).includes('grant'));
});

test('changing the price keeps the buydown, income and debts, and saves the numbers shown', (t) => {
  freeze(t);
  const saved = record('Conventional-buydown-2/1');
  assert.deepEqual(viewOnlyReasons(saved, MARKET), []);
  assert.ok(keptFromWebsite(saved).includes('temporary buydown'));
  assert.ok(keptFromWebsite(saved).includes('income and debts'));

  const form = { ...formFromRecord(saved), price: saved.scenarioData.salesPrice + 25000 };
  const next = asStored(buildLeadRecord({ form, marketRate: MARKET, existing: saved, now: clock }));
  const shown = runLeadScenario(form, MARKET, saved);

  assert.equal(next.scenarioData.salesPrice, form.price);
  assert.equal((next.scenarioData.calculatorState as any).buydownPlan, '2/1');
  assert.equal(next.qualificationState.monthlyIncome, saved.qualificationState.monthlyIncome);
  assert.equal(next.borrowerInputs.carPayment, saved.borrowerInputs.carPayment);
  assert.equal(next.scenarioData.interestRate, saved.scenarioData.interestRate);
  assert.equal(next.resultSnapshot.totalPayment, shown.totalPayment);
  assert.equal(next.resultSnapshot.cashToClose, shown.closingCosts.cashToClose);
  assert.ok(getPurchaseScenarioFeatures(next).buydown);
});

test('a new scenario is the website blank scenario with the answers from the screen', (t) => {
  freeze(t);
  const form = { ...withLoanType(DEFAULT_FORM, 'FHA'), price: 380000, annualTax: 5100 };
  const created = asStored(newLeadRecord({ form, marketRate: MARKET, lead: { subjectCity: 'Sample City' }, now: clock }));

  assert.equal(created.scenarioData.loanType, 'FHA');
  assert.equal(created.scenarioData.salesPrice, 380000);
  assert.equal(created.scenarioData.downPaymentPct, 3.5);
  assert.equal(created.scenarioData.interestRate, MARKET);
  assert.equal(created.scenarioData.annualTax, 5100);
  assert.equal(created.scenarioData.propertyState, 'FL');
  assert.equal(created.scenarioData.county, 'Broward');
  assert.ok((created.scenarioData.maxDti as number) > 0);
  assert.equal(created.resultSnapshot.totalPayment, runCalculatorTotal(created));
  // Saving it again without touching anything changes nothing that was entered.
  assert.deepEqual(viewOnlyReasons(created, MARKET), []);
  assert.deepEqual(formFromRecord(created), { ...form, downMode: 'percent', customRate: MARKET });
  assert.equal(scenarioNameFor(form), '380k');
  assert.equal(scenarioNameFor(form, '350k'), '380k');
  assert.equal(scenarioNameFor(form, 'Condo on 5th'), undefined);
});

function runCalculatorTotal(saved: SavedRecord) {
  return runLeadScenario(formFromRecord(saved), MARKET, saved).totalPayment;
}

test('a property outside Florida opens for editing in its own state', (t) => {
  freeze(t);
  const saved = record('Conventional-out-of-state');
  assert.deepEqual(viewOnlyReasons(saved, MARKET), []);
  const form = formFromRecord(saved);
  assert.equal(form.state, saved.scenarioData.propertyState);
  assert.notEqual(form.state, 'FL');
  const website = computeScenario(getComputeInputsFromScenarioRecord(saved)!);
  assert.equal(runLeadScenario(form, MARKET, saved).closingCosts.cashToClose, website.closingCosts.cashToClose);
});

test('a live quote and the township it was priced for are saved where the website keeps them', (t) => {
  freeze(t);
  const saved = record('Conventional-out-of-state');
  const form = { ...formFromRecord(saved), township: 'Springfield' };
  const formula = runLeadScenario(form, MARKET, saved, null);
  const quote = {
    state: form.state, transactionType: 'purchase' as const, lendersTitle: 1234.56, ownersTitleBuyer: 0, mortgageTax: 321,
    buyerTransferTax: 0, sellerTransferTax: 0, titleAgentFees: 900, recordingFees: 150,
    county: form.county, loanAmount: Math.round(formula.effectiveLoan), salesPrice: form.price, retrievedAt: '2026-12-06T12:00:00.000Z',
  };
  const shown = runLeadScenario(form, MARKET, saved, quote);
  assert.equal(shown.closingCosts.formulaStatus, 'quoted');
  assert.equal(shown.closingCosts.lendersTitle, 1234.56);

  const next = asStored(buildLeadRecord({ form, marketRate: MARKET, existing: saved, now: clock, quote }));
  const state = next.scenarioData.calculatorState as any;
  assert.equal(state.closingCostTownship, 'Springfield');
  assert.deepEqual(state.externalStateCosts, quote);
  assert.equal(next.resultSnapshot.cashToClose, shown.closingCosts.cashToClose);
  // Opened again, the saved quote still applies and the township is remembered.
  assert.equal(formFromRecord(next).township, 'Springfield');
  assert.equal(runLeadScenario(formFromRecord(next), MARKET, next).closingCosts.formulaStatus, 'quoted');
  // A quote priced on other numbers is never used.
  assert.notEqual(runLeadScenario({ ...form, price: form.price + 10000 }, MARKET, next).closingCosts.formulaStatus, 'quoted');
});

test('moving a new scenario to another state saves that state and drops Florida programs', (t) => {
  freeze(t);
  const florida = { ...DEFAULT_FORM, assistance: [{ program: 'FL Assist 10k Bond' as const, option: 0 }] };
  const form = withCounty(withState(florida, 'GA'), 'Lee County, Georgia');
  assert.equal(form.county, 'Lee County, Georgia');
  assert.deepEqual(form.assistance, []);
  assert.equal(withState(florida, 'GA').county, '');
  assert.equal(withState(form, 'FL').county, 'Broward');
  const next = asStored(newLeadRecord({ form, marketRate: MARKET, now: clock }));
  assert.equal(next.scenarioData.propertyState, 'GA');
  assert.equal(next.scenarioData.county, 'Lee County, Georgia');
  assert.deepEqual(viewOnlyReasons(next, MARKET), []);
  assert.equal(formFromRecord(next).state, 'GA');
});
