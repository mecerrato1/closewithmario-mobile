# Website brief: shared records for refinance and 2nd lien scenarios

For a session working in the website repository (`marios-personal`). The mobile
app will not edit that repository. This follows the purchase work in
`docs/WEBSITE_BRIEF_shared_scenario_record.md`, which is done: the app builds and
saves purchase scenarios through `src/lib/mortgage/scenarioRecord.ts`.

## Why

The app can open, change and save purchase scenarios on a lead. Refinance and
2nd lien scenarios still list on the phone but cannot be opened, because their
saved records are built inside
`src/sections/admin/crm/components/PaymentCalculatorModal.tsx` from React state:

| Callback | Writes |
|---|---|
| `buildRefinanceScenarioData` | `scenarioData` for a refinance (`scenarioKind: 'refinance'`) |
| `buildRefinanceResultSnapshot` | `resultSnapshot` for a refinance |
| `buildSecondLienScenarioData` | `scenarioData` for a 2nd lien (`scenarioKind: 'second_lien'`) |
| `buildSecondLienResultSnapshot` | `resultSnapshot` for a 2nd lien |

(Around lines 7215, 7260, 7944 and 8014 on `origin/main` at eab4df46.)

Two differences from purchase:

- **Refinance math is already shared** (`src/lib/mortgage/refinanceScenarioCalculator.ts`,
  `computeRefinanceScenario`), but the app's sync script does not copy it yet.
- **2nd lien math is not shared.** The figures come from `secondLienParsed`, worked
  out inside the modal. It has to move into `src/lib/mortgage/` as a pure
  function before a record builder can use it.

## What to build

Same pattern and same rules as the purchase module: React-free, relative imports
with `.js`, plain data in and out, no `config/siteBrand.ts`.

1. **2nd lien math.** A pure `computeSecondLienScenario(inputs)` under
   `src/lib/mortgage/` returning everything `secondLienParsed` gives the modal
   (CLTV, combined balance, 2nd lien payment, total mortgage and housing
   payments, and whatever else the snapshot reads). The modal calls it.

2. **Record builders.** `buildRefinanceScenarioRecord` and
   `buildSecondLienScenarioRecord`, each taking
   `{ inputs, result, overrides?, existing?, lead?, now? }` and returning the four
   parts the `save` action stores. Grouped inputs with carry-over, as purchase
   has: a group the caller leaves out keeps what `existing` holds, and
   `calculatorState` is spread over the existing one. The modal's callbacks become
   thin calls; what it saves for the same inputs must not change.

3. **Reading a saved record.** For each kind:
   - `get…InputsFromRecord(record)`: every group, so the app can change a few
     fields and pass the group back whole.
   - `get…ComputeInputsFromRecord(record)`: the calculator inputs, including what
     the record preserves.
   - `getDefault…Inputs({ state?, county?, now? })`: the blank scenario the modal
     starts with.
   - `get…ScenarioFeatures(record)`: plain flags for anything a simple editor
     might not show. The app decides what is view-only.

4. **One way to tell the kinds apart.** A small exported
   `getScenarioKind(record): 'purchase' | 'refinance' | 'second_lien'`.

## Tests

- Golden cases for both kinds, recorded by running the four callback bodies taken
  from the modal source at `origin/main` over synthetic inputs before the move.
  The shared builders must match them exactly.
- A case per kind that re-saves a record through a caller supplying no groups and
  shows everything entered is unchanged.
- A case per kind built from the defaults alone.
- Synthetic inputs only: the fixtures are copied into a public repository.
- Fixtures as a cases file plus JSON, the same pattern as
  `scenarioRecordGoldenCases.fixture.ts` and
  `__fixtures__/scenario-record-golden.json`.

## Out of scope

Purchase records, the `save` API, and the scenario text endpoint. No change to
what any scenario saves.

## Hand-back

- The new modules' paths and exported names.
- The fixture paths, and what to add to `ENTRIES` and `TEST_DATA` in the app's
  `scripts/sync-website-mortgage.mjs`.
- A dry run of that script showing no `.tsx` file and no `config/siteBrand.ts`.
- Whether the branch is merged to `origin/main`. The app only syncs from there.
