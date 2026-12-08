import test from 'node:test';
import assert from 'node:assert/strict';
import {
  US_STATES, buildQuoteRequest, chooseTownship, quotesEnabled, readQuote, shortCountyName, stateCodeOf, stateCostNote, floridaStandInNote,
  toQuoteCounty, type QuoteScenario,
} from './places';
import { fetchCounties, loadQuote, resetQuoteCachesForTests, type Post } from './quoteApi';
import { scenarioKey, statusOf } from './useQuotes';
import { closingCostLines, liveCostLabels, readableForm } from './placesTestHelpers';

const scenario: QuoteScenario = {
  state: 'GA', county: 'Lee County, Georgia', loanAmount: 388000.4, salesPrice: 400000, loanType: 'Jumbo',
};
const quote = {
  provider: 'lodestar', state: 'GA', county: 'Lee', township: 'All Townships', transactionType: 'purchase',
  lendersTitle: 1100.5, ownersTitleBuyer: 0, ownersTitleSeller: 900, mortgageTax: 1164, buyerTransferTax: 0,
  sellerTransferTax: 400, recordingFees: 50, settlementFee: 500, titleAgentFeesBuyer: 750,
  titleAgentFeeItems: [{ name: 'Settlement fee', amount: 500 }, { name: 'Search', amount: 250 }],
  retrievedAt: '2026-12-06T12:00:00.000Z',
};

test('every state is listed once, and names or codes are understood', () => {
  assert.equal(new Set(US_STATES.map((state) => state.code)).size, 52);
  assert.equal(stateCodeOf(' georgia '), 'GA');
  assert.equal(stateCodeOf('fl'), 'FL');
  assert.equal(stateCodeOf('Atlantis'), null);
  assert.equal(stateCodeOf(null), null);
});

test('counties read like the Florida list and are sent to the quote service by bare name', () => {
  assert.equal(shortCountyName('Mecklenburg County, North Carolina'), 'Mecklenburg');
  assert.equal(shortCountyName('Richmond city, Virginia'), 'Richmond city');
  assert.equal(shortCountyName('Broward'), 'Broward');
  assert.equal(toQuoteCounty('Orleans Parish, Louisiana'), 'Orleans');
  assert.equal(toQuoteCounty('Lee County, Georgia'), 'Lee');
});

test('quotes are off unless the build turns them on', () => {
  assert.equal(quotesEnabled(undefined), false);
  assert.equal(quotesEnabled('false'), false);
  assert.equal(quotesEnabled(' TRUE '), true);
  assert.equal(stateCostNote('FL', true).text, 'Florida formulas');
  assert.equal(stateCostNote('NY', true).text, 'Live quote');
  assert.equal(stateCostNote('GA', false).text, 'Reviewed formulas');
  assert.equal(stateCostNote('TX', false).tone, 'warn');
  assert.equal(stateCostNote('NY', false).text, 'Uses Florida formulas');
});

test('a quote is asked for only outside Florida, with a county, a price and a loan', () => {
  assert.deepEqual(buildQuoteRequest(scenario), {
    state: 'GA', county: 'Lee', transactionType: 'purchase', loanAmount: 388000, purchasePrice: 400000, loanType: 'Conventional',
  });
  assert.equal(buildQuoteRequest({ ...scenario, state: 'FL' }), null);
  assert.equal(buildQuoteRequest({ ...scenario, county: '' }), null);
  assert.equal(buildQuoteRequest({ ...scenario, loanAmount: 0 }), null);
  assert.equal(buildQuoteRequest({ ...scenario, loanType: 'FHA' })?.loanType, 'FHA');
});

test('the township is the one picked, then the city, then county-wide, else it must be chosen', () => {
  const list = ['All Townships', 'Leesburg', 'Smithville'];
  assert.equal(chooseTownship(list, 'Leesburg', 'smithville'), 'Smithville');
  assert.equal(chooseTownship(list, ' leesburg '), 'Leesburg');
  assert.equal(chooseTownship(list, 'Elsewhere'), 'All Townships');
  assert.equal(chooseTownship(['Leesburg', 'Smithville'], 'Elsewhere'), null);
  assert.equal(chooseTownship(['Leesburg']), 'Leesburg');
});

