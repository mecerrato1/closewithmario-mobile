import { GeoState } from './GeoState';

export class CO extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    // Title insurance is 0.4% of loan amount
    return parseFloat((loanAmount * 0.004).toFixed(2));
  }

  // CO deed tax is always 0.01% of sales price
  public getDeedTax(_loanAmount: number, _includeSellerDeed: boolean = false, salesPrice: number = 0): number {
    return parseFloat((salesPrice * 0.0001).toFixed(2));
  }
}
