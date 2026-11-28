import { GeoState } from './GeoState';

export class AZ extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    const roundedLoanAmount = Math.ceil(loanAmount / 1000) * 1000;
    let calculatedRate: number;

    if (roundedLoanAmount <= 250000) {
      calculatedRate = (roundedLoanAmount / 1000) * 4.08;
    } else if (roundedLoanAmount <= 500000) {
      calculatedRate = (roundedLoanAmount / 1000) * 4.08;
    } else if (roundedLoanAmount <= 750000) {
      calculatedRate = (roundedLoanAmount / 1000) * 3.9;
    } else if (roundedLoanAmount <= 1000000) {
      calculatedRate = (roundedLoanAmount / 1000) * 3.85;
    } else {
      calculatedRate = (roundedLoanAmount / 1000) * 3.8;
    }

    return parseFloat(calculatedRate.toFixed(2));
  }
}
