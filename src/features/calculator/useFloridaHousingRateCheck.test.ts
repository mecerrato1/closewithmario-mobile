// "Check rates" as the loan officer uses it: one request per tap, the rate applied
// or asked for, and a late answer dropped. Made-up rate sheets only.
import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import TestRenderer, { type ReactTestRenderer } from 'react-test-renderer';
import { floridaHousingRateContext, type FloridaHousingRateSnapshot, type RateKey } from './floridaHousingRate';
import { sheetOf } from './floridaHousingRateFixtures';
import { useFloridaHousingRateCheck } from './useFloridaHousingRateCheck';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

type Props = Parameters<typeof useFloridaHousingRateCheck>[0];
type Result = ReturnType<typeof useFloridaHousingRateCheck>;

const HEROES_GOV: RateKey = 'heroes-bond:government:all:0';
const FANNIE: RateKey = 'heroes-bond:fannie:all:0';
const FREDDIE: RateKey = 'heroes-bond:freddie:all:0';

const contextFor = (loanType: string, termYears = 30) => floridaHousingRateContext({
  scenario: 'lead-1:scenario-1',
  dpa: { useDpa: true, dpaProgram: 'Hometown Heroes Bond', dpaAmount: 15000 },
  propertyState: 'FL',
  termYears,
  interestOnly: false,
  loanType,
  loanAmount: 300000,
});

/** A request that answers when the test says so, and notes when it is stopped. */
function controlledFetch() {
  const calls: { signal: AbortSignal; resolve: (sheet: FloridaHousingRateSnapshot) => void; reject: (error: Error) => void }[] = [];
  const fetchSheet = (signal: AbortSignal) => new Promise<FloridaHousingRateSnapshot>((resolve, reject) => {
    calls.push({ signal, resolve, reject });
  });
  return { calls, fetchSheet };
}

/** Renders the hook like the calculator: the rate it applies becomes the rate entered. */
function render(initial: Omit<Props, 'applyRate'>) {
  const applied: number[] = [];
  let props: Props = { ...initial, applyRate: (rate) => applied.push(rate) };
  let current: Result | undefined;
  function Harness(p: Props) {
    current = useFloridaHousingRateCheck(p);
    return null;
  }
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(Harness, props));
  });
  return {
    applied,
    get hook() { return current!; },
    update(patch: Partial<Props>) {
      props = { ...props, ...patch };
      act(() => renderer.update(React.createElement(Harness, props)));
    },
    unmount() {
      act(() => renderer.unmount());
    },
  };
}

const settle = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

const savedGov = { offering: HEROES_GOV, rate: 6.25, publishedOn: '2026-12-01' };

test('a saved rate shows its date and checks once per tap, applying the matching offering', async () => {
  const { calls, fetchSheet } = controlledFetch();
  const view = render({ enabled: true, context: contextFor('FHA'), enteredRate: 6.25, savedRate: 6.25, savedRateSource: savedGov, fetchSheet });
  assert.equal(view.hook.visible, true);
  assert.equal(view.hook.publishedOn, '2026-12-01');
  assert.equal(view.hook.canCheck, true);
  assert.equal(calls.length, 0, 'nothing is read until the tap');

  act(() => { void view.hook.check(); });
  assert.equal(view.hook.inlineCheck, 'checking');
  act(() => { void view.hook.check(); });
  assert.equal(calls.length, 1, 'a second tap while checking does nothing');

  await act(async () => calls[0].resolve(sheetOf('2026-12-11', { [HEROES_GOV]: 5.875 })));
  await settle();
  assert.deepEqual(view.applied, [5.875]);
  assert.equal(view.hook.inlineCheck, undefined);

  // The calculator now shows the published rate: dated today, with nothing left to check.
  view.update({ enteredRate: 5.875 });
  assert.deepEqual(view.hook.rateSource, { offering: HEROES_GOV, rate: 5.875, publishedOn: '2026-12-11' });
  assert.equal(view.hook.publishedOn, '2026-12-11');
  assert.equal(view.hook.canCheck, false);
  assert.equal(view.hook.visible, true);
});

test('an older scenario without a saved offering says "Rate undated" and asks which offering', async () => {
  const { calls, fetchSheet } = controlledFetch();
  const view = render({ enabled: true, context: contextFor('Conventional'), enteredRate: 6.25, savedRate: 6.25, savedRateSource: undefined, fetchSheet });
  assert.equal(view.hook.visible, true);
  assert.equal(view.hook.publishedOn, undefined);
  assert.equal(view.hook.rateSource, null);

  act(() => { void view.hook.check(); });
  // Fannie's rate equals the rate entered, which is not enough to pick it.
  await act(async () => calls[0].resolve(sheetOf('2026-12-11', { [FANNIE]: 6.25, [FREDDIE]: 6.375 })));
  await settle();
  assert.deepEqual(view.applied, []);
  assert.equal(view.hook.inlineCheck, 'choose');
  assert.deepEqual(view.hook.choices.map(({ value, product, tiers, rate }) => ({ value, product, tiers, rate })), [
    { value: FANNIE, product: 'Fannie Mae (HFA Preferred)', tiers: '≤ 80% AMI or Over 80% AMI', rate: 6.25 },
    { value: FREDDIE, product: 'Freddie Mac (HFA Advantage)', tiers: '≤ 80% AMI or Over 80% AMI', rate: 6.375 },
  ]);

  act(() => view.hook.choose(FREDDIE));
  assert.deepEqual(view.applied, [6.375]);
  assert.equal(view.hook.choices.length, 0);
  view.update({ enteredRate: 6.375 });
  assert.deepEqual(view.hook.rateSource, { offering: FREDDIE, rate: 6.375, publishedOn: '2026-12-11' });
});

