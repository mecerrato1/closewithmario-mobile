// Florida Housing rates on a saved scenario, with made-up rate sheets and scenarios.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activeDpaProgramNames, decideCheck, floridaHousingRateContext, formatPublicationDate, newerSheet,
  parseFloridaHousingRateSnapshot, rateChoices, rateSourceOf,
  type FloridaHousingRateSnapshot, type RateKey,
} from './floridaHousingRate';
import { fetchFloridaHousingRates } from './floridaHousingRatesApi';
import { sheetOf } from './floridaHousingRateFixtures';
import {
  buildLeadRecord, floridaHousingRateContextFor, formFromRecord, newLeadRecord, runLeadScenario, savedRateOf, viewOnlyReasons,
  type SavedRecord,
} from './leadScenario';
import { DEFAULT_FORM, type Assistance, type CalculatorForm, type LoanType } from './model';

const MARKET = 6.5;
const stored = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const csOf = (record: SavedRecord) => (record.scenarioData as any).calculatorState as Record<string, unknown>;

function formWith(loanType: LoanType, assistance: Assistance[], patch: Partial<CalculatorForm> = {}): CalculatorForm {
  const down: Record<LoanType, number> = { Conventional: 3, FHA: 3.5, VA: 0, USDA: 0, DSCR: 20, Jumbo: 10 };
  return { ...DEFAULT_FORM, county: 'Broward', loanType, downValue: down[loanType], customRate: 6.25, assistance, ...patch };
}

/** A scenario as the website saves it, with the Florida Housing rate it applied. */
function websiteRecord(form: CalculatorForm, floridaHousingRate?: Record<string, unknown>, extra: Record<string, unknown> = {}): SavedRecord {
  const record = stored(newLeadRecord({ form, marketRate: MARKET }));
  const cs = csOf(record);
  Object.assign(cs, extra);
  // The website takes the key out and puts it back on every save.
  delete cs.floridaHousingRate;
  if (floridaHousingRate) cs.floridaHousingRate = floridaHousingRate;
  return record;
}

function contextOf(record: SavedRecord, form = formFromRecord(record)) {
  return floridaHousingRateContextFor(form, runLeadScenario(form, MARKET, record), record, 'lead-1:scenario-1');
}

const HEROES_GOV: RateKey = 'heroes-bond:government:all:0';

test('the rate API answer is used only when every offering is there with a plausible rate', () => {
  const sheet = sheetOf('2026-12-11', { 'standard-bond:fannie:all:0': null }, '2026-12-11T14:00:00.000Z');
  assert.deepEqual(parseFloridaHousingRateSnapshot(stored(sheet)), sheet);
  assert.equal(parseFloridaHousingRateSnapshot({ ...sheet, publishedOn: '2026-02-30' }), null);
  assert.equal(parseFloridaHousingRateSnapshot({ ...sheet, checkedAt: 'soon' }), null);
  assert.equal(parseFloridaHousingRateSnapshot({ ...sheet, rates: { ...sheet.rates, [HEROES_GOV]: 40 } }), null);
  const { [HEROES_GOV]: _missing, ...partial } = sheet.rates;
  assert.equal(parseFloridaHousingRateSnapshot({ ...sheet, rates: partial }), null);
  assert.equal(parseFloridaHousingRateSnapshot('<html>'), null);
});

test('a sheet that comes back late never replaces a newer one', () => {
  const newer = sheetOf('2026-12-11', {}, '2026-12-11T15:00:00Z');
  assert.equal(newerSheet(newer, sheetOf('2026-12-11', {}, '2026-12-11T14:00:00Z')), newer);
  assert.equal(newerSheet(newer, sheetOf('2026-12-10')), newer);
  const later = sheetOf('2026-12-12', {}, '2026-12-12T09:00:00Z');
  assert.equal(newerSheet(newer, later), later);
  assert.equal(newerSheet(undefined, later), later);
});

