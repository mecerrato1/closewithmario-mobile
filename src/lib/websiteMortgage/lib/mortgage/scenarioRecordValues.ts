// Small readers for saved scenario records. They sit beside the mortgage math, with
// relative imports only, so the mobile app's sync script copies them with it.
import type { LoanType } from '../../utils/calculateMI';

export function getRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function getFiniteNumber(value: unknown) {
  // Treat null/undefined/empty string as "absent" rather than coercing to 0.
  // Number(null) === 0 in JS, which previously caused override fields like
  // lendersTitleOverride to silently flip from null → 0 on reload, locking
  // refi closing costs to a fixed amount across new scenarios.
  if (value == null || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

export function getLoanTypeValue(value: unknown): LoanType {
  return value === 'Conventional' || value === 'FHA' || value === 'VA' || value === 'USDA' || value === 'DSCR' || value === 'Jumbo'
    ? value
    : 'Conventional';
}

export function isInterestOnlyEligibleLoanType(loanType: LoanType) {
  return loanType === 'Conventional' || loanType === 'Jumbo' || loanType === 'DSCR';
}

export function hasMortgageInsurance(monthlyMI: unknown, miRatePct: unknown) {
  const monthly = getFiniteNumber(monthlyMI) ?? 0;
  const rate = getFiniteNumber(miRatePct) ?? 0;
  return monthly > 0.005 || rate > 0.0001;
}

/** The Mortgage Credit Certificate income the Scenario Builder offers before one is typed. */
export const DEFAULT_MCC_MONTHLY_INCOME = 166.67;

export function getMinimumScenarioDownPaymentPct(loanType: LoanType) {
  if (loanType === 'FHA') return 3.5;
  if (loanType === 'VA' || loanType === 'USDA') return 0;
  if (loanType === 'DSCR') return 20;
  if (loanType === 'Jumbo') return 0;
  return 3;
}
