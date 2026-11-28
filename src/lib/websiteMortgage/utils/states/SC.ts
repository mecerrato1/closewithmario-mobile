import { GeoState } from './GeoState';

export class SC extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    let calculatedRate: number;

    if (loanAmount <= 50000) {
      calculatedRate = (loanAmount / 1000) * 4.32;
    } else if (loanAmount <= 100000) {
      calculatedRate = 216 + ((loanAmount - 50000) / 1000) * 3.6;
    } else if (loanAmount <= 500000) {
      calculatedRate = 396 + ((loanAmount - 100000) / 1000) * 2.52;
    } else if (loanAmount <= 5000000) {
      calculatedRate = 1404 + ((loanAmount - 500000) / 1000) * 2.16;
    } else {
      calculatedRate = 11124 + ((loanAmount - 5000000) / 1000) * 1.44;
    }

    return parseFloat((calculatedRate + 65).toFixed(2));
  }
}