test('only 30-year fixed Florida purchases with one Florida Housing program have offerings', () => {
  const heroes: Assistance[] = [{ program: 'Hometown Heroes Bond', option: 0 }];
  const fha = websiteRecord(formWith('FHA', heroes));
  assert.deepEqual(contextOf(fha).options.map((option) => option.value), [HEROES_GOV]);
  // The website's rules for each loan type: bond programs offer Fannie and Freddie to Conventional loans.
  const conv = websiteRecord(formWith('Conventional', heroes));
  assert.deepEqual(contextOf(conv).options.map((option) => option.value), ['heroes-bond:fannie:all:0', 'heroes-bond:freddie:all:0']);
  const tba = websiteRecord(formWith('Conventional', [{ program: 'FL Assist 10k TBA', option: 0 }]));
  assert.deepEqual(contextOf(tba).options.map((option) => option.value), ['standard-tba:freddie:up-to-80:0', 'standard-tba:freddie:over-80:0']);

  assert.equal(contextOf(fha, { ...formFromRecord(fha), termYears: 15 }).options.length, 0, '15 years');
  assert.equal(contextOf(websiteRecord(formWith('FHA', heroes), undefined, { interestOnly: true })).options.length, 0, 'interest-only');
  assert.equal(contextOf(websiteRecord(formWith('Jumbo', heroes))).options.length, 0, 'Jumbo');
  const both = contextOf(websiteRecord(formWith('FHA', [...heroes, { program: 'FL Assist 10k Bond', option: 0 }])));
  assert.equal(both.conflicting, true);
  assert.equal(both.options.length, 0, 'two Florida Housing programs');
  const plain = floridaHousingRateContext({
    scenario: '', dpa: { useDpa: true, dpaProgram: 'Hometown Heroes Bond' }, propertyState: 'GA',
    termYears: 30, interestOnly: false, loanType: 'FHA', loanAmount: 300000,
  });
  assert.equal(plain.options.length, 0, 'outside Florida');
  const off = floridaHousingRateContext({
    scenario: '', dpa: { useDpa: false, dpaProgram: 'Hometown Heroes Bond' }, propertyState: 'FL',
    termYears: 30, interestOnly: false, loanType: 'FHA', loanAmount: 300000,
  });
  assert.equal(off.program, null, 'assistance turned off');
});

test('FL Plus is priced by the assistance tier that matches the loan exactly', () => {
  const plus = (option: number) => websiteRecord(formWith('Conventional', [{ program: 'FL Plus TBA 3% 4% 5%', option }]));
  const four = contextOf(plus(1));
  assert.equal(four.assistance, 4);
  assert.deepEqual(four.options.map((option) => option.value), ['plus-tba:freddie:up-to-80:4', 'plus-tba:freddie:over-80:4']);
  assert.deepEqual(
    rateChoices(four, sheetOf('2026-12-11', { 'plus-tba:freddie:over-80:4': null })).map(({ label, rate, disabled }) => ({ label, rate, disabled })),
    [
      { label: 'Freddie Mac (HFA Advantage) · ≤ 80% AMI · 4% DPA', rate: 6, disabled: false },
      { label: 'Freddie Mac (HFA Advantage) · Over 80% AMI · 4% DPA', rate: null, disabled: true },
    ],
  );
  // FL Plus is for Conventional loans only.
  const fhaPlus = floridaHousingRateContext({
    scenario: '', dpa: { useDpa: true, dpaProgram: 'FL Plus TBA 3% 4% 5%', dpaAmount: 12000 }, propertyState: 'FL',
    termYears: 30, interestOnly: false, loanType: 'FHA', loanAmount: 300000,
  });
  assert.equal(fhaPlus.options.length, 0);
  const odd = floridaHousingRateContext({
    scenario: '', dpa: { useDpa: true, dpaProgram: 'FL Plus TBA 3% 4% 5%', dpaAmount: 12345 }, propertyState: 'FL',
    termYears: 30, interestOnly: false, loanType: 'Conventional', loanAmount: 300000,
  });
  assert.equal(odd.assistance, null);
  assert.equal(odd.options.length, 0, 'an amount that is not 3%, 4% or 5% of the loan');
});

