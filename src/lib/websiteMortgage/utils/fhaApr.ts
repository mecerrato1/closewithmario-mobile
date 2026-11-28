import { calculateFhaMipSchedule, type FhaMipInput } from './fhaMortgageInsurance';

/** Bona fide, reasonable title/settlement and cash-transaction realtor fees are
 * excluded. Tax service is the existing life-of-loan monitoring charge.
 * https://www.consumerfinance.gov/rules-policy/regulations/1026/4/#c-7
 */
export function getFhaAprClosingCharges(input: {
  fees: { underwritingFee: number; processingFee: number; taxServiceFee: number };
  discountPointsAmount?: number;
  dpaProgramFee?: number;
  cashUfmip?: number;
}) {
  return input.fees.underwritingFee + input.fees.processingFee + input.fees.taxServiceFee
    + (input.discountPointsAmount ?? 0) + (input.dpaProgramFee ?? 0) + (input.cashUfmip ?? 0);
}

/** Fixed-rate APR estimate with regular monthly periods (Reg Z Appendix J).
 * Fees include prepaid interest and UFMIP exactly once, whether cash or financed.
 * ARM adjustments and irregular first periods require additional contract data.
 * https://www.consumerfinance.gov/rules-policy/regulations/1026/j/
 */
export function calculateFhaApr(input: FhaMipInput & { aprFees: number; monthlyPaymentReductions?: readonly number[] }): number {
  const fallback = Number.isFinite(input.noteRatePct) ? input.noteRatePct : 0;
  const schedule = calculateFhaMipSchedule(input);
  const months = Math.round(input.termYears * 12);
  const amountFinanced = input.loanAmount - input.aprFees;
  if (!schedule.years.length || !Number.isFinite(amountFinanced) || amountFinanced <= 0) return fallback;
  const presentValue = (monthlyRate: number) => {
    let total = 0;
    for (let month = 1; month <= months; month += 1) {
      const pi = month === months ? schedule.finalPayment : schedule.monthlyPI;
      const mip = month <= (input.mipDurationMonths ?? months) ? schedule.years[Math.floor((month - 1) / 12)].monthlyMip : 0;
      total += (pi + mip - (input.monthlyPaymentReductions?.[month - 1] ?? 0)) / Math.pow(1 + monthlyRate, month);
    }
    return total;
  };
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 100; iteration += 1) {
    const mid = (low + high) / 2;
    if (presentValue(mid) > amountFinanced) low = mid;
    else high = mid;
  }
  return Number((((low + high) / 2) * 1200).toFixed(3));
}
