import { GeoState } from './GeoState';

export class KS extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    if (loanAmount < 1000) {
      return 0 + 200;
    } else if (loanAmount <= 50000) {
      return parseFloat(((loanAmount / 1000) * 2.5 + 200).toFixed(2));
    } else if (loanAmount <= 100000) {
      return parseFloat((125 + ((loanAmount - 50000) / 1000) * 2.0 + 200).toFixed(2));
    } else if (loanAmount <= 500000) {
      return parseFloat((225 + ((loanAmount - 100000) / 1000) * 1.75 + 200).toFixed(2));
    } else {
      return parseFloat((925 + ((loanAmount - 500000) / 1000) * 1.5 + 200).toFixed(2));
    }
  }
}
