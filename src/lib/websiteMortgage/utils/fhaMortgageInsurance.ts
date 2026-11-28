const money = (value: number) => Math.round((value + Number.EPSILON * Math.max(1, Math.abs(value))) * 100) / 100;

/** Standard forward FHA loans under HUD 4000.1 Appendix 1.0 (03/20/2023).
 * The published $726,200 MIP threshold is not the current county loan limit.
 * Historical streamline/simple refinance exceptions require separate inputs.
 * https://www.hud.gov/sites/default/files/Housing/documents/40001-hsgh-Update-18.pdf#page=1774
 */
export function getFhaMipTerms(input: { baseLoanAmount: number; ltvPercent: number; termYears: number }) {
  const { baseLoanAmount, ltvPercent, termYears } = input;
  if (![baseLoanAmount, ltvPercent, termYears].every(Number.isFinite)
    || baseLoanAmount <= 0 || ltvPercent < 0 || termYears <= 0) return { annualRatePct: 0, durationMonths: 0 };
  const highBalance = money(baseLoanAmount) > 726200;
  const annualRatePct = termYears > 15
    ? highBalance ? (ltvPercent > 95 ? 0.75 : 0.7) : (ltvPercent > 95 ? 0.55 : 0.5)
    : highBalance ? (ltvPercent > 90 ? 0.65 : ltvPercent > 78 ? 0.4 : 0.15) : (ltvPercent > 90 ? 0.4 : 0.15);
  return {
    annualRatePct,
    durationMonths: Math.min(Math.round(termYears * 12), ltvPercent <= 90 ? 132 : Infinity),
  };
}

export type FhaMipInput = {
  loanAmount: number;
  noteRatePct: number;
  termYears: number;
  annualMipRatePct: number;
  financeUfmip?: boolean;
  upfrontMipRatePct?: number;
  mipDurationMonths?: number;
};
export type FhaMipYear = { year: number; averageBalance: number; monthlyMip: number };

/** Periodic MIP under HUD's original-amortization-schedule method.
 * The note amount includes UFMIP only when financed; HUD removes that portion
 * after rounding the annual premium, rather than reducing the note up front.
 * https://www.hud.gov/hud-partners/housing-premium-calculation
 */
function buildFhaSchedule(input: FhaMipInput, maxYears = 50) {
  const { loanAmount, noteRatePct, termYears, annualMipRatePct } = input;
  const upfrontMipRatePct = input.upfrontMipRatePct ?? 1.75;
  if (![loanAmount, noteRatePct, termYears, annualMipRatePct, upfrontMipRatePct].every(Number.isFinite)
    || loanAmount <= 0 || noteRatePct < 0 || termYears <= 0 || termYears > 50 || annualMipRatePct < 0 || upfrontMipRatePct < 0) {
    return { years: [] as FhaMipYear[], monthlyPI: 0, finalPayment: 0 };
  }

  const months = Math.max(1, Math.round(termYears * 12));
  const monthlyRate = noteRatePct / 1200;
  const payment = money(monthlyRate > 0
    ? loanAmount * monthlyRate / -Math.expm1(-months * Math.log1p(monthlyRate))
    : loanAmount / months);
  let balance = money(loanAmount);
  let balanceTotal = 0;
  let finalPayment = payment;
  const years: FhaMipYear[] = [];
  const durationMonths = input.mipDurationMonths ?? months;
  // Each year averages beginning balances; the next starts after payment 12.
  for (let month = 0; month < Math.min(months, maxYears * 12); month += 1) {
    balanceTotal += balance;
    const interest = money(money(balance * noteRatePct) / 1200);
    if (month === months - 1) finalPayment = money(balance + interest);
    balance = money(Math.max(0, balance + interest - payment));
    if ((month + 1) % 12 === 0 || month === months - 1) {
      const monthsInYear = month % 12 + 1;
      const averageBalance = balanceTotal / monthsInYear;
      let annualPremium = money(averageBalance * annualMipRatePct / 100);
      if (input.financeUfmip !== false) annualPremium = money(annualPremium / (1 + upfrontMipRatePct / 100));
      years.push({ year: years.length + 1, averageBalance,
        monthlyMip: month - monthsInYear + 1 < durationMonths ? money(annualPremium / 12) : 0 });
      balanceTotal = 0;
    }
  }
  return { years, monthlyPI: payment, finalPayment };
}

export function calculateFhaMipSchedule(input: FhaMipInput) {
  return buildFhaSchedule(input);
}

export function calculateFhaFirstYearMonthlyMip(input: FhaMipInput): number {
  return buildFhaSchedule(input, 1).years[0]?.monthlyMip ?? 0;
}
