import { GeoState } from './GeoState';

// North Carolina Title Insurance Rating Bureau regular rates, approved by the
// NC Department of Insurance effective October 1, 2025. Each tier is a rate
// per $1,000 applied to the coverage that falls inside it.
const NC_TITLE_TIERS: ReadonlyArray<{ upTo: number; ratePerThousand: number }> = [
  { upTo: 100_000, ratePerThousand: 2.78 },
  { upTo: 500_000, ratePerThousand: 2.17 },
  { upTo: 2_000_000, ratePerThousand: 1.41 },
  { upTo: 7_000_000, ratePerThousand: 1.08 },
  { upTo: Number.POSITIVE_INFINITY, ratePerThousand: 0.75 },
];
const NC_TITLE_MINIMUM_PREMIUM = 56;

export class NC extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    if (!(loanAmount > 0)) return 0;

    let premium = 0;
    let tierFloor = 0;
    for (const tier of NC_TITLE_TIERS) {
      const coverageInTier = Math.min(loanAmount, tier.upTo) - tierFloor;
      if (coverageInTier <= 0) break;
      premium += (coverageInTier / 1000) * tier.ratePerThousand;
      tierFloor = tier.upTo;
    }

    return parseFloat(Math.max(NC_TITLE_MINIMUM_PREMIUM, premium).toFixed(2));
  }

  public getDeedTax(_loanAmount: number, includeSellerDeed = false, salesPrice = 0): number {
    // G.S. 105-228.30: the excise tax is owed by the transferor (seller), so
    // the buyer's side is zero unless the contract shifts it to the buyer.
    if (!includeSellerDeed || salesPrice <= 0) return 0;

    // $1 on each $500, or fractional part, of the consideration.
    return Math.ceil(salesPrice / 500);
  }
}
