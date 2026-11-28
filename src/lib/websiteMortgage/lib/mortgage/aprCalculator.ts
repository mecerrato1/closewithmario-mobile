// src/lib/mortgage/aprCalculator.ts
// FHA and USDA use scheduled insurance cash flows. Other programs retain the
// existing MLOEngine approximation.

import { LoanType } from '../../utils/calculateMI';
import { calculateUsdaApr } from '../../utils/usda';
import { calculateFhaApr } from '../../utils/fhaApr';
import { getFhaMipTerms } from '../../utils/fhaMortgageInsurance';

export type AprInput = {
  loanAmount: number;
  /** Note rate as a percent, e.g. 6.5 for 6.5% */
  noteRatePct: number;
  /** Loan term in months (e.g. 360) */
  termMonths: number;
  /** Annual MI rate as a percent, e.g. 0.5 for 0.5%. 0 if no MI. */
  annualMiRatePct: number;
  /** Sum of upfront / prepaid finance charges that count toward APR. */
  aprFees: number;
  loanType: LoanType;
  fhaLtvPercent?: number;
  fhaFinanceUfmip?: boolean;
  buydownAdjustment?: { upfrontCharge: number; monthlyReductions: readonly number[] };
};

/**
 * Mloengine adjusts monthly MI by loan type to approximate how long MI runs
 * relative to the full loan term when computing the APR-effective monthly
 * payment. Conventional MI drops off around 78% LTV (≈1/1.3 of the term);
 * FHA and USDA are handled separately with their actual premium schedules.
 */
function getMonthlyMiAdjustment(loanType: LoanType): number {
  switch (loanType) {
    case 'VA':
      return 0.745;
    case 'DSCR':
    case 'Jumbo':
      return 1;
    case 'Conventional':
    default:
      return 1.3;
  }
}

export function calculateAPR(input: AprInput): number {
  if (input.loanType === 'FHA') {
    const termYears = input.termMonths / 12;
    const { durationMonths } = getFhaMipTerms({
      baseLoanAmount: input.fhaFinanceUfmip === false ? input.loanAmount : input.loanAmount / 1.0175,
      ltvPercent: input.fhaLtvPercent ?? 96.5, termYears,
    });
    return calculateFhaApr({
      loanAmount: input.loanAmount, noteRatePct: input.noteRatePct, termYears,
      annualMipRatePct: input.annualMiRatePct, mipDurationMonths: durationMonths,
      financeUfmip: input.fhaFinanceUfmip, aprFees: input.aprFees + (input.buydownAdjustment?.upfrontCharge ?? 0),
      monthlyPaymentReductions: input.buydownAdjustment?.monthlyReductions,
    });
  }
  if (input.loanType === 'USDA') {
    return calculateUsdaApr({ ...input, annualFeeRatePct: input.annualMiRatePct });
  }
  const {
    loanAmount,
    noteRatePct,
    termMonths,
    annualMiRatePct,
    aprFees,
    loanType,
  } = input;

  if (!Number.isFinite(loanAmount) || loanAmount <= 0) return noteRatePct;
  if (!Number.isFinite(noteRatePct) || noteRatePct <= 0) return noteRatePct;
  if (!Number.isFinite(termMonths) || termMonths <= 0) return noteRatePct;

  const adjustment = getMonthlyMiAdjustment(loanType);
  const monthlyBaseRate = noteRatePct / 100 / 12;
  const monthlyMiRate =
    annualMiRatePct > 0 ? annualMiRatePct / 100 / (12 * adjustment) : 0;
  const effectiveMonthlyRate = monthlyBaseRate + monthlyMiRate;

  const monthlyPayment =
    effectiveMonthlyRate > 0
      ? (loanAmount *
          (effectiveMonthlyRate * Math.pow(1 + effectiveMonthlyRate, termMonths))) /
        (Math.pow(1 + effectiveMonthlyRate, termMonths) - 1)
      : loanAmount / termMonths;

  // Iterative solver mirroring mloengine. Starts at the note rate and walks
  // upward in shrinking steps until the present value of the cash flows plus
  // the upfront fees equals the loan amount.
  let aprGuess = noteRatePct / 100;
  const tolerance = 1e-7;
  let increment = 0.0001;
  let count = 0;

  while (count < 500) {
    count += 1;
    let presentValue = aprFees + (input.buydownAdjustment?.upfrontCharge ?? 0);
    const monthlyApr = aprGuess / 12;
    for (let i = 1; i <= termMonths; i += 1) {
      presentValue += (monthlyPayment - (input.buydownAdjustment?.monthlyReductions[i - 1] ?? 0)) / Math.pow(1 + monthlyApr, i);
    }

    const difference = loanAmount - presentValue;
    if (Math.abs(difference) <= tolerance) {
      break;
    }

    if (presentValue > loanAmount) {
      aprGuess += increment;
    } else {
      aprGuess -= increment;
      increment /= 2;
    }

    if (increment < 1e-12) {
      break;
    }
  }

  const result = aprGuess * 100;
  if (!Number.isFinite(result) || result <= 0) return noteRatePct;
  return parseFloat(result.toFixed(3));
}
