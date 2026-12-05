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
     inputs: PurchaseScenarioInputs;      // plain values, no React, no strings to parse
     result: ComputeScenarioResult;       // from computeScenario
     existing?: {                         // the record being re-saved, if any
       scenarioData?: Record<string, unknown>;
       borrowerInputs?: Record<string, unknown>;
       qualificationState?: Record<string, unknown>;
       resultSnapshot?: Record<string, unknown>;
     } | null;
     lead?: { subjectAddress?: string | null; subjectCity?: string | null } | null;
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

2. **Keep what the caller does not know.** The modal already spreads the saved
   `calculatorState` under the new values. The shared builder must do the same
   for every part: anything in `existing` that the caller did not supply stays
   as it was. The app does not edit qualification (income, debts, ratio caps),
   property tax lookup details, buydowns, MI buyout, custom fees or new
   construction dates, and a save from the phone must leave all of them intact.

3. **A way to tell what a scenario uses.** A pure helper such as
   `getPurchaseScenarioFeatures(record)` returning flags (buydown, MI buyout,
   custom fees, interest-only, waived escrows, new construction, flood
   insurance, EMD, grant, USDA options beyond the fee payment choice). The app
   opens a scenario view-only when it uses something the phone cannot edit.

4. **Small helpers the app currently has to copy by hand.** Move these next to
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

## Tests

- Golden cases for the record builder next to `scenarioEngine.golden.test.ts`,
  recorded from the modal's current output before the move, so the refactor is
  shown to change nothing. Put the fixture where the sync script can copy it,
  like `scenarioGoldenCases.fixture.ts`, so the app can run the same cases.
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
  app repository, with the new module added to its `ENTRIES`, copies it without
  pulling in any component file.
