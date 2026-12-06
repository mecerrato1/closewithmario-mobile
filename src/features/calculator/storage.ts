// Reads what was last typed, including what the previous calculator saved.
import { CREDIT_BANDS, DEFAULT_FORM, LOAN_TYPES, clampDown, programsForCounty, type CalculatorForm } from './model';
import { isStateCode } from './places';

export const FORM_KEY = '@mortgage_calculator_form_v2';
export const LEGACY_KEY = '@mortgage_calculator_inputs';

const num = (value: unknown, fallback: number) => {
  const parsed = typeof value === 'number' ? value : parseFloat(String(value ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};
const oneOf = <T,>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

/** A saved form, or the defaults for anything missing or unreadable. */
export function readForm(saved: string | null, legacy: string | null): CalculatorForm {
  let data: Record<string, unknown> = {};
  const isLegacy = !saved && Boolean(legacy);
  try {
    const parsed = JSON.parse(saved ?? legacy ?? '{}');
    if (parsed && typeof parsed === 'object') data = parsed;
  } catch {
    return DEFAULT_FORM;
  }
  const d = DEFAULT_FORM;
  const tax = num(data.annualTax, -1);
  // The old calculator saved its $6,000 default whether or not anyone typed it.
  const typedTax = tax >= 0 && !(isLegacy && tax === 6000);
  // Forms saved before other states were offered are Florida's.
  const state = isStateCode(data.state) ? data.state : d.state;
  const county = typeof data.county === 'string' && (data.county || state !== 'FL') ? data.county : d.county;
  const offered = programsForCounty(county, state);
  // The old calculator's assistance entries do not map onto website programs, so they are dropped.
  const assistance = !isLegacy && Array.isArray(data.assistance)
    ? (data.assistance as CalculatorForm['assistance']).filter((item) => offered.includes(item?.program)).slice(0, 2)
    : [];

  return clampDown({
    price: num(data.price, d.price),
    loanType: oneOf(data.loanType, LOAN_TYPES, d.loanType),
    downMode: oneOf(data.downMode, ['percent', 'dollar'] as const, 'percent'),
    downValue: num(isLegacy ? data.downPct : data.downValue, d.downValue),
    termYears: num(data.termYears, d.termYears) || d.termYears,
    creditBand: oneOf(data.creditBand, CREDIT_BANDS, d.creditBand),
    state,
    county,
    township: typeof data.township === 'string' && data.township ? data.township : null,
    annualTax: typedTax ? tax : null,
    annualIns: num(data.annualIns, d.annualIns),
    monthlyHoa: num(data.monthlyHOA ?? data.monthlyHoa, 0),
    customRate: num(data.customRate, 0) || null,
    vaUsage: oneOf(isLegacy ? data.vaLoanUsage : data.vaUsage, ['firstUse', 'subsequentUse', 'exempt'] as const, d.vaUsage),
    usdaFeeCash: data.usdaFeeCash === true,
    sellerCreditType: oneOf(data.sellerCreditType, ['percentage', 'dollar'] as const, d.sellerCreditType),
    sellerCredit: num(data.sellerCredit, 0),
    discountPoints: num(data.discountPoints, 0),
    buyerPaysSellerTransfer: data.buyerPaysSellerTransfer === true,
    assistance,
  });
}
