import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFinderCatalog } from '../../lib/websiteMortgage/dpa/finder/catalog';
import { FLORIDA_HOUSING_PROGRAM_IDS } from '../../lib/websiteMortgage/dpa/programCaps';
import {
  ALL_PROGRAMS, COUNTIES, countyPicker, findCounty, homePossibleUrl, hudUrl, programCapUrl, programPicker, readHomePossible,
  startingHousehold, toolView, type HudState,
} from './incomeLimits';
import { loadCatalog, loadHud, resetIncomeLimitCachesForTests } from './incomeLimitsApi';

// The website's published catalog, copied by scripts/sync-website-mortgage.mjs.
const here = dirname(fileURLToPath(import.meta.url));
const catalog = parseFinderCatalog(JSON.parse(
  readFileSync(resolve(here, '../../lib/websiteMortgage/public/down-payment-assistance.data.json'), 'utf8'),
));

// Synthetic HUD rows (household sizes 1–8); not real limits. The same rows the website's tests use.
const rows = {
  '30': [30000, 34000, 38000, 42000, 46000, 50000, 54000, 58000],
  '50': [50000, 57000, 64000, 71000, 77000, 83000, 89000, 95000],
  '80': [80000, 91000, 102000, 113000, 123000, 132000, 141000, 150000],
};
const ready: HudState = { status: 'ready', data: { areaName: 'Test area', year: 2026, mfi: 100000, rows } };
const county = (name: string) => {
  const found = findCounty(name);
  if (!found) throw new Error(`Missing ${name}`);
  return found;
};
const view = (name: string, householdSize: number, programId = '', hud: HudState = ready) =>
  toolView({ catalog, county: county(name), householdSize, hud, programId });
const amounts = (name: string, householdSize: number, programId: string, hud: HudState = ready) => {
  const selected = view(name, householdSize, programId, hud).selected;
  return selected?.limit.status === 'amount' ? selected.limit.amounts.map((amount) => amount.amount) : selected?.limit.status;
};

test('all 67 counties are offered and a lead\'s county is matched however it was typed', () => {
  assert.equal(COUNTIES.length, 67);
  assert.deepEqual(findCounty('Miami-Dade County, Florida'), { name: 'Miami-Dade', geoid: '12086' });
  assert.equal(findCounty('miami dade')?.geoid, '12086');
  assert.equal(findCounty('Saint Lucie county')?.name, 'St. Lucie');
  assert.equal(findCounty('Broward, FL')?.geoid, '12011');
  assert.equal(findCounty('Cook County, Illinois'), null);
  assert.equal(findCounty(''), null);
  for (const list of [countyPicker(null), countyPicker(catalog)]) {
    assert.deepEqual(list.map((group) => group.title), ['Common counties', 'All other counties']);
    assert.deepEqual(list[0].options.map((option) => option.label), ['Miami-Dade', 'Broward', 'Palm Beach']);
    assert.equal(list[0].options.length + list[1].options.length, 67);
  }
  assert.equal(startingHousehold(null), 4);
  assert.equal(startingHousehold(14), 10);
});

test('Miami-Dade: HCD is the HUD 140% card, and only 140% is highlighted', () => {
  for (const size of [2, 4, 9]) {
    const hcd = view('Miami-Dade', size, 'PHCD');
    assert.equal(hcd.selected?.program.label, 'HCD');
    assert.deepEqual(amounts('Miami-Dade', size, 'PHCD'), [hcd.tiers['140']], `household ${size}`);
    assert.deepEqual(hcd.hudCard, { mode: 'used', highlighted: ['140'], usedBy: 'Used by HCD: 140% AMI' });
  }
  assert.equal(view('Miami-Dade', 4, 'PHCD').tiers['140'], Math.round(71000 * 2.8));
});

test('Miami-Dade: MDEAT HAP shows its two amounts, 80% and 140% AMI', () => {
  const mdeat = view('Miami-Dade', 2, 'MDEAT HAP');
  assert.deepEqual(amounts('Miami-Dade', 2, 'MDEAT HAP'), [91000, Math.round(57000 * 2.8)]);
  const labels = mdeat.selected?.limit.status === 'amount' ? mdeat.selected.limit.amounts.map((amount) => amount.label) : [];
  assert.match(labels[0], /\$28,000 assistance/);
  assert.match(labels[1], /\$14,000 assistance/);
  assert.deepEqual(mdeat.hudCard.highlighted, ['80', '140']);
  assert.equal(mdeat.selected?.summary, '$91,000 / $159,600');
  // Nine people: the same tiers the HUD cards show.
  const nine = view('Miami-Dade', 9, 'MDEAT HAP');
  assert.deepEqual(amounts('Miami-Dade', 9, 'MDEAT HAP'), [nine.tiers['80'], nine.tiers['140']]);
});

test('Broward: MIMA is $165,000 and Tamarac uses 50, 80 and 120% AMI', () => {
  for (const size of [2, 4, 9]) assert.deepEqual(amounts('Broward', size, 'MIMA'), [165000]);
  assert.deepEqual(view('Broward', 4, 'MIMA').hudCard, { mode: 'folded', highlighted: [], notUsedBy: 'Not used by MIMA' });
  const tamarac = view('Broward', 4, 'Tamarac DPA');
  assert.deepEqual(tamarac.hudCard.highlighted, ['50', '80', '120']);
  assert.equal(tamarac.hudCard.usedBy, 'Used by Tamarac DPA: 50%, 80%, 120% AMI');
  assert.deepEqual(amounts('Broward', 4, 'Tamarac DPA'), [tamarac.tiers['50'], tamarac.tiers['80'], tamarac.tiers['120']]);
});