test('the offering of the rate on screen is never guessed from a rate that happens to match', () => {
  const { options } = contextOf(websiteRecord(formWith('Conventional', [{ program: 'Hometown Heroes Bond', option: 0 }])));
  assert.equal(rateSourceOf(options, undefined, 6.25), null);
  assert.equal(rateSourceOf(options, { offering: 'heroes-bond:fannie:all:0', rate: 6.125 }, 6.25), null, 'another rate');
  assert.equal(rateSourceOf(options, { offering: HEROES_GOV, rate: 6.25 }, 6.25), null, 'an offering this loan cannot use');
  assert.deepEqual(
    rateSourceOf(options, { offering: 'heroes-bond:fannie:all:0', rate: 6.25, publishedOn: '2026-12-01' }, 6.25),
    { offering: 'heroes-bond:fannie:all:0', rate: 6.25, publishedOn: '2026-12-01' },
  );
  assert.deepEqual(
    rateSourceOf(options, { offering: 'heroes-bond:fannie:all:0', rate: 6.25, publishedOn: 'Dec 1' }, 6.25),
    { offering: 'heroes-bond:fannie:all:0', rate: 6.25 },
    'an unreadable date is left out',
  );

  // A legacy scenario whose rate equals one offering's published rate still has to be chosen.
  const sheet = sheetOf('2026-12-11', { 'heroes-bond:fannie:all:0': 6.25, 'heroes-bond:freddie:all:0': 6.375 });
  assert.deepEqual(decideCheck({ options, selectedKey: undefined, rateSource: null, sheet }), { kind: 'choose' });
});

test('a rate check applies, asks, or keeps the rate and says why', () => {
  const single = contextOf(websiteRecord(formWith('FHA', [{ program: 'Hometown Heroes Bond', option: 0 }]))).options;
  const two = contextOf(websiteRecord(formWith('Conventional', [{ program: 'Hometown Heroes Bond', option: 0 }]))).options;
  const sheet = sheetOf('2026-12-11', { [HEROES_GOV]: 5.875, 'heroes-bond:fannie:all:0': 6.125 });
  const dated = (offering: RateKey, publishedOn: string) => ({ offering, rate: 6.25, publishedOn });

  // One offering applies, so even a legacy scenario without a saved offering gets its rate.
  assert.deepEqual(decideCheck({ options: single, selectedKey: undefined, rateSource: null, sheet }),
    { kind: 'apply', offering: HEROES_GOV, rate: 5.875, publishedOn: '2026-12-11' });
  // The saved offering still matches.
  assert.deepEqual(
    decideCheck({ options: two, selectedKey: 'heroes-bond:fannie:all:0', rateSource: dated('heroes-bond:fannie:all:0', '2026-12-01'), sheet }),
    { kind: 'apply', offering: 'heroes-bond:fannie:all:0', rate: 6.125, publishedOn: '2026-12-11' },
  );
  assert.deepEqual(decideCheck({ options: two, selectedKey: undefined, rateSource: null, sheet }), { kind: 'choose' });
  // The saved offering is not published today: another may be chosen.
  const withdrawn = sheetOf('2026-12-11', { 'heroes-bond:fannie:all:0': null });
  assert.deepEqual(decideCheck({ options: two, selectedKey: 'heroes-bond:fannie:all:0', rateSource: null, sheet: withdrawn }), { kind: 'choose' });

  assert.deepEqual(decideCheck({ options: single, selectedKey: undefined, rateSource: null, sheet: undefined }), { kind: 'unavailable' });
  assert.deepEqual(decideCheck({ options: single, selectedKey: undefined, rateSource: null, sheet: sheetOf('2026-12-11', { [HEROES_GOV]: null }) }),
    { kind: 'unavailable' });
  assert.deepEqual(decideCheck({ options: single, selectedKey: HEROES_GOV, rateSource: dated(HEROES_GOV, '2026-12-12'), sheet }), { kind: 'older' });
});

