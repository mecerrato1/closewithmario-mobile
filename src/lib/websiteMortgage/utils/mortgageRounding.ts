import type { LoanType } from './calculateMI';

/** HUD 4000.1: FHA mortgage amounts round down to the nearest whole dollar.
 * Keep floating-point noise from dropping an already whole-dollar amount.
 * https://www.hud.gov/sites/dfiles/OCHCO/documents/40001-hsgh-update16-5.pdf
 */
export function roundMortgageAmount(amount: number, loanType: LoanType): number {
  return loanType === 'FHA' ? Math.floor(amount + Number.EPSILON * Math.max(1, Math.abs(amount)) * 4) : amount;
}

/** The fraction not financed remains a cash settlement requirement. */
export function mortgageRoundingCash(amount: number, loanType: LoanType): number {
  return Math.max(0, Math.round((amount - roundMortgageAmount(amount, loanType)) * 100) / 100);
}