test('Palm Beach: RWorld is $147,775 for three or more people', () => {
  for (const size of [3, 4, 9]) assert.deepEqual(amounts('Palm Beach', size, 'RWorld Closing Cost Grant'), [147775]);
  assert.equal(view('Palm Beach', 4, 'RWorld Closing Cost Grant').hudCard.mode, 'folded');
});

test('a Florida Housing program folds the county HUD card and opens its own panel', () => {
  const assist = view('Miami-Dade', 4, 'FL Assist 10k TBA');
  assert.equal(assist.floridaHousing, 'FL Assist 10k TBA');
  assert.equal(assist.selected, null);
  assert.deepEqual(assist.hudCard, { mode: 'folded', highlighted: [], notUsedBy: 'Not used by FL Assist 10k TBA' });
});

test('no program and All programs keep 80% highlighted; Access Zero states no limit', () => {
  assert.deepEqual(view('Broward', 4).hudCard, { mode: 'plain', highlighted: ['80'] });
  const all = view('Broward', 4, ALL_PROGRAMS);
  assert.deepEqual(all.hudCard, { mode: 'plain', highlighted: ['80'] });
  assert.equal(all.showAll, true);
  assert.deepEqual(all.groups.map((group) => group.title), ['Local programs', 'Florida Housing', 'Lender programs']);
  const summary = (id: string) => all.groups.flatMap((group) => group.rows).find((row) => row.program.id === id)?.summary;
  assert.equal(summary('MIMA'), '$165,000');
  assert.equal(summary('Access Zero 5%'), 'No income limit stated');
  assert.equal(programPicker(catalog, county('Broward'))[0].options[0].id, ALL_PROGRAMS);
});

test('nothing from HUD is shown before it loads, and 30% is left to HUD for 9 or more', () => {
  const loading = view('Broward', 4, ALL_PROGRAMS, { status: 'loading' });
  assert.deepEqual(loading.tiers, { '30': null, '50': null, '80': null, '120': null, '140': null });
  assert.equal(loading.groups[0].rows.find((row) => row.program.id === 'Tamarac DPA')?.summary, 'Loading HUD limits…');
  assert.equal(view('Broward', 4, 'Tamarac DPA', { status: 'error', error: 'x' }).selected?.limit.status, 'pending');
  const nine = view('Broward', 9);
  assert.equal(nine.referToHud, true);
  assert.equal(nine.tiers['30'], null);
  assert.equal(nine.tiers['50'], Math.round(71000 * 1.4));
});

test('without the catalog only the Florida Housing products are offered', async () => {
  assert.deepEqual(programPicker(null, county('Broward')), [
    { title: 'Florida Housing', options: FLORIDA_HOUSING_PROGRAM_IDS.map((id) => ({ id, label: id })) },
  ]);
  assert.deepEqual(programPicker(catalog, null), []);
  const fallback = toolView({ catalog: null, county: county('Broward'), householdSize: 4, hud: ready, programId: 'Hometown Heroes TBA' });
  assert.equal(fallback.floridaHousing, 'Hometown Heroes TBA');
  assert.equal(fallback.hudCard.mode, 'folded');

  resetIncomeLimitCachesForTests();
  let calls = 0;
  const failing = (async () => { calls += 1; return new Response('down', { status: 503 }); }) as typeof fetch;
  await assert.rejects(loadCatalog(failing));
  // A failure is not remembered, and a success is fetched once.
  const working = (async () => { calls += 1; return new Response(JSON.stringify(catalog), { status: 200 }); }) as typeof fetch;
  assert.equal((await loadCatalog(working)).programs.length, catalog.programs.length);
  await loadCatalog(working);
  assert.equal(calls, 2);
});

test('a county\'s HUD limits are fetched once, whatever program is chosen', async () => {
  resetIncomeLimitCachesForTests();
  const urls: string[] = [];
  const request = (async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify(ready.data), { status: 200 });
  }) as typeof fetch;
  await loadHud('12086', request);
  await loadHud('12086', request);
  assert.equal(urls.length, 1);
  assert.match(urls[0], /\/api\/hud\/il\?entityid=12086$/);
  await assert.rejects(loadHud('12011', (async () => new Response('{}', { status: 200 })) as typeof fetch));
});

test('request addresses: spaces go as %20, never "+"', () => {
  assert.equal(hudUrl('https://x', '12086'), 'https://x/api/hud/il?entityid=12086');
  assert.equal(
    programCapUrl('https://x', 'Palm Beach', 'Hometown Heroes TBA'),
    'https://x/api/fl-caps?county=Palm%20Beach&program=Hometown%20Heroes%20TBA&view=program',
  );
  const dated = programCapUrl('https://x', 'St. Lucie', 'FL Plus TBA 3% 4% 5%', '2026-06-01');
  assert.ok(!dated.includes('+'));
  assert.match(dated, /&asOf=2026-06-01$/);
  assert.equal(homePossibleUrl('https://x', { county: county('Miami-Dade') }), 'https://x/api/eligibility/homepossible?county=12086&income=1');
  assert.equal(
    homePossibleUrl('https://x', { address: { street: ' 1 Main St ', city: 'Fort Lauderdale', state: 'FL', zip: '' } }),
    'https://x/api/eligibility/homepossible?street=1%20Main%20St&city=Fort%20Lauderdale&state=FL&income=1',
  );
  assert.throws(() => readHomePossible({ ami80: 0 }));
  assert.equal(readHomePossible({ year: 2025, ami80: 76880, mfi: 96100, countyEstimate: true, tractCount: 707 }, county('Miami-Dade')).countyName, 'Miami-Dade');
});