test('a website scenario opens, saves and reopens with its Florida Housing rate unchanged', () => {
  const saved = { offering: HEROES_GOV, rate: 6.25, publishedOn: '2026-12-01' };
  const web = websiteRecord(formWith('FHA', [{ program: 'Hometown Heroes Bond', option: 0 }]), saved, { someWebsiteSetting: 'kept' });
  assert.deepEqual(viewOnlyReasons(web, MARKET), [], 'still editable in the app');

  const form = formFromRecord(web);
  const context = contextOf(web, form);
  const source = savedRateOf(web);
  assert.equal(source.rate, 6.25);
  const rateSource = rateSourceOf(context.options, source.source, form.customRate);
  assert.deepEqual(rateSource, saved);

  // A save that changes something else keeps the rate's offering and date, and everything else the website saved.
  const unrelated = buildLeadRecord({ form: { ...form, annualIns: 3100 }, marketRate: MARKET, existing: web, floridaHousingRate: rateSource });
  assert.deepEqual(csOf(unrelated).floridaHousingRate, saved);
  assert.equal(csOf(unrelated).someWebsiteSetting, 'kept');
  assert.deepEqual(viewOnlyReasons(unrelated, MARKET), []);

  // Saved unchanged, the record is the website's own.
  const again = buildLeadRecord({ form, marketRate: MARKET, existing: web, floridaHousingRate: rateSource });
  assert.deepEqual(stored(csOf(again)), stored(csOf(web)));

  // A rate typed by hand is not a published rate.
  const typed = { ...form, customRate: 6.5 };
  const typedSource = rateSourceOf(contextOf(web, typed).options, source.source, typed.customRate);
  assert.equal(typedSource, null);
  const typedRecord = buildLeadRecord({ form: typed, marketRate: MARKET, existing: web, floridaHousingRate: typedSource });
  assert.equal('floridaHousingRate' in csOf(typedRecord), false);
  assert.equal((typedRecord.scenarioData as any).interestRate, 6.5);

  // An offering the loan can no longer use is dropped too (15 years).
  const shorter = { ...form, termYears: 15 };
  assert.equal(rateSourceOf(contextOf(web, shorter).options, source.source, shorter.customRate), null);
});

test('a rate applied in the app is saved in the website shape and reopens on both sides', () => {
  const web = websiteRecord(formWith('FHA', [{ program: 'Hometown Heroes Bond', option: 0 }]));
  assert.deepEqual(viewOnlyReasons(web, MARKET), []);
  const form = { ...formFromRecord(web), customRate: 5.875 };
  const applied = rateSourceOf(contextOf(web, form).options, { offering: HEROES_GOV, rate: 5.875, publishedOn: '2026-12-11' }, form.customRate);
  const ios = stored(buildLeadRecord({ form, marketRate: MARKET, existing: web, floridaHousingRate: applied }));
  assert.deepEqual(csOf(ios).floridaHousingRate, { offering: HEROES_GOV, rate: 5.875, publishedOn: '2026-12-11' });
  assert.equal((ios.scenarioData as any).interestRate, 5.875);

  // Reopened in the app: editable, same rate, offering and date.
  assert.deepEqual(viewOnlyReasons(ios, MARKET), []);
  const reopened = formFromRecord(ios);
  assert.equal(reopened.customRate, 5.875);
  const { rate, source } = savedRateOf(ios);
  assert.equal(rate, 5.875);
  assert.deepEqual(rateSourceOf(contextOf(ios, reopened).options, source, reopened.customRate),
    { offering: HEROES_GOV, rate: 5.875, publishedOn: '2026-12-11' });

  // Reopened on the website: it reads calculatorState.floridaHousingRate and the saved rate the same way.
  const websiteReads = csOf(ios).floridaHousingRate as Record<string, unknown>;
  assert.equal(websiteReads.rate, (ios.scenarioData as any).interestRate);
  assert.equal(websiteReads.offering, HEROES_GOV);

  // Saved again on the website (key removed and put back), then opened in the app: still the same.
  const webAgain = websiteRecord(formFromRecord(ios), websiteReads);
  assert.deepEqual(csOf(webAgain).floridaHousingRate, websiteReads);

  // An older scenario saved before dates were kept says nothing about a date.
  const undated = { offering: HEROES_GOV, rate: 5.875 };
  const old = stored(buildLeadRecord({ form, marketRate: MARKET, existing: web, floridaHousingRate: undated }));
  assert.deepEqual(csOf(old).floridaHousingRate, undated);
  assert.equal(rateSourceOf(contextOf(old).options, savedRateOf(old).source, 5.875)?.publishedOn, undefined);
});

