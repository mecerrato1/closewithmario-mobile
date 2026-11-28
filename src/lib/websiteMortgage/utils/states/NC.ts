import { GeoState } from './GeoState';

export class NC extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    if (loanAmount < 1000) {
      return 0;
    } else if (loanAmount <= 100000) {
      return parseFloat(((loanAmount / 1000) * 2.54).toFixed(2));
    } else if (loanAmount <= 500000) {
      return parseFloat((254 + ((loanAmount - 100000) / 1000) * 1.98).toFixed(2));
    } else if (loanAmount <= 2000000) {
      return parseFloat((1046 + ((loanAmount - 500000) / 1000) * 1.29).toFixed(2));
    } else if (loanAmount <= 7000000) {
      return parseFloat((2981 + ((loanAmount - 2000000) / 1000) * 0.99).toFixed(2));
    } else {
      return parseFloat((7931 + ((loanAmount - 7000000) / 1000) * 0.69).toFixed(2));
    }
  }
}
