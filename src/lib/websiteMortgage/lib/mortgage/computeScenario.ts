import { calculateTemporaryBuydown, getBuydownAprAdjustment, type TemporaryBuydown, type TemporaryBuydownOptions } from './temporaryBuydown';
import { roundMortgageAmount, mortgageRoundingCash } from '../../utils/mortgageRounding';
// src/lib/mortgage/computeScenario.ts
//
// Pure, React-free compute pipeline for a single payment-calculator scenario.
// This mirrors the useMemo chain that lives inside PaymentCalculatorModal +
// CashToCloseSection, so any scenario (loaded or not) can be fully recomputed
// from its persisted inputs.

import { calculateMI, LoanType } from '../../utils/calculateMI';
import {
  calculateClosingCosts,
  calculateDpaAdjustment,
  calculateDpaMonthlyPayment,
  getDefaultClosingCostFees,
  getDpaSecondLienTerms,
  getLoanAmountExcludingFinancedFee,
  getStrictestDpaAdjustmentProgram,
  resolveDpaAssistanceAmount,
  type ClosingCostFees,
  type ClosingCostResult,
  type DpaProgram,
  type ExternalStateClosingCosts,
} from './closingCostCalculator';
import { calculateAPR } from './aprCalculator';
import {
  calculateUsdaAnnualFeeSchedule,
  calculateUsdaLoanAmounts,
  getUsdaValidationMessages,
  normalizeUsdaOptions,
  USDA_ANNUAL_FEE_RATE_PCT,
  USDA_TECHNOLOGY_FEE,
  type UsdaScenarioOptions,
} from '../../utils/usda';
import { getUsdaIncomeEligibility } from '../../utils/usdaQualification';

export type VaLoanUsage = 'firstUse' | 'subsequentUse' | 'exempt';

function hasMortgageInsurance(monthlyMI: number, miRatePct: number) {
  return monthlyMI > 0.005 || miRatePct > 0.0001;
}

export type ScenarioCalculatorState = TemporaryBuydownOptions & {
  /** Saved LodeStar quote; the calculator ignores it unless it still fits the scenario. */
  externalStateCosts?: ExternalStateClosingCosts | null;
  fhaFinanceUfmip?: boolean;
  selectedBrowardCity?: string;
  selectedSecondBrowardCity?: string;
  usda?: UsdaScenarioOptions;
  useDpa?: boolean;
  dpaProgram?: DpaProgram | null;
  dpaAmount?: number;
  customMinContributionPct?: number;
  customDpaMonthlyPayment?: number;
  secondCustomDpaMonthlyPayment?: number;
  useSecondDpa?: boolean;
  secondDpaProgram?: DpaProgram | null;
  secondDpaAmount?: number;
  sellerCredit?: string | number;
  sellerCreditType?: 'percentage' | 'dollar';
  earnestMoneyDeposit?: string | number;
  grant?: string | number;
  discountPoints?: number;
  miBuyoutEnabled?: boolean;
  miBuyoutCostType?: 'points' | 'dollars';
  miBuyoutCost?: number;
  buyerPaysSellerTransfer?: boolean;
  customFees?: ClosingCostFees | null;
  vaLoanUsage?: VaLoanUsage;
  // New-construction prepaids: when isNewConstruction is true, prepaid tax
  // months are computed from the property tax due date relative to the first
  // payment date (same approach as refinance). Defaults to Nov 1 of the
  // current/next year when a tax due date is not provided.
  isNewConstruction?: boolean;
  taxDueMonth?: number;
  taxDueYear?: number;
  firstPaymentMonth?: number;
  firstPaymentYear?: number;
  prepaidTaxMonthsOverride?: number | null;
  floridaTaxMonthsOverride?: number | null;
  sellerTaxProrationCredit?: number;
  prepaidInsuranceMonthsOverride?: number | null;
  /**
   * Interest-only payment toggle. When true and loanType supports it
   * (Conventional, Jumbo, or DSCR/Non-QM), the monthly P&I line is computed
   * as interest-only (loan * rate / 12) instead of fully amortized.
   */
  interestOnly?: boolean;
  /** When true, monthly/payment escrowed taxes and insurance are excluded. */
  waiveEscrows?: boolean;
  /** MLO-style override that allows escrow waiver even when MI/MIP is present. */
  allowWaiveEscrowsWithMi?: boolean;
  /** Non-QM prepayment penalty selection, e.g. "3 Year". */
  prepaymentPenaltyType?: '' | '1 Year' | '2 Year' | '3 Year' | '4 Year' | '5 Year';
};