test('a reply is read into the amounts the math uses, and anything else is refused', () => {
  const costs = readQuote(quote, scenario)!;
  assert.equal(costs.titleAgentFees, 750);
  assert.equal(costs.lendersTitle, 1100.5);
  assert.equal(costs.county, 'Lee County, Georgia');
  assert.equal(costs.loanAmount, 388000);
  assert.equal(costs.titleAgentFeeItems?.length, 2);
  assert.equal(readQuote({ ...quote, lendersTitle: 'free' }, scenario), null);
  assert.equal(readQuote({ ...quote, transactionType: 'refinance' }, scenario), null);
  assert.equal(readQuote(null, scenario), null);
});

test('one search is spent per scenario, and a county with several townships waits for a choice', async () => {
  resetQuoteCachesForTests();
  const sent: any[] = [];
  const send: Post = async (body: any) => {
    sent.push(body);
    if (body.operation === 'townships') {
      return { ok: true, data: { ok: true, state: 'GA', county: body.input.county, townships: body.input.county === 'Lee' ? ['All Townships', 'Leesburg'] : ['North', 'South'] } };
    }
    return { ok: true, data: { ok: true, quote } };
  };
  const first = await loadQuote(scenario, send);
  const again = await loadQuote(scenario, send);
  assert.equal(first.costs?.lendersTitle, 1100.5);
  assert.equal(first.township, 'All Townships');
  assert.deepEqual(again.costs, first.costs);
  assert.deepEqual(sent.map((body) => body.operation), ['townships', 'quote']);
  assert.equal(sent[1].input.township, 'All Townships');
  assert.equal(sent[1].input.county, 'Lee');
  assert.equal(statusOf(scenario, first, true).status, 'quoted');

  const split = { ...scenario, county: 'Cobb County, Georgia' };
  const waiting = await loadQuote(split, send);
  assert.equal(waiting.costs, null);
  assert.deepEqual(waiting.townships, ['North', 'South']);
  assert.equal(statusOf(split, waiting, true).status, 'needs_township');
  assert.equal(sent.filter((body) => body.operation === 'quote').length, 1);
  const picked = await loadQuote({ ...split, township: 'South' }, send);
  assert.equal(picked.township, 'South');
  assert.equal(sent.filter((body) => body.operation === 'quote').length, 2);
  assert.notEqual(scenarioKey(split), scenarioKey({ ...split, township: 'South' }));
});

test('a failure keeps the built-in estimate, and "not set up" stops asking', async () => {
  resetQuoteCachesForTests();
  let calls = 0;
  const down: Post = async () => { calls += 1; return { ok: false, data: { ok: false, code: 'unavailable' } }; };
  const failed = await loadQuote(scenario, down);
  assert.equal(failed.costs, null);
  assert.equal(statusOf(scenario, failed, true).status, 'unavailable');

  resetQuoteCachesForTests();
  calls = 0;
  const unset: Post = async () => { calls += 1; return { ok: false, data: { ok: false, code: 'not_configured' } }; };
  await loadQuote(scenario, unset);
  await loadQuote({ ...scenario, salesPrice: 410000 }, unset);
  assert.equal(calls, 1);
  resetQuoteCachesForTests();
});

test('no quote for Florida, USDA or when quotes are off', () => {
  assert.equal(statusOf({ ...scenario, state: 'FL' }, undefined, true).status, 'off');
  assert.equal(statusOf({ ...scenario, loanType: 'USDA' }, undefined, true).status, 'off');
  assert.equal(statusOf(scenario, undefined, false).status, 'off');
  assert.equal(statusOf(scenario, undefined, true).status, 'loading');
  assert.equal(statusOf({ ...scenario, county: '' }, undefined, true).status, 'needs_county');
});

test('a state\'s counties come from the website, sorted, and a failure can be retried', async () => {
  resetQuoteCachesForTests();
  let calls = 0;
  const request = (async () => {
    calls += 1;
    if (calls === 1) return { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => ({ counties: [{ name: 'Lee County, Georgia' }, { name: 'Cobb County, Georgia' }] }) };
  }) as unknown as typeof fetch;
  await assert.rejects(fetchCounties('GA', request), /county list/);
  assert.deepEqual(await fetchCounties('GA', request), ['Cobb County, Georgia', 'Lee County, Georgia']);
  await fetchCounties('GA', request);
  assert.equal(calls, 2);
  resetQuoteCachesForTests();
});

