// src/utils/states/GeoState.ts
//
// Abstract base for state-specific closing-cost formulas.
// Ported from Loandock/mloengine (frontend/app/src/models/geoState).
// Each subclass implements at least getLendersTitle. Defaults below
// return 0 so states that don't levy a particular tax (e.g. CA, AZ
// for intangible) can simply omit the override.

export abstract class GeoState {
  public abstract getLendersTitle(
    loanAmount: number,
    salesPrice?: number,
    transactionType?: 'purchase' | 'refinance'
  ): number;

  public getIntangibleTax(loanAmount: number): number {
    void loanAmount;
    return 0;
  }

  public getDeedTax(
    loanAmount: number,
    includeSellerDeed = false,
    salesPrice = 0
  ): number {
    void loanAmount;
    void includeSellerDeed;
    void salesPrice;
    return 0;
  }

  /** State-level transfer tax that is separate from any county/local transfer tax. */
  public getStateTransferTax(salesPrice: number): number {
    void salesPrice;
    return 0;
  }
}
