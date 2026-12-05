import { GeoState } from './GeoState';

const GA_TITLE_MINIMUM_PREMIUM = 200;

export class GA extends GeoState {
  public getLendersTitle(loanAmount: number): number {
    if (!(loanAmount > 0)) return 0;

    // Stewart Title Guaranty Georgia schedule of charges, effective April 20,
    // 2026 (original loan policy). Georgia rates are filed per underwriter, so
    // other underwriters can differ. Coverage is rounded up to the next $1,000
    // and the premium up to the next dollar.
    const roundedLoanAmount = Math.ceil(loanAmount / 1000) * 1000;

    let premium = 0;

    if (roundedLoanAmount <= 100000) {
      premium += roundedLoanAmount * 0.004;
    } else if (roundedLoanAmount <= 500000) {
      premium += 100000 * 0.004;
      premium += (roundedLoanAmount - 100000) * 0.0033;
    } else {
      premium += 100000 * 0.004;
      premium += 400000 * 0.0033;
      premium += (roundedLoanAmount - 500000) * 0.00295;
    }
    // toFixed first so floating-point noise cannot push a whole-dollar premium up.
    return Math.max(GA_TITLE_MINIMUM_PREMIUM, Math.ceil(parseFloat(premium.toFixed(2))));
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