test('the selected DPA programs are listed primary first, and none means no list', () => {
  assert.deepEqual(activeDpaProgramNames({ useDpa: false, dpaProgram: 'Hometown Heroes Bond' }), []);
  assert.deepEqual(activeDpaProgramNames({}), []);
  assert.deepEqual(activeDpaProgramNames(null), []);
  assert.deepEqual(activeDpaProgramNames({ useDpa: true, dpaProgram: 'Hometown Heroes Bond', useSecondDpa: false, secondDpaProgram: 'PHCD' }),
    ['Hometown Heroes Bond']);
  assert.deepEqual(activeDpaProgramNames({ useDpa: true, dpaProgram: 'FL Assist 10k Bond', useSecondDpa: 'true', secondDpaProgram: 'PHCD' }),
    ['FL Assist 10k Bond', 'HCD']);
  // As saved from the app.
  const two = websiteRecord(formWith('FHA', [{ program: 'Hometown Heroes Bond', option: 0 }, { program: 'Broward County HPA', option: 0, city: 'Coconut Creek' }]));
  assert.deepEqual(activeDpaProgramNames(csOf(two)), ['Hometown Heroes Bond', 'Broward County HPA']);
});

test('publication dates read as a short date, with the year only when it is not this year', () => {
  const now = new Date('2026-12-11T17:00:00Z');
  assert.equal(formatPublicationDate('2026-12-01', now), 'Dec 1');
  assert.equal(formatPublicationDate('2025-12-31', now), 'Dec 31, 2025');
});

test('the rate API is read from the website host, and a bad answer is an error', async () => {
  const sheet = sheetOf('2026-12-11');
  let url = '';
  let headers: unknown;
  const ok = (async (input: string, init: RequestInit) => {
    url = input;
    headers = init.headers;
    return { ok: true, json: async () => stored(sheet) };
  }) as unknown as typeof fetch;
  assert.deepEqual(await fetchFloridaHousingRates(undefined, ok), sheet);
  assert.match(url, /\/api\/florida-housing-rates$/);
  assert.deepEqual(headers, { Accept: 'application/json', Pragma: 'no-cache' });

  const down = (async () => ({ ok: false, json: async () => ({ error: 'Published Florida Housing rates are unavailable.' }) })) as unknown as typeof fetch;
  await assert.rejects(fetchFloridaHousingRates(undefined, down));
  const partial = (async () => ({ ok: true, json: async () => ({ publishedOn: '2026-12-11', rates: {} }) })) as unknown as typeof fetch;
  await assert.rejects(fetchFloridaHousingRates(undefined, partial));

  // Stopped when the screen closes, and after its time runs out.
  const hang = ((_: string, init: RequestInit) => new Promise((_resolve, reject) => {
    init.signal!.addEventListener('abort', () => reject(new Error('aborted')));
  })) as unknown as typeof fetch;
  const controller = new AbortController();
  const closing = fetchFloridaHousingRates(controller.signal, hang);
  controller.abort();
  await assert.rejects(closing, /aborted/);
  await assert.rejects(fetchFloridaHousingRates(undefined, hang, 5), /aborted/);
});