export type ComputeScenarioInputs = {
  usda?: UsdaScenarioOptions;
  loanType: LoanType;
  salesPrice: number;
  downPaymentPct: number;
  /** Note rate as a percent, e.g. 6.5 */
  noteRatePct: number;
  /** Term in years (e.g. 30) */
  termYears: number;
  /** Only used for VA funding-fee calc */
  vaLoanUsage?: VaLoanUsage;
  creditScore: number;
  annualTax: number;
  annualIns: number;
  annualFloodIns?: number;
  monthlyHoa: number;
  county: string;
  /** Property state used for state-specific title and transfer-tax estimates. */
  state?: string;
  calculatorState: ScenarioCalculatorState | null | undefined;
  /**
   * MI factor override in percent (e.g. 0.35 for 0.35%). If null/undefined, the
   * auto-calculated MI factor is used. Only honored for Conventional.
   */
  customMiFactorPct?: number | null;
};

export type ComputeScenarioResult = {
  buydown?: TemporaryBuydown;
  // Loan structure
  downPaymentAmount: number;
  baseLoanBeforeFee: number;
  financedFee: number;
  financedFeeRate: number;
  baseLoan: number;
  effectiveLoan: number;
  // DPA
  dpaAmountPrimary: number;
  dpaAmountSecondary: number;
  dpaTotalAmount: number;
  dpaMonthlyPayment: number;
  /** 2nd-lien interest rate for the active DPA program, when amortizing.
   *  Null when the DPA is non-amortizing (deferred / forgivable). */
  dpaSecondLienRatePct: number | null;
  /** 2nd-lien amortization term in years, when amortizing. */
  dpaSecondLienTermYears: number | null;
  // LTV
  ltv: number;
  effectiveLtv: number;
  cltv: number;
  // MI
  autoMiRatePct: number;
  miRatePct: number;
  customMiOverrideActive: boolean;
  monthlyMI: number;
  // Payment components
  monthlyPI: number;
  monthlyTax: number;
  monthlyIns: number;
  monthlyFloodIns: number;
  monthlyHoa: number;
  totalPayment: number;
  // Rate / APR
  noteRate: number;
  aprRate: number;
  // Costs
  closingCosts: ClosingCostResult & {
    usdaUpfrontFee?: number;
    usdaCashGuaranteeFee?: number;
    usdaTechnologyFee?: number;
    usdaFinancedClosingCosts?: number;
  };
  sellerCreditAmount: number;
  usdaUpfrontFee?: number;
  usdaCashGuaranteeFee?: number;
  usdaTechnologyFee?: number;
  usdaReviewMessages?: string[];
  usdaErrors?: string[];
};

function computeFinancedFee(
  loanType: LoanType,
  baseLoanBeforeFee: number,
  downPct: number,
  vaLoanUsage: VaLoanUsage | undefined
): { fee: number; rate: number } {
  if (loanType === 'VA') {
    let rate = 0;
    if (vaLoanUsage === 'exempt') {
      rate = 0;
    } else if (vaLoanUsage === 'firstUse' || vaLoanUsage === undefined) {
      if (downPct < 5) rate = 2.15 / 100;
      else if (downPct < 10) rate = 1.5 / 100;
      else rate = 1.25 / 100;
    } else {
      // subsequentUse
      if (downPct < 5) rate = 3.3 / 100;
      else rate = 1.5 / 100;
    }
    return { fee: baseLoanBeforeFee * rate, rate };
  }
  if (loanType === 'FHA') {
    const rate = 0.0175;
    return { fee: baseLoanBeforeFee * rate, rate };
  }
  return { fee: 0, rate: 0 };
}

function computeSellerCreditAmount(
  rawValue: string | number | undefined,
  type: 'percentage' | 'dollar' | undefined,
  salesPrice: number
): number {
  const value =
    typeof rawValue === 'number' ? rawValue : Number(rawValue ?? '0') || 0;
  if (type === 'dollar') return value;
  // default to percentage
  return salesPrice * (value / 100);
}

function computeDollarAmount(rawValue: string | number | undefined): number {
  const value =
    typeof rawValue === 'number'
      ? rawValue
      : Number(String(rawValue ?? '0').replace(/[^0-9.]/g, '')) || 0;
  return Math.max(0, value);
}

function amortize(loanAmount: number, ratePct: number, termMonths: number): number {
  if (!loanAmount || !ratePct || !termMonths) return 0;
  const monthlyRate = ratePct / 100 / 12;
  if (monthlyRate <= 0) return loanAmount / termMonths;
  return (
    (loanAmount * (monthlyRate * Math.pow(1 + monthlyRate, termMonths))) /
    (Math.pow(1 + monthlyRate, termMonths) - 1)
  );
}

