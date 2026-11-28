import { GeoState } from './GeoState';

export class MA extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    if (loanAmount < 1000) {
      return 0;
    } else if (loanAmount <= 39000) {
      return 100;
    } else if (loanAmount <= 1000000) {
      return parseFloat(((loanAmount / 1000) * 2.5).toFixed(2));
    } else if (loanAmount <= 8000000) {
      return parseFloat((2500 + ((loanAmount - 1000000) / 1000) * 2).toFixed(2));
    } else {
      return parseFloat((16500 + ((loanAmount - 8000000) / 1000) * 2).toFixed(2));
    }
  }
}
