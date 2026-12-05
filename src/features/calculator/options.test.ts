import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FORM, MIN_DOWN, closingCostLines, runCalculator, withLoanType, type CalculatorForm } from './model';
import {
  MAX_OPTIONS, activeOption, addOption, addQuickOptions, compareRows, compareText, optionLabel, parsePrices, parseRates,
  readOptionSet, removeOption, setActiveForm, singleOption, type Computed,
} from './options';
import { shareText } from './shareText';
import { DEFAULT_FEES } from '../../lib/websiteMortgage/lib/mortgage/closingCostCalculator';
import { getRateForLoanType, parseRatesPayload } from '../../utils/rateService';

const form = (over: Partial<CalculatorForm> = {}): CalculatorForm => ({ ...DEFAULT_FORM, annualTax: 6000, ...over });
const computed = (forms: CalculatorForm[]): Computed[] =>
  forms.map((f, i) => ({ option: { id: String(i), form: f }, form: f, result: runCalculator(f, f.customRate ?? 7) }));

test('a new option copies the current one and becomes current', () => {
  const one = singleOption(form({ price: 500000 }));
  const two = addOption(one);
  assert.equal(two.options.length, 2);
  assert.equal(activeOption(two).form.price, 500000);
  assert.notEqual(two.activeId, one.activeId);
  const edited = setActiveForm(two, form({ price: 525000 }));
  assert.deepEqual(edited.options.map((o) => o.form.price), [500000, 525000]);
});

test('the set stops at seven and never drops below one', () => {
  let set = singleOption(form());
  for (let i = 0; i < 10; i++) set = addOption(set);
  assert.equal(set.options.length, MAX_OPTIONS);
  for (let i = 0; i < 10; i++) set = removeOption(set, set.activeId);
  assert.equal(set.options.length, 1);
  assert.equal(set.activeId, set.options[0].id);
});

test('removing the current option moves to its neighbor', () => {
  let set = addOption(addOption(singleOption(form())));
  const [a, b, c] = set.options.map((o) => o.id);
  set = removeOption({ ...set, activeId: b }, b);
  assert.equal(set.activeId, c);
  set = removeOption(set, c);
  assert.equal(set.activeId, a);
});

test('saved options are read back; a single saved estimate becomes option A', () => {
  const set = addOption(singleOption(form({ loanType: 'USDA', downValue: 0 })));
  const back = readOptionSet(JSON.stringify(set), null, null);
  assert.equal(back.options.length, 2);
  assert.equal(back.activeId, set.activeId);
  assert.equal(back.options[0].form.loanType, 'USDA');

  const migrated = readOptionSet(null, JSON.stringify(form({ price: 610000 })), null);
  assert.equal(migrated.options.length, 1);
  assert.equal(migrated.options[0].form.price, 610000);
  for (const junk of ['{', '{"options":[]}', '{"options":[{"form":{}}]}', 'null']) {
    assert.equal(readOptionSet(junk, null, null).options.length, 1, junk);
  }
});

test('prices and rates are read the way the website reads them', () => {
  assert.deepEqual(parsePrices('425k, 450k 475,000').values, [425000, 450000, 475000]);
  assert.deepEqual(parsePrices('250k,256k').values, [250000, 256000]);
  assert.deepEqual(parsePrices('$1.2m; 425').values, [1200000, 425000]);
  assert.match(parsePrices('abc').error ?? '', /not a price/);
  assert.deepEqual(parseRates('6.875, 7%').values, [6.875, 7]);
  assert.match(parseRates('45').error ?? '', /not a rate/);
});

test('quick options make one option per price and rate, after the existing ones', () => {
  const start = singleOption(form({ price: 400000, annualTax: 6000 }));
  const { set, error } = addQuickOptions(start, '450k, 425k', '6.5, 7');
  assert.equal(error, null);
  assert.equal(set.options.length, 5);
  assert.deepEqual(set.options.slice(1).map((o) => [o.form.price, o.form.customRate]), [
    [450000, 6.5], [450000, 7], [425000, 6.5], [425000, 7],
  ]);
  // The lowest listed price keeps the typed tax; the next one up adds 5%.
  assert.equal(set.options[3].form.annualTax, 6000);
  assert.equal(set.options[1].form.annualTax, 6300);
  assert.equal(set.activeId, set.options[1].id);
});

test('quick options keep an estimated tax estimated and a dollar down payment proportional', () => {
  const start = singleOption({ ...DEFAULT_FORM, price: 400000, downMode: 'dollar', downValue: 40000 });
  const { set } = addQuickOptions(start, '500k', '');
  const added = set.options[1].form;
  assert.equal(added.annualTax, null);
  assert.equal(added.downMode, 'percent');
  assert.equal(added.downValue, 10);
  assert.equal(added.customRate, null);
});

