import { GeoState } from './GeoState';

export class UT extends GeoState {
  public getLendersTitle(_loanAmount: number, salesPrice: number = 0): number {
    // Per mloengine: based on sales price, 0.82% minus $450 (owner's title)
    const premium = salesPrice * 0.0082 - 450;
    return parseFloat(premium.toFixed(2));
  }
}
