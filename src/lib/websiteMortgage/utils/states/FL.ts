// src/utils/states/FL.ts
export class FL {
  // Florida original-risk title premium schedule. Fractional thousands are
  // calculated in $100 increments and the minimum premium is $100.
  getLendersTitle(loanAmount: number): number {
    const policyAmount = Math.ceil(Math.max(0, loanAmount) / 100) * 100;
    if (policyAmount === 0) return 0;

    const tier1 = Math.min(policyAmount, 100_000) * 0.00575;
    const tier2 = Math.max(Math.min(policyAmount, 1_000_000) - 100_000, 0) * 0.005;
    const tier3 = Math.max(Math.min(policyAmount, 5_000_000) - 1_000_000, 0) * 0.0025;
    const tier4 = Math.max(Math.min(policyAmount, 10_000_000) - 5_000_000, 0) * 0.00225;
    const tier5 = Math.max(policyAmount - 10_000_000, 0) * 0.002;

    return parseFloat(Math.max(100, tier1 + tier2 + tier3 + tier4 + tier5).toFixed(2));
  }

  // Intangible tax on note
  getIntangibleTax(loanAmount: number): number {
    return parseFloat((loanAmount * 0.002).toFixed(2));
  }

  // Mortgage doc stamps (borrower) + optional seller deed stamps
  // If includeSellerTransfer is true, add seller deed stamps on price using MD rate exception
  getDeedTax(loanAmount: number, includeSellerTransfer: boolean, salesPrice: number, county: string): number {
    const borrowerDocStamps = Math.ceil(Math.max(0, loanAmount) / 100) * 0.35;
    let sellerDeed = 0;
    if (includeSellerTransfer) {
      const ratePerHundred = county === 'Miami-Dade' ? 0.60 : 0.70;
      sellerDeed = Math.ceil(Math.max(0, salesPrice) / 100) * ratePerHundred;
    }
    return parseFloat((borrowerDocStamps + sellerDeed).toFixed(2));
  }

  // Whether buyer customarily pays Owner's title premium by county
  // Per your requirement: ONLY Miami-Dade & Broward buyer pays owner's title
  buyerPaysOwnersTitle(county: string): boolean {
    return county === 'Miami-Dade' || county === 'Broward';
  }
}