test('quick options refuse more than there is room for, and empty input', () => {
  const start = singleOption(form());
  assert.match(addQuickOptions(start, '', '').error ?? '', /at least one/);
  const refused = addQuickOptions(start, '400k, 425k, 450k', '6, 6.5, 7');
  assert.match(refused.error ?? '', /9 new options and there is room for 6/);
  assert.equal(refused.set, start);
});

test('the comparison has one value per option and hides rows that are zero everywhere', () => {
  const items = computed([form(), form({ loanType: 'FHA', downValue: 3.5 }), form({ loanType: 'VA', downValue: 0 })]);
  const rows = compareRows(items);
  for (const row of rows) if (row.kind === 'value') assert.equal(row.values.length, 3, row.label);
  const labels = rows.flatMap((row) => (row.kind === 'value' ? [row.label] : []));
  assert.ok(labels.includes('Financed fee'));
  assert.ok(!labels.includes('HOA'));
  assert.ok(!labels.includes('Seller credit'));
  const payment = rows.find((row) => row.kind === 'value' && row.label === 'Payment');
  assert.ok(payment && payment.kind === 'value' && payment.strong);
  const text = compareText(items);
  assert.match(text, /Option A: \$450,000, Conventional/);
  assert.match(text, /Option C: \$450,000, VA/);
  assert.match(text, /not a commitment to lend/);
});

test('USDA adds the 1% guarantee fee to the loan, or to cash when paid at closing', () => {
  const usda = withLoanType(form(), 'USDA');
  assert.equal(usda.downValue, 0);
  const financed = runCalculator(usda, 6.5);
  assert.equal(Math.round(financed.effectiveLoan), Math.round(450000 / 0.99));
  assert.equal(Math.round(financed.financedFee), Math.round(450000 / 0.99) - 450000);
  assert.ok(financed.monthlyMI > 0);
  assert.match(financed.notes.join(' '), /property eligibility/);

  const cash = runCalculator({ ...usda, usdaFeeCash: true }, 6.5);
  assert.equal(cash.effectiveLoan, 450000);
  assert.equal(cash.financedFee, 0);
  assert.equal(cash.closingCosts.usdaCashGuaranteeFee, 4500);
  assert.ok(cash.closingCosts.cashToClose > financed.closingCosts.cashToClose + 4000);
  for (const r of [financed, cash]) {
    const lines = closingCostLines(r, DEFAULT_FEES as unknown as Record<string, number>);
    assert.ok(Math.abs(lines.reduce((sum, [, amount]) => sum + amount, 0) - r.closingCosts.closingCostsTotal) < 0.01);
  }
  assert.match(shareText(usda, financed), /USDA guarantee fee: \$4,545 \(financed\)/);
  assert.match(shareText(usda, financed), /USDA Annual Fee/);
});

test('USDA is 30 years only; Non-QM starts at 20% down; Jumbo and Non-QM carry no MI', () => {
  assert.equal(withLoanType(form({ termYears: 15 }), 'USDA').termYears, 30);
  assert.equal(withLoanType(form({ termYears: 15 }), 'Jumbo').termYears, 15);
  const dscr = withLoanType(form(), 'DSCR');
  assert.equal(dscr.downValue, MIN_DOWN.DSCR);
  assert.equal(runCalculator(dscr, 7.5).monthlyMI, 0);
  assert.equal(runCalculator(withLoanType(form({ price: 1500000 }), 'Jumbo'), 7).monthlyMI, 0);
  assert.equal(optionLabel(dscr), '$450k Non-QM');
  assert.match(shareText(dscr, runCalculator(dscr, 7.5)), /Type: Non-QM/);
});

test('each loan type gets a starting rate, with or without live rates', () => {
  const live = parseRatesPayload({ conventional30: { noteRate: 6.5 }, fha30: { noteRate: 6.25 }, va30: { noteRate: 6 } });
  assert.equal(getRateForLoanType(live, 'Jumbo'), 6.5);
  assert.equal(getRateForLoanType(live, 'DSCR'), 6.5);
  assert.equal(getRateForLoanType(live, 'USDA'), 6.25);
  const withUsda = parseRatesPayload({ conventional30: { noteRate: 6.5 }, fha30: { noteRate: 6.25 }, va30: { noteRate: 6 }, usda30: { noteRate: 6.1 } });
  assert.equal(getRateForLoanType(withUsda, 'USDA'), 6.1);
  for (const type of ['Conventional', 'FHA', 'VA', 'USDA', 'DSCR', 'Jumbo'] as const) assert.ok(getRateForLoanType(null, type) > 0);
});
