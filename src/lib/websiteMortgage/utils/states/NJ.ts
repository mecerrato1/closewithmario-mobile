import { GeoState } from './GeoState';

export class NJ extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    let baseCost: number;

    if (loanAmount <= 28000) {
      baseCost = 150;
    } else if (loanAmount <= 100000) {
      baseCost = 5.25 * (loanAmount / 1000);
    } else if (loanAmount <= 500000) {
      baseCost = 525 + 4.0 * ((loanAmount - 100000) / 1000);
    } else if (loanAmount <= 2000000) {
      baseCost = 2125 + 2.75 * ((loanAmount - 500000) / 1000);
    } else {
      baseCost = 6250 + 2.25 * ((loanAmount - 2000000) / 1000);
    }

    // Add $100 per mloengine
    return parseFloat((baseCost + 100).toFixed(2));
  }

  public getDeedTax(_loanAmount: number, _includeSellerDeed: boolean = false, salesPrice: number = 0): number {
    // NJ "mansion tax" - 1% of sales price for $1M+
    if (salesPrice >= 1000000) {
      return parseFloat((salesPrice * 0.01).toFixed(2));
    }
    return 0;
  }
}
