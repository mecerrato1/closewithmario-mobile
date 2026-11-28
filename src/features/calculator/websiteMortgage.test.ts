import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeScenario } from '../../lib/websiteMortgage/lib/mortgage/computeScenario';
import { GOLDEN_CLOCK, purchaseCases } from '../../lib/websiteMortgage/lib/mortgage/scenarioGoldenCases.fixture';

// The same recorded outputs the website tests itself against. A difference in any
// field of any purchase case means the app no longer matches Scenario Builder.

process.env.TZ = 'America/New_York';

const golden: { purchase: { id: string; sha256: string; headline: Record<string, number> }[] } = JSON.parse(
  readFileSync(join(process.cwd(), 'src/lib/websiteMortgage/lib/mortgage/__fixtures__/scenario-golden.json'), 'utf8'),
);

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonical((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

test('purchase scenarios match the website golden outputs', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(GOLDEN_CLOCK).getTime() });
  const expected = new Map(golden.purchase.map((item) => [item.id, item]));
  const mismatches: string[] = [];
  const cases = purchaseCases();
  assert.ok(cases.length >= 150);
  for (const { id, input } of cases) {
    const result = computeScenario(input as never) as unknown as Record<string, unknown>;
    const record = expected.get(id);
    if (!record) { mismatches.push(`${id}: missing`); continue; }
    for (const [key, value] of Object.entries(record.headline)) {
      if (result[key] !== value) mismatches.push(`${id}: ${key} ${String(result[key])} != ${value}`);
    }
    const digest = createHash('sha256').update(JSON.stringify(canonical(result))).digest('hex');
    if (digest !== record.sha256) mismatches.push(`${id}: full result changed`);
  }
  assert.deepEqual(mismatches, []);
});
