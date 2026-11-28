import { GeoState } from './GeoState';

export class GA extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    // Round up the loan amount to the nearest $1,000
    const roundedLoanAmount = Math.ceil(loanAmount / 1000) * 1000;

    let premium = 0;

    if (roundedLoanAmount <= 100000) {
      premium += roundedLoanAmount * 0.004;
    } else if (roundedLoanAmount <= 500000) {
      premium += 100000 * 0.004;
      premium += (roundedLoanAmount - 100000) * 0.0035;
    } else {
      premium += 100000 * 0.004;
      premium += 400000 * 0.0035;
      premium += (roundedLoanAmount - 500000) * 0.0031;
    }
    return parseFloat(premium.toFixed(2));
  }

  public getIntangibleTax(loanAmount: number): number {
    // Georgia intangible recording tax: $1.50 per $500 (or fraction),
    // capped at $25,000 for a single note.
    const taxableLoanAmount = Math.max(0, loanAmount);
    return Math.min(25_000, Math.ceil(taxableLoanAmount / 500) * 1.5);
  }

  public getDeedTax(_loanAmount: number, includeSellerDeed = false, salesPrice = 0): number {
    // The transfer tax is a seller charge unless the contract shifts it to the buyer.
    if (!includeSellerDeed || salesPrice <= 0) return 0;

    // $1 on the first $1,000 (or fraction), then $0.10 for each additional
    // $100 (or fraction) of consideration.
    const additionalConsideration = Math.max(0, salesPrice - 1_000);
    return parseFloat((1 + Math.ceil(additionalConsideration / 100) * 0.1).toFixed(2));
  }
}
