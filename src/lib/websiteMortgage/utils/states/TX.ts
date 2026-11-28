import { GeoState } from './GeoState';

export class TX extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    if (loanAmount <= 100000) {
      return 832; // Minimum charge for policies up to $100,000
    }
    const excessAmount = loanAmount - 100000;
    const additionalCost = Math.round(excessAmount * 0.00527);
    return 832 + additionalCost;
  }
}