test('a saved form from before other states were offered is Florida, and a quoted breakdown names its lines', () => {
  assert.equal(readableForm('{"county":"Orange","price":300000}').state, 'FL');
  const other = readableForm('{"state":"GA","county":"","township":"Leesburg"}');
  assert.deepEqual([other.state, other.county, other.township], ['GA', '', 'Leesburg']);
  assert.equal(readableForm('{"state":"ZZ"}').state, 'FL');
  const lines = closingCostLines(true);
  assert.ok(lines.some(([label]) => label === 'Title agent fees (quoted)'));
  assert.ok(!lines.some(([label]) => label === 'Title search'));
  assert.ok(closingCostLines(false).some(([label]) => label === 'Title search'));
});

test('a quote that names its taxes shows each one, and one that does not keeps the single lines', () => {
  const named = readQuote({
    ...quote,
    mortgageTaxItems: [{ name: 'MortgageTax', amount: quote.mortgageTax }],
    buyerTransferTaxItems: [{ name: 'MansionTax', amount: 12000 }, { name: 7, amount: 1 }],
  }, scenario)!;
  assert.deepEqual(named.buyerTransferTaxItems, [{ name: 'MansionTax', amount: 12000 }]);
  assert.equal(readQuote(quote, scenario)!.buyerTransferTaxItems, undefined);

  const labels = (extra?: Record<string, unknown>) => closingCostLines(true, extra).map(([label]) => label);
  const withNames = labels({
    buyerTransferTax: 12500,
    buyerTransferTaxItems: [{ name: 'MansionTax', amount: 12000 }, { name: 'transfer_tax', amount: 500 }],
    mortgageTaxItems: [{ name: 'MortgageTax', amount: 1164 }],
  });
  assert.ok(withNames.includes('Mansion tax') && withNames.includes('Transfer tax') && withNames.includes('Mortgage tax'));
  // Names that do not add up to the total are not shown.
  const wrong = labels({ buyerTransferTax: 12500, buyerTransferTaxItems: [{ name: 'MansionTax', amount: 12000 }] });
  assert.ok(wrong.includes('Transfer tax') && !wrong.includes('Mansion tax'));
  assert.ok(labels().includes('Mortgage tax'));
});

test('quoted title agent and recording charges are listed by name when the names cover the amount', () => {
  const named = closingCostLines(true, {
    titleAgentFeeItems: [{ name: 'Settlement fee', amount: 500 }, { name: 'Title search', amount: 250 }],
    recordingFeeItems: [{ name: 'Mortgage recording', amount: 50 }],
  });
  assert.deepEqual(named.filter(([label]) => ['Settlement fee', 'Title search', 'Mortgage recording'].includes(label)),
    [['Settlement fee', 500], ['Title search', 250], ['Mortgage recording', 50]]);
  assert.ok(!named.some(([label]) => /quoted/.test(label)));
  // Names that do not add up to the amount are not shown: the one quoted line stays.
  const short = closingCostLines(true, { titleAgentFeeItems: [{ name: 'Settlement fee', amount: 500 }] });
  assert.deepEqual(short.find(([label]) => label === 'Title agent fees (quoted)'), ['Title agent fees (quoted)', 750]);
});

test('only the lines a live quote supplied are marked live', () => {
  const live = liveCostLabels(true, {
    titleAgentFees: 500, titleAgentFeeItems: [{ name: 'Settlement fee', amount: 500 }],
    recordingFees: 120, recordingFeeItems: [{ name: 'Mortgage Fee', amount: 120 }],
  });
  assert.ok(live.includes('Settlement fee') && live.includes('Mortgage Fee') && live.includes("Lender's title"));
  assert.ok(!live.includes('Underwriting') && !live.includes('Appraisal') && !live.includes('Survey'));
  assert.deepEqual(liveCostLabels(false), []);
});

test('the quote note says when title and taxes are Florida stand-ins', () => {
  assert.match(floridaStandInNote('needs_township', 'NY'), /Until then, title and taxes are Florida estimates/);
  assert.match(floridaStandInNote('loading', 'NY'), /Florida estimates/);
  assert.match(floridaStandInNote('unavailable', 'NY'), /may be well off/);
  // A state with its own formulas, a quote that arrived, and Florida itself need no warning.
  assert.equal(floridaStandInNote('needs_township', 'GA'), '');
  assert.equal(floridaStandInNote('quoted', 'NY'), '');
  assert.equal(floridaStandInNote('loading', 'FL'), '');
});
