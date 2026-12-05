# Website brief: one shared recipe for the saved scenario record

For a session working in the website repository (`marios-personal`). The mobile
app will not edit that repository.

## Why

The mobile app is getting full create, edit and save of purchase scenarios on a
lead. It already runs the website's math: `scripts/sync-website-mortgage.mjs`
in the app copies `src/lib/mortgage/computeScenario.ts` and everything it
imports.

What it cannot copy is the record that Save writes. That record is built inside
`src/sections/admin/crm/components/PaymentCalculatorModal.tsx`, from React
state, by four callbacks:

| Callback | Writes |
|---|---|
| `buildQualificationScenarioData` | `scenarioData` (including `calculatorState`) |
| `buildQualificationBorrowerInputs` | `borrowerInputs` |
| `buildQualificationState` | `qualificationState` |
| `buildResultSnapshot` | `resultSnapshot` |

(Around lines 6809, 7103, 7168 and 7677 at commit 7c6bf0cf; they may have moved.)

The buyer and Realtor links, DPA form prefill, the bond checklist, the XML
scenario update and the property check all read that record. If the app wrote
its own version by hand, the two would drift and a phone-saved scenario could
show wrong numbers in those places.

## What to build

A React-free module under `src/lib/mortgage/`, for example
`src/lib/mortgage/scenarioRecord.ts`, that both the modal and the app call.

1. **Purchase record builder.** One pure function that takes plain inputs and
   returns the four parts the `save` action of `api/leads/scenarios.ts` expects:

   ```ts
   buildPurchaseScenarioRecord(input: {
     inputs: PurchaseScenarioInputs;      // plain values, no React, in groups (see 2)
     result: ComputeScenarioResult;       // from computeScenario
     overrides?: {                        // the modal's live Cash to Close values
       closingCostResult?: ...;
       dpaAmount?: number | null;
       dpaMonthlyPayment?: number | null;
       apr?: number | null;
       financedFeeRate?: number | null;
     };
     existing?: {                         // the record being re-saved, if any
       scenarioData?: Record<string, unknown>;
       borrowerInputs?: Record<string, unknown>;
       qualificationState?: Record<string, unknown>;
       resultSnapshot?: Record<string, unknown>;
     } | null;
     lead?: {
       subjectAddress?: string | null;
       subjectCity?: string | null;
       subjectZipcode?: string | null;
       calculatorState?: Record<string, unknown> | null;
     } | null;
     now?: Date;                          // for generatedAt, so tests are stable
   }): {
     scenarioData: Record<string, unknown>;
     borrowerInputs: Record<string, unknown>;
     qualificationState: Record<string, unknown>;
     resultSnapshot: Record<string, unknown>;
   }
   ```

   The modal's four callbacks then become thin calls into it. Their output for
   the same inputs must not change.

   - **Overrides.** The modal's snapshot takes closing costs, DPA amount, DPA
     monthly payment, APR and the financed fee rate from its Cash to Close
     section, and saves nulls when that section has not reported yet. The modal
     passes those values as `overrides`. The app passes none and gets the values
     from `result`.
   - **Typed text stays typed text.** The saved `calculatorState` holds earnest
     money and grant as the text that was typed. Those inputs accept a string or
     a number and are stored as given.

2. **Keep what the caller does not know, by group.** The modal rebuilds three of
   the four parts from scratch today, so a blanket merge over `existing` would
   make its re-saves keep stale keys. Instead `inputs` is made of groups:

   | Group | Holds |
   |---|---|
   | loan terms | price, down payment, loan type, rate, term |
   | property and tax lookup | address, taxes, insurance, HOA, lookup details |
   | qualification | income, debts, ratio caps |
   | credits | seller credit, EMD, grant |
   | options | interest-only, waived escrows, new construction dates, buydown plan, reserves |

   The exact fields in each group follow the modal's code.

   A group the caller omits is carried over whole from `existing`. A group the
   caller supplies is rebuilt. `calculatorState` is always spread over the
   existing one, so buydown, MI buyout, custom fees, discount points and DPA
   survive. The modal supplies every group; the app supplies only the ones it
   edits, and a save from the phone leaves the rest intact.