export function computeScenario(inputs: ComputeScenarioInputs): ComputeScenarioResult {
  if (inputs.loanType === 'USDA') return computeUsdaPurchaseScenario(inputs);
  const {
    loanType,
    salesPrice,
    downPaymentPct,
    noteRatePct,
    termYears,
    vaLoanUsage,
    creditScore,
    annualTax,
    annualIns,
    annualFloodIns = 0,
    monthlyHoa,
    county,
    state,
    calculatorState,
    customMiFactorPct,
  } = inputs;

  const safePrice = Math.max(0, salesPrice || 0);
  const downPct = Math.max(0, Math.min(100, downPaymentPct || 0));
  const downPaymentAmount = safePrice * (downPct / 100);
  const baseLoanBeforeFee = Math.max(0, safePrice - downPaymentAmount);

  // Per-scenario VA usage overrides the top-level input if present
  const effectiveVaLoanUsage: VaLoanUsage | undefined =
    (calculatorState?.vaLoanUsage as VaLoanUsage | undefined) ?? vaLoanUsage;

  // Financed upfront fee (UFMIP / VA funding)
  const { fee: initialFinancedFee, rate: financedFeeRate } = loanType === 'FHA' && calculatorState?.fhaFinanceUfmip === false
    ? { fee: 0, rate: 0 }
    : computeFinancedFee(
        loanType,
        baseLoanBeforeFee,
        downPct,
        effectiveVaLoanUsage
      );
  const unroundedBaseLoan = baseLoanBeforeFee + initialFinancedFee;
  const baseLoan = roundMortgageAmount(unroundedBaseLoan, loanType);

  // Calculator state with defaults
  const cs = calculatorState ?? {};
  const effectiveInterestOnly = cs.interestOnly === true &&
    (loanType === 'Conventional' || loanType === 'Jumbo' || loanType === 'DSCR');
  const useDpa = !!cs.useDpa;
  const dpaProgram = (cs.dpaProgram ?? '') as DpaProgram;
  const dpaAmountPrimary = useDpa
    ? resolveDpaAssistanceAmount(dpaProgram, cs.dpaAmount ?? 0, safePrice, baseLoan)
    : 0;
  const customMinContributionPct = Math.max(
    0,
    Math.min(100, cs.customMinContributionPct ?? 0)
  );
  const useSecondDpa = !!cs.useSecondDpa;
  const secondDpaProgram = (cs.secondDpaProgram ?? '') as DpaProgram;
  const dpaAmountSecondary =
    useDpa && useSecondDpa
      ? resolveDpaAssistanceAmount(secondDpaProgram, cs.secondDpaAmount ?? 0, safePrice, baseLoan)
      : 0;
  const dpaTotalAmount = dpaAmountPrimary + dpaAmountSecondary;
  const discountPoints =
    typeof cs.discountPoints === 'number' && Number.isFinite(cs.discountPoints)
      ? cs.discountPoints
      : 0;
  const buyerPaysSellerTransfer = !!cs.buyerPaysSellerTransfer;
  const customFees: ClosingCostFees = cs.customFees ?? getDefaultClosingCostFees(inputs.state, 'purchase');
  const escrowWaiverRequested = cs.waiveEscrows === true;
  const allowWaiveEscrowsWithMi =
    cs.allowWaiveEscrowsWithMi === true || (cs as { allowWaiveWithMI?: boolean }).allowWaiveWithMI === true;
  const parsedCustomMiPct =
    typeof customMiFactorPct === 'number' ? customMiFactorPct : NaN;
  const customMiOverrideActive =
    loanType === 'Conventional' &&
    Number.isFinite(parsedCustomMiPct) &&
    parsedCustomMiPct >= 0;
  const getMiForLoan = (loanAmount: number, ltvPercent: number, fhaBaseLoanAmount: number) => {
    const autoMi = calculateMI(loanType, loanAmount, ltvPercent, {
      creditScore,
      termYears,
      noteRatePct,
      fhaFinanceUfmip: cs.fhaFinanceUfmip,
      fhaBaseLoanAmount,
    });
    const miRatePct = customMiOverrideActive ? parsedCustomMiPct : autoMi.annualRatePct;
    const monthlyMI = customMiOverrideActive
      ? (loanAmount * (parsedCustomMiPct / 100)) / 12
      : autoMi.monthlyMI;
    return { monthlyMI, miRatePct, autoMiRatePct: autoMi.annualRatePct };
  };
  const baseMi = getMiForLoan(baseLoan, safePrice > 0 ? (baseLoanBeforeFee / safePrice) * 100 : 0, baseLoanBeforeFee);
  const initialWaiveEscrows =
    escrowWaiverRequested &&
    (!hasMortgageInsurance(baseMi.monthlyMI, baseMi.miRatePct) || allowWaiveEscrowsWithMi);
  const isNewConstruction = !!cs.isNewConstruction;
  const taxDueMonth =
    typeof cs.taxDueMonth === 'number' && Number.isFinite(cs.taxDueMonth)
      ? cs.taxDueMonth
      : undefined;
  const taxDueYear =
    typeof cs.taxDueYear === 'number' && Number.isFinite(cs.taxDueYear)
      ? cs.taxDueYear
      : undefined;
  const firstPaymentMonth =
    typeof cs.firstPaymentMonth === 'number' && Number.isFinite(cs.firstPaymentMonth)
      ? cs.firstPaymentMonth
      : undefined;
  const firstPaymentYear =
    typeof cs.firstPaymentYear === 'number' && Number.isFinite(cs.firstPaymentYear)
      ? cs.firstPaymentYear
      : undefined;

  // Seller credit
  const sellerCreditAmount = computeSellerCreditAmount(
    cs.sellerCredit,
    cs.sellerCreditType,
    safePrice
  );
  const earnestMoneyDepositAmount = computeDollarAmount(cs.earnestMoneyDeposit);
  const grantAmount = computeDollarAmount(cs.grant);
  const initialDownPaymentAmountExcludingFee = Math.max(0, safePrice - baseLoanBeforeFee);
  const dpaClosingCostInput: Parameters<typeof calculateClosingCosts>[0] | null =
    useDpa && dpaTotalAmount > 0
      ? {
          loanAmount: baseLoan,
          fhaFinanceUfmip: cs.fhaFinanceUfmip,
          downPaymentAmount: initialDownPaymentAmountExcludingFee,
          discountPointsBaseAmount: baseLoanBeforeFee,
          salesPrice: safePrice,
          county,
          state,
          transactionType: 'purchase',
          externalStateCosts: cs.externalStateCosts,
          loanType,
          noteRate: noteRatePct,
          termYears,
          annualTax,
          annualIns,
          annualFloodIns,
          buydownPlan: cs.buydownPlan,
          interestOnly: effectiveInterestOnly,
          waiveEscrows: initialWaiveEscrows,
          discountPointsPct: discountPoints,
          miBuyoutEnabled: cs.miBuyoutEnabled,
          miBuyoutCostType: cs.miBuyoutCostType,
          miBuyoutCost: cs.miBuyoutCost,
          buyerPaysSellerTransfer,
          fees: customFees,
          useDpa,
          dpaProgram,
          dpaAmount: dpaTotalAmount,
          sellerCreditAmount,
          earnestMoneyDepositAmount,
          grantAmount,
          isNewConstruction,
          taxDueMonth,
          taxDueYear,
          firstPaymentMonth,
          firstPaymentYear,
          prepaidTaxMonthsOverride: cs.prepaidTaxMonthsOverride ?? cs.floridaTaxMonthsOverride,
          prepaidInsuranceMonthsOverride: cs.prepaidInsuranceMonthsOverride,
          sellerTaxProrationCreditAmount: cs.sellerTaxProrationCredit,
        }
      : null;
  const dpaCostEstimate = dpaClosingCostInput ? calculateClosingCosts(dpaClosingCostInput) : null;

  const effectiveDpaProgram = getStrictestDpaAdjustmentProgram(
    dpaProgram,
    useSecondDpa ? secondDpaProgram : ''
  );

  const dpaAdjustment =
    useDpa && dpaTotalAmount > 0
      ? calculateDpaAdjustment({
          grantAmount,
          closingCostInput: dpaClosingCostInput ? (loan) => {
            const principal = getLoanAmountExcludingFinancedFee(loan, financedFeeRate);
            const mi = getMiForLoan(roundMortgageAmount(loan, loanType), safePrice > 0 ? principal / safePrice * 100 : 0, principal);
            return {
              ...dpaClosingCostInput,
              waiveEscrows: escrowWaiverRequested &&
                (!hasMortgageInsurance(mi.monthlyMI, mi.miRatePct) || allowWaiveEscrowsWithMi),
            };
          } : undefined,
          dpaSelection: cs,
          salesPrice: safePrice,
          baseLoanAmount: unroundedBaseLoan,
          financedFeeRate,
          dpaAmount: dpaTotalAmount,
          dpaProgram: effectiveDpaProgram,
          sellerCreditAmount,
          customMinContributionPct,
          estimatedClosingCosts:
            (dpaCostEstimate?.closingCostsTotal ?? 0) +
            (dpaCostEstimate?.discountPointsAmount ?? 0) +
            (dpaCostEstimate?.miBuyoutAmount ?? 0),
          estimatedPrepaids: (dpaCostEstimate?.prepaidsTotal ?? 0),
        })
      : null;

  const unroundedEffectiveLoan = dpaAdjustment?.adjustedLoanAmount ?? unroundedBaseLoan;
  const effectiveLoan = roundMortgageAmount(unroundedEffectiveLoan, loanType);
  const effectiveLoanExcludingFinancedFee = getLoanAmountExcludingFinancedFee(
    unroundedEffectiveLoan,
    financedFeeRate
  );
  const financedFee = loanType === 'FHA'
    ? effectiveLoanExcludingFinancedFee * financedFeeRate
    : initialFinancedFee;

  // LTVs
  const ltv = safePrice > 0 ? (baseLoanBeforeFee / safePrice) * 100 : 0;
  const effectiveLtv =
    safePrice > 0 ? (effectiveLoanExcludingFinancedFee / safePrice) * 100 : 0;
  const cltv =
    safePrice > 0
      ? ((effectiveLoanExcludingFinancedFee + dpaTotalAmount) / safePrice) * 100
      : 0;

  // MI
  const finalMi = getMiForLoan(effectiveLoan, effectiveLtv, effectiveLoanExcludingFinancedFee);
  const autoMiRatePct = finalMi.autoMiRatePct;
  const miRatePct = finalMi.miRatePct;
  const monthlyMI = finalMi.monthlyMI;
  const waiveEscrows =
    escrowWaiverRequested &&
    (!hasMortgageInsurance(monthlyMI, miRatePct) || allowWaiveEscrowsWithMi);

  // Closing costs
  const creditToUse =
    useDpa && dpaTotalAmount > 0 && dpaAdjustment
      ? dpaAdjustment.appliedSellerCredit
      : sellerCreditAmount;

  const closingCosts = calculateClosingCosts({
    loanAmount: effectiveLoan,
    fhaFinanceUfmip: cs.fhaFinanceUfmip,
    mortgageRoundingCash: mortgageRoundingCash(unroundedEffectiveLoan, loanType),
    downPaymentAmount:
      useDpa && dpaTotalAmount > 0
        ? Math.max(0, safePrice - effectiveLoanExcludingFinancedFee)
        : downPaymentAmount,
    discountPointsBaseAmount: effectiveLoanExcludingFinancedFee,
    salesPrice: safePrice,
    county,
    state,
    transactionType: 'purchase',
    externalStateCosts: cs.externalStateCosts,
    loanType,
    noteRate: noteRatePct,
    termYears,
    annualTax,
    annualIns,
    annualFloodIns,
    buydownPlan: cs.buydownPlan,
    interestOnly: effectiveInterestOnly,
    waiveEscrows,
    discountPointsPct: discountPoints,
    miBuyoutEnabled: cs.miBuyoutEnabled,
    miBuyoutCostType: cs.miBuyoutCostType,
    miBuyoutCost: cs.miBuyoutCost,
    buyerPaysSellerTransfer,
    fees: customFees,
    useDpa,
    dpaProgram,
    dpaAmount: dpaTotalAmount,
    sellerCreditAmount: creditToUse,
    earnestMoneyDepositAmount,
    grantAmount,
    isNewConstruction,
    taxDueMonth,
    taxDueYear,
    firstPaymentMonth,
    firstPaymentYear,
    prepaidTaxMonthsOverride: cs.prepaidTaxMonthsOverride ?? cs.floridaTaxMonthsOverride,
    prepaidInsuranceMonthsOverride: cs.prepaidInsuranceMonthsOverride,
    sellerTaxProrationCreditAmount: cs.sellerTaxProrationCredit,
  });

  // DPA monthly payment + 2nd-lien rate / term (for amortizing programs)
  let dpaMonthlyPayment = 0;
  let dpaSecondLienRatePct: number | null = null;
  let dpaSecondLienTermYears: number | null = null;
  if (useDpa && dpaAmountPrimary > 0) {
    dpaMonthlyPayment += calculateDpaMonthlyPayment(dpaProgram, dpaAmountPrimary, noteRatePct, cs.customDpaMonthlyPayment);
    const primaryTerms = getDpaSecondLienTerms(dpaProgram, dpaAmountPrimary, noteRatePct);
    dpaSecondLienRatePct = primaryTerms.ratePct;
    dpaSecondLienTermYears = primaryTerms.termYears;
  }
  if (useDpa && useSecondDpa && dpaAmountSecondary > 0) {
    dpaMonthlyPayment += calculateDpaMonthlyPayment(secondDpaProgram, dpaAmountSecondary, noteRatePct, cs.secondCustomDpaMonthlyPayment);
    const secondaryTerms = getDpaSecondLienTerms(secondDpaProgram, dpaAmountSecondary, noteRatePct);
    if (dpaSecondLienRatePct == null && secondaryTerms.ratePct != null) {
      dpaSecondLienRatePct = secondaryTerms.ratePct;
      dpaSecondLienTermYears = secondaryTerms.termYears;
    }
  }

  // Payment
  const termMonths = termYears * 12;
  const interestOnlyActive =
    cs.interestOnly === true &&
    (loanType === 'Conventional' || loanType === 'Jumbo' || loanType === 'DSCR');
  const monthlyPI = interestOnlyActive
    ? effectiveLoan * Math.max(0, noteRatePct) / 100 / 12
    : amortize(effectiveLoan, noteRatePct, termMonths);
  const monthlyTax = waiveEscrows ? 0 : annualTax / 12;
  const monthlyIns = waiveEscrows ? 0 : annualIns / 12;
  const monthlyFloodIns = waiveEscrows ? 0 : Math.max(0, annualFloodIns) / 12;
  const totalPayment =
    monthlyPI + monthlyMI + monthlyTax + monthlyIns + monthlyFloodIns + (monthlyHoa || 0) + dpaMonthlyPayment;

  const buydown = calculateTemporaryBuydown({ ...cs, loanType, loanAmount: effectiveLoan,
    noteRatePct, termYears, interestOnly: interestOnlyActive });
  // APR — same fee bundle the modal uses
  const aprFees =
    (closingCosts.aprFees || 0) +
    (closingCosts.prepaidInterest || 0) +
    (financedFee || 0);
  const aprRate =
    effectiveLoan > 0 && noteRatePct > 0
      ? calculateAPR({
          loanAmount: effectiveLoan,
          noteRatePct,
          termMonths,
          annualMiRatePct: miRatePct,
          aprFees,
          loanType,
          fhaLtvPercent: effectiveLtv,
          fhaFinanceUfmip: cs.fhaFinanceUfmip,
          buydownAdjustment: getBuydownAprAdjustment(buydown, closingCosts.sellerCredit),
        })
      : noteRatePct;

  return {
    buydown,
    downPaymentAmount,
    baseLoanBeforeFee,
    financedFee,
    financedFeeRate,
    baseLoan,
    effectiveLoan,
    dpaAmountPrimary,
    dpaAmountSecondary,
    dpaTotalAmount,
    dpaMonthlyPayment,
    dpaSecondLienRatePct,
    dpaSecondLienTermYears,
    ltv,
    effectiveLtv,
    cltv,
    autoMiRatePct,
    miRatePct,
    customMiOverrideActive,
    monthlyMI,
    monthlyPI,
    monthlyTax,
    monthlyIns,
    monthlyFloodIns,
    monthlyHoa: monthlyHoa || 0,
    totalPayment,
    noteRate: noteRatePct,
    aprRate,
    closingCosts,
    sellerCreditAmount,
  };
}

