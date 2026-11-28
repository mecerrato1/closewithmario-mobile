import { GeoState } from './GeoState';

export class KY extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    // Kentucky Standard Title tiered rate structure per $1,000 + $200 base premium
    const tier1 = 3.55 * Math.min(loanAmount, 100000) / 1000;
    const tier2 = 2.75 * Math.max(Math.min(loanAmount, 500000) - 100000, 0) / 1000;
    const tier3 = 2.40 * Math.max(Math.min(loanAmount, 5000000) - 500000, 0) / 1000;
    const tier4 = 1.75 * Math.max(loanAmount - 5000000, 0) / 1000;

    const totalPremium = tier1 + tier2 + tier3 + tier4 + 200;
    return parseFloat(totalPremium.toFixed(2));
  }

  public getDeedTax(_loanAmount: number, includeSellerDeed: boolean = false, salesPrice: number = 0): number {
    // KY doesn't charge transfer tax on refinances
    if (salesPrice <= 0) return 0;
    // Only if the buyer is paying it (includeSellerDeed flag)
    if (!includeSellerDeed) return 0;
    // KY state real estate transfer tax: $0.50 per $500 (or fraction) of consideration
    const transferTax = Math.ceil(salesPrice / 500) * 0.50;
    return parseFloat(transferTax.toFixed(2));
  }
}