test('closing the list of offerings keeps the rate entered', async () => {
  const { calls, fetchSheet } = controlledFetch();
  const view = render({ enabled: true, context: contextFor('Conventional'), enteredRate: 6.25, savedRate: 6.25, savedRateSource: undefined, fetchSheet });
  act(() => { void view.hook.check(); });
  await act(async () => calls[0].resolve(sheetOf('2026-12-11')));
  await settle();
  assert.equal(view.hook.inlineCheck, 'choose');
  act(() => view.hook.dismissChoice());
  assert.equal(view.hook.inlineCheck, undefined);
  assert.equal(view.hook.canCheck, true);
  assert.deepEqual(view.applied, []);
});

test('a failed check or an older sheet keeps the rate entered and says so', async () => {
  const failing = controlledFetch();
  const down = render({ enabled: true, context: contextFor('FHA'), enteredRate: 6.25, savedRate: 6.25, savedRateSource: savedGov, fetchSheet: failing.fetchSheet });
  act(() => { void down.hook.check(); });
  await act(async () => failing.calls[0].reject(new Error('503')));
  await settle();
  assert.equal(down.hook.inlineCheck, 'unavailable');
  assert.deepEqual(down.applied, []);

  const withdrawn = controlledFetch();
  const none = render({ enabled: true, context: contextFor('FHA'), enteredRate: 6.25, savedRate: 6.25, savedRateSource: savedGov, fetchSheet: withdrawn.fetchSheet });
  act(() => { void none.hook.check(); });
  await act(async () => withdrawn.calls[0].resolve(sheetOf('2026-12-11', { [HEROES_GOV]: null })));
  await settle();
  assert.equal(none.hook.inlineCheck, 'unavailable');

  const stale = controlledFetch();
  const newer = { ...savedGov, publishedOn: '2026-12-12' };
  const older = render({ enabled: true, context: contextFor('FHA'), enteredRate: 6.25, savedRate: 6.25, savedRateSource: newer, fetchSheet: stale.fetchSheet });
  act(() => { void older.hook.check(); });
  await act(async () => stale.calls[0].resolve(sheetOf('2026-12-11', { [HEROES_GOV]: 5.5 })));
  await settle();
  assert.equal(older.hook.inlineCheck, 'older');
  assert.deepEqual(older.applied, []);
  assert.equal(older.hook.publishedOn, '2026-12-12');
});

test('a rate typed while the check is out wins over the answer', async () => {
  const { calls, fetchSheet } = controlledFetch();
  const view = render({ enabled: true, context: contextFor('FHA'), enteredRate: 6.25, savedRate: 6.25, savedRateSource: savedGov, fetchSheet });
  act(() => { void view.hook.check(); });
  view.update({ enteredRate: 6.5 });
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(view.hook.inlineCheck, undefined);
  await act(async () => calls[0].resolve(sheetOf('2026-12-11', { [HEROES_GOV]: 5.875 })));
  await settle();
  assert.deepEqual(view.applied, []);
  // A hand-typed rate has no offering or date, and is not offered a check.
  assert.equal(view.hook.rateSource, null);
  assert.equal(view.hook.visible, false);
});

test('a change to what decides the offering, or closing the screen, drops the answer', async () => {
  const term = controlledFetch();
  const view = render({ enabled: true, context: contextFor('FHA'), enteredRate: 6.25, savedRate: 6.25, savedRateSource: savedGov, fetchSheet: term.fetchSheet });
  act(() => { void view.hook.check(); });
  view.update({ context: contextFor('FHA', 15) });
  assert.equal(term.calls[0].signal.aborted, true);
  await act(async () => term.calls[0].resolve(sheetOf('2026-12-11', { [HEROES_GOV]: 5.875 })));
  await settle();
  assert.deepEqual(view.applied, []);
  assert.equal(view.hook.visible, false, 'a 15-year loan has no published rate');
  assert.equal(view.hook.rateSource, null);

  const closing = controlledFetch();
  const closed = render({ enabled: true, context: contextFor('FHA'), enteredRate: 6.25, savedRate: 6.25, savedRateSource: savedGov, fetchSheet: closing.fetchSheet });
  act(() => { void closed.hook.check(); });
  closed.unmount();
  assert.equal(closing.calls[0].signal.aborted, true);
  await act(async () => closing.calls[0].resolve(sheetOf('2026-12-11', { [HEROES_GOV]: 5.875 })));
  await settle();
  assert.deepEqual(closed.applied, []);
});

test('view-only and new scenarios get no check, but the saved offering is still read for saving', () => {
  const { fetchSheet } = controlledFetch();
  const viewOnly = render({ enabled: false, context: contextFor('FHA'), enteredRate: 6.25, savedRate: 6.25, savedRateSource: savedGov, fetchSheet });
  assert.equal(viewOnly.hook.visible, false);
  assert.equal(viewOnly.hook.canCheck, false);
  assert.deepEqual(viewOnly.hook.rateSource, savedGov);

  // A rate changed since the save is not the saved one: no check is offered for it.
  const edited = render({ enabled: true, context: contextFor('FHA'), enteredRate: 6.5, savedRate: 6.25, savedRateSource: undefined, fetchSheet });
  assert.equal(edited.hook.visible, false);
});
