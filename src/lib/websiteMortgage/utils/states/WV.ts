import { GeoState } from './GeoState';

export class WV extends GeoState {
  // Lender's Title Insurance based on WV Title Insurance Rate Manual
  public getLendersTitle(loanAmount: number): number {
    let premium = 0;

    if (loanAmount <= 100000) {
      premium = (loanAmount / 1000) * 3.0;
    } else {
      premium = (100000 / 1000) * 3.0; // First $100k
      premium += ((loanAmount - 100000) / 1000) * 2.25; // $100,001+
    }

    return parseFloat(premium.toFixed(2));
  }
}
