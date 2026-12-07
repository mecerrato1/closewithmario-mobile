export type RefinanceCustomLoanInputMode = 'amount' | 'ltv';

// Custom amounts are base loan amounts; the existing calculator applies
// financed fees and program limits after this conversion.
export function resolveRefinanceCustomLoan(
  propertyValue: number,
  loanAmount: number,
  inputMode: unknown = 'amount',
  ltv: unknown = null,
) {
  const customLoanInputMode: RefinanceCustomLoanInputMode = inputMode === 'ltv' ? 'ltv' : 'amount';
  const value = Number.isFinite(propertyValue) && propertyValue > 0 ? propertyValue : 0;
  const amount = Number.isFinite(loanAmount) && loanAmount > 0 ? loanAmount : 0;
  const customLtv = customLoanInputMode === 'ltv'
    ? typeof ltv === 'number' && Number.isFinite(ltv) && ltv > 0 ? ltv : 0
    : value > 0 ? Number(((amount / value) * 100).toFixed(6)) : 0;
  const customLoanAmount = customLoanInputMode === 'ltv'
    ? Math.round(value * (customLtv / 100))
    : amount;

  return { customLoanInputMode, customLtv, customLoanAmount };
}