3. **A way to compute from a saved record.** A pure helper, for example
   `getComputeInputsFromScenarioRecord(record)`, that turns a saved record into
   `computeScenario` inputs, including the preserved `calculatorState`. The app
   recalculates through it, so the snapshot numbers reflect the buydown and
   custom fees the save is preserving.

4. **A way to tell what a scenario uses.** A pure helper such as
   `getPurchaseScenarioFeatures(record)` returning plain flags only: `dpa`,
   `secondDpa`, buydown, MI buyout, custom fees, discount points, interest-only,
   waived escrows, new construction, reserves, flood insurance, EMD, grant,
   seller credit, USDA options beyond the fee payment choice. The website does
   not decide what is view-only. The app does, from the flags, so the website
   needs no change when the phone learns a new feature. (The phone already
   edits DPA and a second DPA.)

5. **Small helpers the app currently has to copy by hand.** Move these next to
   the math so the sync script picks them up:
   - `parseQuickOptionPrices`, `parseQuickOptionRates`, `getSteppedAnnualTaxes`,
     `getQuickOptionName`, `MAX_QUICK_OPTIONS` and `DEFAULT_TAX_STEP_PCT` from
     `components/payment-calculator/quickScenarioOptions.ts`
   - `getMinimumScenarioDownPaymentPct` and `getLoanTypeValue` from
     `components/payment-calculator/scenarioRecordValues.ts`
   - the generated purchase scenario name
     (`formatGeneratedPurchaseScenarioName`, `isGeneratedPurchaseScenarioName`)

## Rules the sync script imposes

- No React, no DOM, no `window`, no `lead` object: plain data in, plain data out.
- Relative imports only, and only of files that are themselves React-free. The
  script follows every relative import and copies the file, so one import of a
  component file would pull the UI into the app.
- Keep the `.js` suffix on relative imports as the rest of `src/lib/mortgage`
  does; the script strips it.
- Extra files the qualification part brings along are accepted when React-free:
  `utils/usdaQualification.ts` (the app already has it) and
  `lib/realtorShareUpdates.ts`.
- Not `config/siteBrand.ts`. The app repository is public and that file holds
  sender addresses and hostnames the app has no use for. Split the types the
  builder needs into their own file first and import that.

## Tests

- Golden cases for the record builder next to `scenarioEngine.golden.test.ts`.
  The modal cannot be mounted in a test, so record them by running the four
  callback bodies, taken from the modal source at `origin/main`, over synthetic
  inputs before the move. The shared builder must then match them exactly.
- Put the cases file and its JSON where the sync script can copy them, the same
  pattern as `scenarioGoldenCases.fixture.ts` and
  `__fixtures__/scenario-golden.json`, so the app can run the same cases. The
  app adds both paths to the script's `TEST_DATA`.
- Synthetic inputs only: no real borrower names, addresses or numbers.
- One case that re-saves a record holding qualification data, a buydown and
  custom fees through a caller that supplies none of them, and checks they
  survive.

## Out of scope

Refinance and 2nd lien records (`buildRefinanceScenarioData`,
`buildSecondLienScenarioData` and their snapshots). They come after purchase and
would follow the same pattern.

## One question to answer in the hand-back

The app will text a comparison image through the website's texting line
(`api/leads/scenario-mms.ts`). Please note the request it expects for
`bootstrap`, `send` and status (field names, image format and size limit), or
say where that is documented.

## Done when

- The modal saves through the shared builder and its tests pass unchanged.
- `node scripts/sync-website-mortgage.mjs ../marios-personal origin/main` in the
  app repository, with the new module added to its `ENTRIES` and the two fixture
  paths added to its `TEST_DATA`, copies them without pulling in any component
  file or `config/siteBrand.ts`.
- The hand-back lists the module path, the exported names, the two fixture
  paths and the `scenario-mms` request shape.
