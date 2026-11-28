import { GeoState } from './GeoState';

export class NV extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    if (loanAmount <= 50000) {
      return 487;
    } else if (loanAmount <= 100000) {
      return parseFloat((((loanAmount - 50000) / 10000) * 43.26 + 487 + 350).toFixed(2));
    } else if (loanAmount <= 200000) {
      return parseFloat((((loanAmount - 100000) / 10000) * 32.45 + 703 + 350).toFixed(2));
    } else if (loanAmount <= 300000) {
      return parseFloat((((loanAmount - 200000) / 10000) * 29.87 + 1027.5 + 350).toFixed(2));
    } else if (loanAmount <= 1000000) {
      return parseFloat((((loanAmount - 300000) / 10000) * 21.63 + 1326.2 + 350).toFixed(2));
    } else if (loanAmount <= 3000000) {
      return parseFloat((((loanAmount - 1000000) / 10000) * 19.06 + 2840.3 + 350).toFixed(2));
    } else if (loanAmount <= 5000000) {
      return parseFloat((((loanAmount - 3000000) / 10000) * 14.94 + 6652.3 + 350).toFixed(2));
    } else {
      return parseFloat((((loanAmount - 5000000) / 10000) * 14.94 + 9640.3 + 350).toFixed(2));
    }
  }
}
