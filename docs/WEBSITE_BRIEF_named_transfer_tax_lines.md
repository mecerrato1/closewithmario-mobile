# Website brief: name the tax lines in a LodeStar quote

For a session working in the website repository (`marios-personal`). The mobile
app will not edit that repository. Paths and line references are from
`origin/main` at eab4df46.

## Why

A live quote for a $1,200,000 purchase in New York County, New York, with a
$1,140,000 conventional loan, comes back as:

| Line shown | Amount | What it actually is |
|---|---|---|
| Mortgage tax | $21,945 | NYC mortgage recording tax, borrower's share (1.925% of the loan) |
| Transfer tax | $12,000 | The mansion tax (1% of the price). The ordinary transfer taxes are the seller's. |

The amounts are right. The label is not: a loan officer reading "Transfer tax
$12,000" cannot tell it is the mansion tax, and where a buyer owes both a
transfer tax and a mansion tax they arrive as one figure.

The cause is in `server/_lib/lodestar-client.ts`, `mapLodeStarQuote`.
`transfer_taxes.borrower` and `transfer_taxes.seller` are lists of
`{ type, amount }`, but they are only summed (`sumTaxes`) into `mortgageTax`,
`buyerTransferTax` and `sellerTransferTax`. The `type` names are dropped.

Title agent fees and recording fees already keep their names
(`titleAgentFeeItems`, `recordingFeeItems`, built with `toFeeItems`). Taxes need
the same.

## What to change

1. **`server/_lib/lodestar-client.ts`** — in `mapLodeStarQuote`, add three
   optional lists built with `toFeeItems` over `flattenTaxItems(...)`, named by
   `type`:
   - `mortgageTaxItems`: borrower lines where `MORTGAGE_TAX_PATTERN` matches
   - `buyerTransferTaxItems`: the other borrower lines
   - `sellerTransferTaxItems`: every seller line

   Each list must add up to its existing total. Keep the totals as they are.

2. **`src/lib/closing-costs/lodestar-contract.ts`** — add the three lists to
   `lodeStarQuoteSchema` as `z.array(feeItemSchema).max(40).optional()`, like
   the two that exist.

3. **`src/lib/closing-costs/lodestarQuote.ts`** — pass the lists through where
   a quote becomes `ExternalStateClosingCosts` (around line 110).

4. **`src/lib/mortgage/closingCostCalculator.ts`**
   - `ExternalStateClosingCosts`: add the three optional
     `ClosingCostFeeItem[]` lists.
   - The function that cleans a quote (around line 527): run them through
     `feeItems(...)` as it does for `titleAgentFeeItems`.
   - The result: expose them next to `quotedTitleAgentFeeItems` and
     `quotedRecordingFeeItems`, for example `quotedMortgageTaxItems` and
     `quotedTransferTaxItems`. `quotedTransferTaxItems` should hold the buyer's
     lines, plus the seller's lines only when the buyer is paying the seller's
     transfer tax, so it always adds up to the transfer tax in the totals
     (see line 665).
   - No change to any total.

5. **The website's own Cash to Close list** — show the named lines in place of
   the single "Transfer tax" and "Mortgage tax" rows when the lists are
   present, falling back to today's rows when they are not.

## Must stay true

- Every total is unchanged: same quote in, same cash to close out.
- The lists are optional everywhere. A scenario saved before this change has
  none and must open and compute exactly as it does now.
- The lists are saved with the scenario inside `externalStateCosts`, as the two
  existing lists are, so a reopened scenario shows the same names.
- Names are bounded and zero lines dropped, as `toFeeItems` already does.
- Florida and formula-only states are untouched.

## Tests

- `mapLodeStarQuote`: a response with a mansion tax and a mortgage tax on the
  borrower side and a transfer tax on the seller side yields three lists whose
  sums equal `mortgageTax`, `buyerTransferTax` and `sellerTransferTax`.
- Nested arrays (some states send arrays of arrays) still flatten into the lists.
- A quote without the lists passes the schema and computes the same totals.
- `computeScenario`: with "buyer pays seller transfer tax" on, the transfer tax
  lines include the seller's and add up to the transfer tax in the result.

## Hand back to the app

Say when it is on `origin/main` and give the commit. The app then syncs its
copy of `src/lib/mortgage` with `scripts/sync-website-mortgage.mjs`, reads the
new lists in `src/features/calculator/places.ts` (`readQuote`) and shows them
in the Breakdown in place of the "Mortgage tax" and "Transfer tax" lines.

One thing to report back: the exact `type` text LodeStar sends for the New York
mansion tax and for the NYC mortgage recording tax, so the app's tests can use
real names.
