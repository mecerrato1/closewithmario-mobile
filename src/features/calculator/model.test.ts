import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FORM, closingCostLines, formatMoney, pressKey, runCalculator, withCounty, withLoanType, clampDown, yearlyTax,
  type CalculatorForm,
} from './model';
import { readForm } from './storage';
import { shareText } from './shareText';
import { DEFAULT_FEES } from '../../lib/websiteMortgage/lib/mortgage/closingCostCalculator';

const form = (over: Partial<CalculatorForm> = {}): CalculatorForm => ({ ...DEFAULT_FORM, annualTax: 6000, ...over });
const rounded = (n: number) => Math.round(n);

// Expected figures are the website's own for the same inputs at 7.375%.
test('matches Scenario Builder without assistance', () => {
  const r = runCalculator(form(), 7.375);
  assert.equal(rounded(r.totalPayment), 3969);
  assert.equal(rounded(r.closingCosts.cashToClose), 29413);
  assert.equal(r.cltv, 97);
});

test('PHCD keeps the buyer at 1% and lowers the loan', () => {
  const r = runCalculator(form({ assistance: [{ program: 'PHCD', option: 0 }], county: 'Miami-Dade' }), 7.375);
  assert.equal(rounded(r.closingCosts.cashToClose), 4500);
  assert.ok(r.effectiveLoan < r.baseLoan);
  assert.ok(r.cltv <= 105);
  assert.match(r.notes.join(' '), /Minimum from the buyer for PHCD: \$4,500/);
});

test('Hometown Heroes and FL Plus follow the loan amount', () => {
  const heroes = (price: number) => runCalculator(form({ price, loanType: 'FHA', downValue: 3.5, assistance: [{ program: 'Hometown Heroes TBA', option: 0 }] }), 7);
  assert.ok(heroes(500000).assistanceAmounts[0] > heroes(300000).assistanceAmounts[0]);
  const plus = (option: number) => runCalculator(form({ assistance: [{ program: 'FL Plus TBA 3% 4% 5%', option }] }), 7).assistanceAmounts[0];
  assert.equal(plus(0), Math.round(436500 * 0.03));
  assert.equal(plus(2), Math.round(436500 * 0.05));
});

test('a program with no amount chosen yet changes nothing', () => {
  const r = runCalculator(form({ assistance: [{ program: 'Broward County HPA', option: 0 }] }), 7.375);
  assert.equal(r.dpaTotalAmount, 0);
  assert.equal(rounded(r.closingCosts.cashToClose), 29413);
});

test('closing-cost lines add up to the total', () => {
  for (const county of ['Broward', 'Orange']) {
    const r = runCalculator(form({ county, assistance: [{ program: 'FL Assist 10k TBA', option: 0 }] }), 7);
    const sum = closingCostLines(r, DEFAULT_FEES as unknown as Record<string, number>).reduce((total, [, amount]) => total + amount, 0);
    assert.ok(Math.abs(sum - r.closingCosts.closingCostsTotal) < 0.01, `${county}: ${sum} vs ${r.closingCosts.closingCostsTotal}`);
  }
});

test('changing loan type or county resets what no longer applies', () => {
  const fha = withLoanType(form({ downMode: 'dollar', downValue: 50000, customRate: 6 }), 'FHA');
  assert.deepEqual([fha.downMode, fha.downValue, fha.customRate], ['percent', 3.5, null]);
  assert.deepEqual(withCounty(form({ assistance: [{ program: 'Tamarac DPA', option: 0 }] }), 'Orange').assistance, []);
});

test('down payment stays between the minimum and the price', () => {
  assert.equal(clampDown(form({ downValue: 1 })).downValue, 3);
  assert.equal(clampDown(form({ downMode: 'dollar', downValue: 100 })).downValue, 13500);
  assert.equal(clampDown(form({ downValue: 40 })).downValue, 40);
});

test('property tax follows the price until one is typed', () => {
  const estimated = form({ annualTax: null });
  assert.equal(yearlyTax(estimated), 6750);
  assert.equal(yearlyTax({ ...estimated, price: 300000 }), 4500);
  assert.equal(runCalculator(estimated, 7.375).monthlyTax, 562.5);
  assert.equal(yearlyTax(form({ annualTax: 0 })), 0);
  assert.equal(readForm(JSON.stringify(estimated), null).annualTax, null);
  assert.equal(readForm(null, JSON.stringify({ annualTax: '6,000' })).annualTax, null);
});

test('number pad', () => {
  assert.equal(pressKey('0', '5', 0), '5');
  assert.equal(pressKey('45', '.', 0), '45');
  assert.equal(pressKey('', '.', 3), '0.');
  assert.equal(pressKey('7.375', '5', 3), '7.375');
  assert.equal(pressKey('450', 'delete', 0), '45');
});

test('money formatting', () => {
  assert.equal(formatMoney(29413.4), '$29,413');
  assert.equal(formatMoney(-5561), '-$5,561');
  assert.equal(formatMoney(-0.001, true), '$0.00');
});

test('reads what the old calculator saved', () => {
  const old = readForm(null, JSON.stringify({ price: '525,000', loanType: 'FHA', downPct: '5', annualTax: '7,000', customRate: '6.5', dpaEntries: [{ id: 'x' }] }));
  assert.deepEqual([old.price, old.loanType, old.downValue, old.annualTax, old.customRate, old.assistance.length], [525000, 'FHA', 5, 7000, 6.5, 0]);
  assert.deepEqual(readForm('not json', null), DEFAULT_FORM);
  assert.deepEqual(readForm(null, null), DEFAULT_FORM);
  const saved = form({ discountPoints: 1, assistance: [{ program: 'FL Assist 10k TBA', option: 0 }] });
  assert.deepEqual(readForm(JSON.stringify(saved), null), saved);
});

test('borrower text carries the figures and the disclaimer', () => {
  const f = form();
  const text = shareText(f, runCalculator(f, 7.375));
  assert.match(text, /Monthly Payment: \$3,969/);
  assert.match(text, /Cash to Close: \$29,41/);
  assert.match(text, /not a commitment to lend/);
});