function computeUsdaPurchaseScenario(inputs: ComputeScenarioInputs): ComputeScenarioResult {
  const cs = inputs.calculatorState ?? {};
  const settings = normalizeUsdaOptions(inputs.usda ?? cs.usda);
  const safeAmount = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;
  const salesPrice = safeAmount(inputs.salesPrice);
  const collateralValue = settings.appraisedValue && settings.appraisedValue > 0 ? settings.appraisedValue : salesPrice;
  const noteRatePct = safeAmount(inputs.noteRatePct);
  const annualTax = safeAmount(inputs.annualTax);
  const annualIns = safeAmount(inputs.annualIns);
  const annualFloodIns = safeAmount(inputs.annualFloodIns ?? 0);
  const downPaymentAmount = salesPrice * Math.max(0, Math.min(100, inputs.downPaymentPct || 0)) / 100;
  const financedClosingCosts = settings.financedClosingCosts ?? 0;
  const originalBase = Math.max(0, salesPrice - downPaymentAmount + financedClosingCosts);
  const originalLoan = calculateUsdaLoanAmounts({ baseLoanAmount: originalBase, settings });
  const technologyFee = settings.chargeTechnologyFee ? USDA_TECHNOLOGY_FEE : 0;
  const dpaProgram = (cs.dpaProgram ?? '') as DpaProgram;
  const secondDpaProgram = (cs.secondDpaProgram ?? '') as DpaProgram;
  const dpaAmountPrimary = cs.useDpa ? resolveDpaAssistanceAmount(dpaProgram, cs.dpaAmount ?? 0, salesPrice, originalLoan.totalLoanAmount) : 0;
  const dpaAmountSecondary = cs.useDpa && cs.useSecondDpa
    ? resolveDpaAssistanceAmount(secondDpaProgram, cs.secondDpaAmount ?? 0, salesPrice, originalLoan.totalLoanAmount) : 0;
  const dpaTotalAmount = dpaAmountPrimary + dpaAmountSecondary;
  const enteredSellerCreditAmount = computeSellerCreditAmount(cs.sellerCredit, cs.sellerCreditType, salesPrice);
  const sellerCreditAmount = Math.max(0, Math.min(enteredSellerCreditAmount, salesPrice * 0.06));
  const earnestMoneyDepositAmount = computeDollarAmount(cs.earnestMoneyDeposit);
  const grantAmount = computeDollarAmount(cs.grant);
  const closingCostsFor = (loan: ReturnType<typeof calculateUsdaLoanAmounts>): ComputeScenarioResult['closingCosts'] => {
    const result = calculateClosingCosts({
      loanAmount: loan.totalLoanAmount,
      downPaymentAmount: Math.max(0, salesPrice - loan.baseLoanAmount + financedClosingCosts),
      discountPointsBaseAmount: loan.totalLoanAmount,
      salesPrice, county: inputs.county, state: inputs.state, transactionType: 'purchase', loanType: 'USDA',
      externalStateCosts: cs.externalStateCosts,
      noteRate: noteRatePct, termYears: 30, annualTax, annualIns, annualFloodIns,
      waiveEscrows: false, discountPointsPct: cs.discountPoints ?? 0,
      buyerPaysSellerTransfer: !!cs.buyerPaysSellerTransfer, fees: cs.customFees ?? getDefaultClosingCostFees(inputs.state, 'purchase'),
      useDpa: !!cs.useDpa, dpaProgram, dpaAmount: dpaTotalAmount,
      sellerCreditAmount, earnestMoneyDepositAmount, grantAmount,
      isNewConstruction: cs.isNewConstruction, taxDueMonth: cs.taxDueMonth, taxDueYear: cs.taxDueYear,
      firstPaymentMonth: cs.firstPaymentMonth, firstPaymentYear: cs.firstPaymentYear,
      prepaidTaxMonthsOverride: cs.prepaidTaxMonthsOverride ?? cs.floridaTaxMonthsOverride,
      prepaidInsuranceMonthsOverride: cs.prepaidInsuranceMonthsOverride,
      sellerTaxProrationCreditAmount: cs.sellerTaxProrationCredit,
    });
    const eligibleCreditCosts = Math.max(0, result.closingCostsTotal + technologyFee + loan.cashFee
      + result.discountPointsAmount + result.prepaidsTotal);
    const appliedSellerCredit = Math.min(sellerCreditAmount, eligibleCreditCosts);
    const unusedSellerCredit = sellerCreditAmount - appliedSellerCredit;
    return {
      ...result,
      lenderFees: result.lenderFees + technologyFee,
      closingCostsTotal: result.closingCostsTotal + technologyFee + loan.cashFee,
      aprFees: result.aprFees + technologyFee,
      sellerCredit: appliedSellerCredit,
      totalCredits: result.totalCredits - unusedSellerCredit,
      cashToClose: result.cashToClose + technologyFee + loan.cashFee - financedClosingCosts + unusedSellerCredit,
      usdaUpfrontFee: loan.upfrontFee,
      usdaCashGuaranteeFee: loan.cashFee,
      usdaTechnologyFee: technologyFee,
      usdaFinancedClosingCosts: financedClosingCosts,
    };
  };
  let loan = originalLoan;
  let closingCosts = closingCostsFor(loan);
  if (dpaTotalAmount > 0) {
    let minimumCashToClose = 0;
    // DPA acts on principal before the guarantee fee. Recompute the fee after each
    // reduction so partial cash payment never becomes a proportional fee assumption.
    for (let iteration = 0; iteration < 12; iteration += 1) {
      const adjustment = calculateDpaAdjustment({
        grantAmount,
        dpaSelection: cs,
        salesPrice, baseLoanAmount: originalBase, financedFeeRate: 0,
        dpaAmount: dpaTotalAmount,
        dpaProgram: getStrictestDpaAdjustmentProgram(dpaProgram, cs.useSecondDpa ? secondDpaProgram : ''),
        sellerCreditAmount: closingCosts.sellerCredit,
        estimatedClosingCosts: closingCosts.closingCostsTotal + closingCosts.discountPointsAmount,
        estimatedPrepaids: closingCosts.prepaidsTotal,
        customMinContributionPct: cs.customMinContributionPct,
      });
      minimumCashToClose = adjustment.minBuyerContribution;
      const nextLoan = calculateUsdaLoanAmounts({ baseLoanAmount: adjustment.adjustedLoanAmount, settings });
      if (Math.abs(nextLoan.totalLoanAmount - loan.totalLoanAmount) < 0.005) break;
      loan = nextLoan;
      closingCosts = closingCostsFor(loan);
    }
    // Use the final USDA costs, including its guarantee fee and financed costs,
    // to enforce the contribution remaining after grants and earnest money.
    const remainingContribution = Math.max(0, minimumCashToClose - closingCosts.earnestMoneyDeposit);
    if ((minimumCashToClose > 0 || grantAmount > 0) && closingCosts.cashToClose < remainingContribution) {
      let low = 0;
      let high = loan.baseLoanAmount;
      for (let iteration = 0; iteration < 48; iteration += 1) {
        const middle = (low + high) / 2;
        const candidate = calculateUsdaLoanAmounts({ baseLoanAmount: middle, settings });
        if (closingCostsFor(candidate).cashToClose >= remainingContribution) low = middle;
        else high = middle;
      }
      loan = calculateUsdaLoanAmounts({ baseLoanAmount: Math.floor(low * 100) / 100, settings });
      closingCosts = closingCostsFor(loan);
    }
  }
  const feeSchedule = calculateUsdaAnnualFeeSchedule({ loanAmount: loan.totalLoanAmount, noteRatePct });
  const monthlyMI = feeSchedule[0]?.monthlyFee ?? 0;
  const monthlyPI = noteRatePct === 0 ? loan.totalLoanAmount / 360 : amortize(loan.totalLoanAmount, noteRatePct, 360);
  const monthlyTax = annualTax / 12;
  const monthlyIns = annualIns / 12;
  const monthlyFloodIns = annualFloodIns / 12;
  const monthlyHoa = safeAmount(inputs.monthlyHoa);
  const primaryTerms = getDpaSecondLienTerms(dpaProgram, dpaAmountPrimary, noteRatePct);
  const secondaryTerms = getDpaSecondLienTerms(secondDpaProgram, dpaAmountSecondary, noteRatePct);
  const dpaMonthlyPayment = calculateDpaMonthlyPayment(dpaProgram, dpaAmountPrimary, noteRatePct, cs.customDpaMonthlyPayment)
    + calculateDpaMonthlyPayment(secondDpaProgram, dpaAmountSecondary, noteRatePct, cs.secondCustomDpaMonthlyPayment);
  const validation = getUsdaValidationMessages({
    settings: inputs.usda ?? cs.usda, transactionType: 'purchase', termYears: inputs.termYears,
    interestOnly: cs.interestOnly, waiveEscrows: cs.waiveEscrows,
    salesPrice, baseLoanAmount: loan.baseLoanAmount, sellerCreditAmount: enteredSellerCreditAmount, proposedNoteRatePct: inputs.noteRatePct,
  });
  const eligibleCashCosts = closingCosts.closingCostsTotal + closingCosts.discountPointsAmount + closingCosts.prepaidsTotal;
  if (getUsdaIncomeEligibility(settings).status === 'overLimit') {
    validation.errors.push('Adjusted annual household income exceeds the confirmed USDA income limit.');
  }
  if (financedClosingCosts > 0 && financedClosingCosts > eligibleCashCosts - closingCosts.sellerCredit + 0.01) {
    validation.errors.push('Financed USDA closing costs exceed costs remaining after seller credits.');
  }
  if (closingCosts.cashToClose < -0.01) {
    validation.warnings.push('Excess funds require documented reimbursement of eligible paid costs or a principal reduction; this is not cash-out.');
  }
  if (dpaTotalAmount > 0) validation.warnings.push('Confirm the assistance program permits USDA and meets USDA subordinate-financing requirements.');
  return {
    downPaymentAmount,
    baseLoanBeforeFee: originalBase,
    financedFee: loan.financedFee,
    financedFeeRate: loan.financedFeeRate,
    baseLoan: originalLoan.totalLoanAmount,
    effectiveLoan: loan.totalLoanAmount,
    dpaAmountPrimary, dpaAmountSecondary, dpaTotalAmount, dpaMonthlyPayment,
    dpaSecondLienRatePct: primaryTerms.ratePct ?? secondaryTerms.ratePct,
    dpaSecondLienTermYears: primaryTerms.termYears ?? secondaryTerms.termYears,
    ltv: collateralValue > 0 ? originalBase / collateralValue * 100 : 0,
    effectiveLtv: collateralValue > 0 ? loan.baseLoanAmount / collateralValue * 100 : 0,
    cltv: collateralValue > 0 ? (loan.baseLoanAmount + dpaTotalAmount) / collateralValue * 100 : 0,
    autoMiRatePct: USDA_ANNUAL_FEE_RATE_PCT, miRatePct: USDA_ANNUAL_FEE_RATE_PCT,
    customMiOverrideActive: false, monthlyMI, monthlyPI, monthlyTax, monthlyIns, monthlyFloodIns, monthlyHoa,
    totalPayment: monthlyPI + monthlyMI + monthlyTax + monthlyIns + monthlyFloodIns + monthlyHoa + dpaMonthlyPayment,
    noteRate: noteRatePct,
    aprRate: calculateAPR({
      loanType: 'USDA', loanAmount: loan.totalLoanAmount, noteRatePct,
      termMonths: 360, annualMiRatePct: USDA_ANNUAL_FEE_RATE_PCT,
      aprFees: closingCosts.aprFees + closingCosts.prepaidInterest + loan.upfrontFee,
    }),
    closingCosts, sellerCreditAmount: closingCosts.sellerCredit,
    usdaUpfrontFee: loan.upfrontFee, usdaCashGuaranteeFee: loan.cashFee, usdaTechnologyFee: technologyFee,
    usdaReviewMessages: validation.warnings, usdaErrors: validation.errors,
  };
}
