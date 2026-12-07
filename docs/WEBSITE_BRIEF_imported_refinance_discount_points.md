# Website brief: discount points on an imported refinance

For a session working in the website repository (`marios-personal`). The mobile
app will not edit that repository. Line numbers are from `origin/main` at d2ad9ee6.

## What is wrong

A refinance scenario created by the XML import ("Imported from XML") keeps its
discount points inside `scenarioData.calculatorState.discountPoints`, with the
purchase settings. It has no `scenarioData.discountPoints` of its own.

The two readers disagree about that record:

| Reader | Where it looks | Result for an import with 1.253 points |
|---|---|---|
| The Scenario Builder screen, `PaymentCalculatorModal.tsx` line 4714 | `savedRefinanceRecord.discountPoints`, then `lead.calculator_state.discountPoints` | 1.253 |
| The shared reader, `getRefinanceInputsFromRecord` in `src/lib/mortgage/refinanceRecord.ts` line 536 | `scenarioData.discountPoints` only | 0 |

So the website shows the points and anything built on the shared reader does
not. On the phone the scenario opened with no discount points and closing costs
about $4,600 lower than the website for the same record.

`getRefinanceScenarioFeatures` (line 772) has the same gap: it reports
`discountPoints: false` for that record.

## What to change

Either of these fixes it; the first is the smaller change.

1. **Shared reader:** in `getRefinanceInputsFromRecord` and
   `getRefinanceScenarioFeatures`, when `scenarioData.discountPoints` is absent,
   fall back to `calculatorState.discountPoints`. A value that is present,
   including 0, must win, so a refinance saved with no points stays at none.
2. **Import:** have the XML import (`api/leads/xml-scenario*.ts`) write
   `scenarioData.discountPoints` for a refinance. Records already imported would
   still need the fallback or a one-off correction, so this alone is not enough.

I have not read the import code, so I do not know whether it writes other
refinance answers in the purchase place as well. Worth checking while there:
compare what the import writes with what `getRefinanceInputsFromRecord` reads.

## Shape of an affected record

Made-up amounts; the keys are the ones on a real imported refinance. Note there
are no totals (`totalMonthlyPayment`, `closingFees`) and no result snapshot.

```json
{
  "scenarioKind": "refinance",
  "refinanceType": "customLoanAmount",
  "loanType": "Conventional",
  "propertyState": "NY",
  "county": "Kings",
  "propertyValue": 650000,
  "salesPrice": 650000,
  "customLoanAmount": 367601,
  "loanAmount": 367601,
  "interestRate": 7.25,
  "termYears": 30,
  "creditScore": 750,
  "annualTax": 9000,
  "annualIns": 2400,
  "monthlyHoa": 0,
  "downPaymentPct": 0,
  "financedFeeRate": 0,
  "calculatorState": {
    "discountPoints": 1.253,
    "sellerCredit": 0,
    "sellerCreditType": "amount",
    "useDpa": false,
    "xmlImport": { "source": "...", "version": 1 }
  }
}
```

A test worth adding beside the golden cases: this record read by
`getRefinanceInputsFromRecord` gives `loan.discountPoints === 1.253`, and built
again with `buildRefinanceScenarioRecord` it holds `scenarioData.discountPoints
=== 1.253`.

## What the app does meanwhile

`src/features/calculator/refinance.ts` (`groupsOf`) applies the same fallback
after calling the shared reader. Once the website has it and the app is
re-synced, that workaround can be removed; the app's test "an imported
refinance with answers but no totals…" will still pass without it.

## Two things seen on the same scenario, not part of this change

Reported so someone can decide; neither was investigated in the website code.

- **Formula taxes outside Florida.** With no live quote applied, the New York
  refinance showed "Intangible tax" and "Doc stamps / deed tax" at 0.2% and
  0.35% of the loan, which are Florida's rates. The live quote for the same
  scenario gave a mortgage tax of 0.8% of the loan.
- **The screen sat on the formulas while the phone had a quote.** The county has
  several townships and no county-wide entry, so a quote needs one chosen. If
  the website was waiting for that choice, nothing on the closing-cost card said
  so: the lines carried "LIVE QUOTE REPLACES" tags beside formula amounts.

## Hand-back

When merged, say so in the mobile thread with the merge commit. Nothing new is
needed in the sync script: `refinanceRecord.ts` is already copied.
