import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeScenario } from '../../lib/websiteMortgage/lib/mortgage/computeScenario';
import {
  buildPurchaseScenarioRecord,
  getComputeInputsFromScenarioRecord,
} from '../../lib/websiteMortgage/lib/mortgage/scenarioRecord';
import {
  RECORD_GOLDEN_CLOCK,
  computeInputsForRecordCase,
  scenarioRecordCases,
} from '../../lib/websiteMortgage/lib/mortgage/scenarioRecordGoldenCases.fixture';

// The same recorded records the website tests itself against. A difference in any
// field means a scenario saved from the phone would not match one saved on the website.

process.env.TZ = 'America/New_York';

type Stored = Record<'scenarioData' | 'borrowerInputs' | 'qualificationState' | 'resultSnapshot', Record<string, unknown>>;
const golden: { cases: { id: string; record: Stored }[] } = JSON.parse(
  readFileSync(join(process.cwd(), 'src/lib/websiteMortgage/lib/mortgage/__fixtures__/scenario-record-golden.json'), 'utf8'),
);
const expected = new Map(golden.cases.map((item) => [item.id, item.record]));
const asStored = <T>(value: T) => JSON.parse(JSON.stringify(value)) as T;
const clock = new Date(RECORD_GOLDEN_CLOCK);

test('saved purchase records match the website golden records', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: clock.getTime() });
  const cases = scenarioRecordCases();
  assert.ok(cases.length >= 55);
  for (const item of cases) {
    const record = buildPurchaseScenarioRecord({
      inputs: item.inputs,
      result: computeScenario(computeInputsForRecordCase(item) as never),
      overrides: item.overrides,
      existing: item.calculatorState ? { scenarioData: { calculatorState: item.calculatorState } } : null,
      lead: item.lead,
      now: clock,
    });
    assert.deepEqual(asStored(record), expected.get(item.id), item.id);
  }
});

test('re-saving a record without supplying any group changes nothing', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: clock.getTime() });
  // APR, the financed fee rate and the DPA payment are recalculated; everything entered stays.
  const entered = (part: Record<string, unknown>) => Object.fromEntries(
    Object.entries(part).filter(([key]) => !['apr', 'financedFeeRate', 'extraMonthlyHousingPayment'].includes(key)),
  );
  for (const { id, record } of golden.cases) {
    const inputs = getComputeInputsFromScenarioRecord(record);
    assert.ok(inputs, id);
    const again = asStored(buildPurchaseScenarioRecord({ inputs: {}, result: computeScenario(inputs), existing: record, now: clock }));
    assert.deepEqual(entered(again.scenarioData), entered(record.scenarioData), `${id} scenarioData`);
    assert.deepEqual(again.borrowerInputs, record.borrowerInputs, `${id} borrowerInputs`);
    assert.deepEqual(again.qualificationState, record.qualificationState, `${id} qualificationState`);
  }
});
