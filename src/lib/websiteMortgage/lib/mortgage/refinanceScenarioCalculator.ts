import { roundMortgageAmount, mortgageRoundingCash } from '../../utils/mortgageRounding';
import { calculateMI, type LoanType } from '../../utils/calculateMI';
import { calculateAPR } from './aprCalculator';
import {
  calculateClosingCosts,
  getDefaultClosingCostFees,
  type ClosingCostFees,
  type ExternalStateClosingCosts,
} from './closingCostCalculator';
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

export type RefinanceType = 'rateAndTerm' | 'cashout' | 'specificAmount' | 'customLoanAmount';
export type VaRefinanceUsage = 'firstUse' | 'subsequentUse' | 'exempt';

export type RefinanceScenarioInputs = {
  usda?: UsdaScenarioOptions;
  refinanceType: RefinanceType;
  loanType: LoanType;
  propertyValue: number;
  currentLoanBalance: number;
  currentMonthlyPayment: number;
  desiredCashout: number;
  customLoanAmount: number;
  noteRatePct: number;
  termYears: number;
  creditScore: number;
  annualTax: number;
  annualIns: number;
  annualFloodIns?: number;
  monthlyHoa: number;
  county: string;
  /** Property state used for state-specific title and mortgage-tax estimates. */
  state?: string;
  waiveEscrows: boolean;
  allowWaiveEscrowsWithMi?: boolean;
  discountPointsPct: number;
  interestOnly?: boolean;
  prepaidInterestDays?: number;
  taxDueMonth?: number;
  taxDueYear?: number;
  insuranceDueMonth?: number;
  insuranceDueYear?: number;
  floodInsuranceDueMonth?: number;
  floodInsuranceDueYear?: number;
  firstPaymentMonth?: number;
  firstPaymentYear?: number;
  prepaidTaxMonthsOverride?: number | null;
  prepaidInsuranceMonthsOverride?: number | null;
  prepaidFloodInsuranceMonthsOverride?: number | null;
  lendersTitleOverride?: number | null;
  intangibleTaxOverride?: number | null;
  deedTaxOverride?: number | null;
  vaLoanUsage?: VaRefinanceUsage;
  fees?: ClosingCostFees | null;
  /**
   * A live quote for title, recording and mortgage taxes. The loan is sized from
   * its own costs here, so the caller decides whether the quote's loan amount is
   * close enough; state, county and transaction type are still checked.
   */
  externalStateCosts?: ExternalStateClosingCosts | null;
};

export type RefinanceScenarioResult = {
  qualified: boolean;
  qualificationReason: string | null;
  maxLtv: number;
  maxCashoutAllowed: number;
  finalLoanAmount: number;
  actualLtv: number;
  ltvExceedsMax: boolean;
  monthlyPI: number;
  monthlyMI: number;
  monthlyTax: number;
  monthlyIns: number;
  monthlyFloodIns: number;
  monthlyHoa: number;
  totalMonthlyPayment: number;
  closingCostsTotal: number;
  discountPointsAmount: number;
  prepaidsTotal: number;
  prepaidInterest: number;
  prepaidTaxes: number;
  prepaidInsurance: number;
  prepaidFloodInsurance: number;
  taxEscrowMonths: number;
  insuranceEscrowMonths: number;
  floodInsuranceEscrowMonths: number;
  firstPaymentDate: string;
  cashOutAmount: number;
  cashToClose: number;
  monthlySavings: number;
  breakEvenMonths: number;
  aprRate: number;
  financedFee: number;
  financedFeeRate: number;
  interestOnly: boolean;
  waiveEscrows: boolean;
  paymentType: 'interest_only' | 'amortizing';
  closingCosts: ReturnType<typeof calculateClosingCosts> & {
    usdaUpfrontFee?: number;
    usdaCashGuaranteeFee?: number;
    usdaTechnologyFee?: number;
    usdaFinancedClosingCosts?: number;
    usdaCashSubsidyRecapture?: number;
    usdaFinancedSubsidyRecapture?: number;
  };
  usdaUpfrontFee?: number;
  usdaCashGuaranteeFee?: number;
  usdaTechnologyFee?: number;
  usdaCashSubsidyRecapture?: number;
  usdaFinancedSubsidyRecapture?: number;
  usdaReviewMessages?: string[];
  usdaErrors?: string[];
  usdaMaximumLtvApplies?: boolean;
};

const FHA_UFMIP_REFINANCE = 1.75;
const VA_FUNDING_FEE_REFINANCE: Record<VaRefinanceUsage, number> = {
  firstUse: 2.15,
  subsequentUse: 3.3,
  exempt: 0,
};

function amortize(loanAmount: number, ratePct: number, termMonths: number): number {
  if (!loanAmount || !termMonths) return 0;
  const monthlyRate = ratePct / 100 / 12;
  if (monthlyRate <= 0) return loanAmount / termMonths;
  return (
    loanAmount *
    (monthlyRate * Math.pow(1 + monthlyRate, termMonths)) /
    (Math.pow(1 + monthlyRate, termMonths) - 1)
  );
}

function getQualification(input: Pick<RefinanceScenarioInputs, 'loanType' | 'refinanceType' | 'creditScore'>) {
  const isRateAndTerm = input.refinanceType === 'rateAndTerm';
  const creditScore = input.creditScore || 740;

  if (input.loanType === 'Conventional') {
    if (creditScore < 620) return { qualified: false, reason: 'Credit score below 620', maxLtv: 0 };
    return { qualified: true, reason: null, maxLtv: isRateAndTerm ? 95 : 80 };
  }

  if (input.loanType === 'FHA') {
    if (isRateAndTerm && creditScore >= 580) return { qualified: true, reason: null, maxLtv: 97.75 };
    if (creditScore >= 520) return { qualified: true, reason: null, maxLtv: 80 };
    return { qualified: false, reason: 'Credit score too low for FHA', maxLtv: 0 };
  }

  if (input.loanType === 'VA') {
    if (isRateAndTerm && creditScore >= 580) return { qualified: true, reason: null, maxLtv: 100 };
    if (creditScore >= 520) return { qualified: true, reason: null, maxLtv: 90 };
    return { qualified: false, reason: 'Credit score too low for VA', maxLtv: 0 };
  }

  if (input.loanType === 'DSCR') {
    if (isRateAndTerm && creditScore >= 680) return { qualified: true, reason: null, maxLtv: 75 };
    if (!isRateAndTerm && creditScore >= 700) return { qualified: true, reason: null, maxLtv: 70 };
    return { qualified: false, reason: 'Credit score too low for Non-QM', maxLtv: 0 };
  }

  return { qualified: true, reason: null, maxLtv: isRateAndTerm ? 80 : 70 };
}

function getFinancedFeeRate(loanType: LoanType, vaLoanUsage: VaRefinanceUsage | undefined) {
  if (loanType === 'FHA') return FHA_UFMIP_REFINANCE / 100;
  if (loanType === 'VA') return VA_FUNDING_FEE_REFINANCE[vaLoanUsage ?? 'firstUse'] / 100;
  return 0;
}

function isInterestOnlyEligibleLoanType(loanType: LoanType) {
  return loanType === 'Conventional' || loanType === 'Jumbo' || loanType === 'DSCR';
}

function hasMortgageInsurance(monthlyMI: number, miRatePct: number) {
  return monthlyMI > 0.005 || miRatePct > 0.0001;
}

function getEscrowMonths(input: RefinanceScenarioInputs) {
  const now = new Date();
  const defaultFirstPaymentDate = new Date(now.getFullYear(), now.getMonth() + 2, 1);
  const firstPaymentMonth =
    typeof input.firstPaymentMonth === 'number' && Number.isFinite(input.firstPaymentMonth)
      ? Math.max(1, Math.min(12, Math.round(input.firstPaymentMonth)))
      : defaultFirstPaymentDate.getMonth() + 1;
  const firstPaymentYear =
    typeof input.firstPaymentYear === 'number' && Number.isFinite(input.firstPaymentYear)
      ? Math.round(input.firstPaymentYear)
      : defaultFirstPaymentDate.getFullYear();
  const taxDueMonth =
    typeof input.taxDueMonth === 'number' && Number.isFinite(input.taxDueMonth)
      ? Math.max(1, Math.min(12, Math.round(input.taxDueMonth)))
      : 11;
  const taxDueYear =
    typeof input.taxDueYear === 'number' && Number.isFinite(input.taxDueYear)
      ? Math.round(input.taxDueYear)
      : firstPaymentYear;
  const insuranceDueMonth =
    typeof input.insuranceDueMonth === 'number' && Number.isFinite(input.insuranceDueMonth)
      ? Math.max(1, Math.min(12, Math.round(input.insuranceDueMonth)))
      : 11;
  const insuranceDueYear =
    typeof input.insuranceDueYear === 'number' && Number.isFinite(input.insuranceDueYear)
      ? Math.round(input.insuranceDueYear)
      : firstPaymentYear;
  const floodInsuranceDueMonth =
    typeof input.floodInsuranceDueMonth === 'number' && Number.isFinite(input.floodInsuranceDueMonth)
      ? Math.max(1, Math.min(12, Math.round(input.floodInsuranceDueMonth)))
      : insuranceDueMonth;
  const floodInsuranceDueYear =
    typeof input.floodInsuranceDueYear === 'number' && Number.isFinite(input.floodInsuranceDueYear)
      ? Math.round(input.floodInsuranceDueYear)
      : insuranceDueYear;

  const firstPaymentDate = new Date(firstPaymentYear, firstPaymentMonth - 1, 1);
  const taxDueDate = new Date(taxDueYear, taxDueMonth - 1, 1);
  const insuranceDueDate = new Date(insuranceDueYear, insuranceDueMonth - 1, 1);
  const floodInsuranceDueDate = new Date(floodInsuranceDueYear, floodInsuranceDueMonth - 1, 1);
  let monthsBetweenTax =
    (taxDueDate.getFullYear() - firstPaymentDate.getFullYear()) * 12 +
    (taxDueDate.getMonth() - firstPaymentDate.getMonth()) +
    1;
  let monthsBetweenInsurance =
    (insuranceDueDate.getFullYear() - firstPaymentDate.getFullYear()) * 12 +
    (insuranceDueDate.getMonth() - firstPaymentDate.getMonth()) +
    1;
  let monthsBetweenFloodInsurance =
    (floodInsuranceDueDate.getFullYear() - firstPaymentDate.getFullYear()) * 12 +
    (floodInsuranceDueDate.getMonth() - firstPaymentDate.getMonth()) +
    1;

  if (monthsBetweenTax <= 0) monthsBetweenTax += 12;
  if (monthsBetweenInsurance <= 0) monthsBetweenInsurance += 12;
  if (monthsBetweenFloodInsurance <= 0) monthsBetweenFloodInsurance += 12;

  return {
    taxMonths: Math.max(0, 14 - monthsBetweenTax),
    insuranceMonths: Math.max(0, 14 - monthsBetweenInsurance),
    floodInsuranceMonths: Math.max(0, 14 - monthsBetweenFloodInsurance),
    firstPaymentDate,
  };
}

function getOverrideValue(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function getMonthOverride(value: number | null | undefined) {
  const overrideValue = getOverrideValue(value);
  return overrideValue == null ? null : Math.max(0, Math.round(overrideValue));
}

function applyEscrowMonthOverrides(
  escrowMonths: ReturnType<typeof getEscrowMonths>,
  input: RefinanceScenarioInputs
): ReturnType<typeof getEscrowMonths> {
  return {
    ...escrowMonths,
    taxMonths: getMonthOverride(input.prepaidTaxMonthsOverride) ?? escrowMonths.taxMonths,
    insuranceMonths: getMonthOverride(input.prepaidInsuranceMonthsOverride) ?? escrowMonths.insuranceMonths,
    floodInsuranceMonths: getMonthOverride(input.prepaidFloodInsuranceMonthsOverride) ?? escrowMonths.floodInsuranceMonths,
  };
}

/** The quote, restated for the loan amount being priced in this pass. */
function quoteForLoanAmount(
  costs: ExternalStateClosingCosts | null | undefined,
  loanAmount: number
): ExternalStateClosingCosts | null {
  return costs && typeof costs === 'object' ? { ...costs, loanAmount, salesPrice: undefined } : null;
}

function applyClosingCostOverrides(
  closingCosts: ReturnType<typeof calculateClosingCosts>,
  input: RefinanceScenarioInputs
): ReturnType<typeof calculateClosingCosts> {
  // A live quote replaces the calculated items, so the manual amounts for them are set aside.
  if (closingCosts.formulaStatus === 'quoted') return closingCosts;
  const lendersTitleOverride = getOverrideValue(input.lendersTitleOverride);
  const intangibleTaxOverride = getOverrideValue(input.intangibleTaxOverride);
  const deedTaxOverride = getOverrideValue(input.deedTaxOverride);
  if (lendersTitleOverride == null && intangibleTaxOverride == null && deedTaxOverride == null) {
    return closingCosts;
  }

  const lendersTitle = lendersTitleOverride ?? closingCosts.lendersTitle;
  const intangibleTax = intangibleTaxOverride ?? closingCosts.intangibleTax;
  const deedTax = deedTaxOverride ?? closingCosts.deedTax;
  const titleFees = closingCosts.titleBaseFees + closingCosts.ownersTitleBuyerSide + lendersTitle;
  const governmentFees = intangibleTax + deedTax;

  return {
    ...closingCosts,
    lendersTitle,
    titleFees,
    intangibleTax,
    deedTax,
    governmentFees,
    closingCostsTotal: closingCosts.lenderFees + titleFees + governmentFees + closingCosts.dpaProgramFee,
  };
}

export function computeRefinanceScenario(input: RefinanceScenarioInputs): RefinanceScenarioResult {
  if (input.loanType === 'USDA') return computeUsdaRefinanceScenario(input);
  const fees = input.fees ?? getDefaultClosingCostFees(input.state, 'refinance');
  const propertyValue = Math.max(0, input.propertyValue || 0);
  const currentLoanBalance = Math.max(0, input.currentLoanBalance || 0);
  const annualFloodIns = Math.max(0, input.annualFloodIns || 0);
  const termMonths = Math.max(1, Math.round((input.termYears || 30) * 12));
  const noteRatePct = Math.max(0, input.noteRatePct || 0);
  const qualification = getQualification(input);
  const financedFeeRate = getFinancedFeeRate(input.loanType, input.vaLoanUsage);
  const maxLoanAmount = propertyValue > 0 ? propertyValue * (qualification.maxLtv / 100) : 0;
  const maxBaseLoanAmount = financedFeeRate > 0 ? maxLoanAmount / (1 + financedFeeRate) : maxLoanAmount;
  const maxCashoutAllowed = Math.max(0, maxBaseLoanAmount - currentLoanBalance);
  const escrowMonths = applyEscrowMonthOverrides(getEscrowMonths(input), input);
  const escrowWaiverRequested = input.waiveEscrows === true;
  const allowWaiveEscrowsWithMi = input.allowWaiveEscrowsWithMi === true;
  const getEscrowWaiverActiveForBaseLoan = (baseLoanAmount: number) => {
    if (!escrowWaiverRequested) return false;
    const finalLoanEstimate = baseLoanAmount * (1 + financedFeeRate);
    const ltvEstimate = propertyValue > 0
      ? ((input.loanType === 'FHA' ? baseLoanAmount : finalLoanEstimate) / propertyValue) * 100 : 0;
    const miInfo = calculateMI(input.loanType, finalLoanEstimate, ltvEstimate, {
      creditScore: input.creditScore,
      termYears: input.termYears,
      noteRatePct,
      fhaBaseLoanAmount: baseLoanAmount,
    });
    return !hasMortgageInsurance(miInfo.monthlyMI || 0, miInfo.annualRatePct || 0) || allowWaiveEscrowsWithMi;
  };

  const closingCostFor = (loanAmount: number) =>
    applyClosingCostOverrides(calculateClosingCosts({
      loanAmount,
      downPaymentAmount: 0,
      discountPointsBaseAmount: loanAmount,
      discountPointsPct: input.discountPointsPct,
      salesPrice: propertyValue,
      county: input.county,
      state: input.state,
      transactionType: 'refinance',
      existingLoanBalance: currentLoanBalance,
      loanType: input.loanType,
      noteRate: noteRatePct,
      termYears: input.termYears,
      annualTax: input.annualTax,
      annualIns: input.annualIns,
      buyerPaysSellerTransfer: false,
      fees,
      externalStateCosts: quoteForLoanAmount(input.externalStateCosts, loanAmount),
      useDpa: false,
      dpaProgram: '',
      dpaAmount: 0,
      sellerCreditAmount: 0,
      earnestMoneyDepositAmount: 0,
    }), input);

  const prepaidsFor = (loanAmount: number) => {
    const prepaidInterest = loanAmount * (noteRatePct / 100 / 365) * (input.prepaidInterestDays ?? 15);
    if (getEscrowWaiverActiveForBaseLoan(loanAmount)) {
      return {
        prepaidInterest,
        prepaidTaxes: 0,
        prepaidInsurance: 0,
        prepaidFloodInsurance: 0,
        total: prepaidInterest,
      };
    }
    const prepaidTaxes = (input.annualTax / 12) * escrowMonths.taxMonths;
    const prepaidInsurance = (input.annualIns / 12) * escrowMonths.insuranceMonths;
    const prepaidFloodInsurance = (annualFloodIns / 12) * escrowMonths.floodInsuranceMonths;
    return {
      prepaidInterest,
      prepaidTaxes,
      prepaidInsurance,
      prepaidFloodInsurance,
      total: prepaidInterest + prepaidTaxes + prepaidInsurance + prepaidFloodInsurance,
    };
  };

  let baseLoanAmount = currentLoanBalance;
  if (input.refinanceType === 'customLoanAmount') {
    baseLoanAmount = Math.max(0, input.customLoanAmount || 0);
  } else if (input.refinanceType === 'cashout') {
    baseLoanAmount = currentLoanBalance + maxCashoutAllowed;
  } else if (input.refinanceType === 'specificAmount') {
    baseLoanAmount = currentLoanBalance + Math.max(0, input.desiredCashout || 0) + 10000;
    for (let i = 0; i < 5; i += 1) {
      const closingCosts = closingCostFor(baseLoanAmount);
      const prepaids = prepaidsFor(baseLoanAmount);
      baseLoanAmount = currentLoanBalance + Math.max(0, input.desiredCashout || 0) + closingCosts.closingCostsTotal + closingCosts.discountPointsAmount + prepaids.total;
    }
  } else {
    baseLoanAmount = currentLoanBalance + 10000;
    for (let i = 0; i < 5; i += 1) {
      const closingCosts = closingCostFor(baseLoanAmount);
      const prepaids = prepaidsFor(baseLoanAmount);
      baseLoanAmount = currentLoanBalance + closingCosts.closingCostsTotal + closingCosts.discountPointsAmount + prepaids.total;
    }
  }

  let finalLoanAmount = baseLoanAmount * (1 + financedFeeRate);
  if (maxLoanAmount > 0 && finalLoanAmount > maxLoanAmount) {
    finalLoanAmount = maxLoanAmount;
    baseLoanAmount = financedFeeRate > 0 ? finalLoanAmount / (1 + financedFeeRate) : finalLoanAmount;
  }

  const roundingCash = mortgageRoundingCash(finalLoanAmount, input.loanType);
  const nominalFinancedFee = finalLoanAmount - baseLoanAmount;
  finalLoanAmount = roundMortgageAmount(finalLoanAmount, input.loanType);
  const closingCosts = closingCostFor(baseLoanAmount);
  const prepaids = prepaidsFor(baseLoanAmount);
  const financedFee = nominalFinancedFee;
  const actualLtv = propertyValue > 0 ? (finalLoanAmount / propertyValue) * 100 : 0;
  const interestOnly = input.interestOnly === true && isInterestOnlyEligibleLoanType(input.loanType);
  const monthlyPI = interestOnly
    ? finalLoanAmount * (noteRatePct / 100 / 12)
    : amortize(finalLoanAmount, noteRatePct, termMonths);
  const miLtv = input.loanType === 'FHA' && propertyValue > 0 ? baseLoanAmount / propertyValue * 100 : actualLtv;
  const miInfo = calculateMI(input.loanType, finalLoanAmount, miLtv, {
    creditScore: input.creditScore,
    termYears: input.termYears,
    noteRatePct,
    fhaBaseLoanAmount: baseLoanAmount,
  });
  const monthlyMI = miInfo.monthlyMI || 0;
  const escrowsWaived =
    escrowWaiverRequested &&
    (!hasMortgageInsurance(monthlyMI, miInfo.annualRatePct || 0) || allowWaiveEscrowsWithMi);
  const monthlyTax = escrowsWaived ? 0 : input.annualTax / 12;
  const monthlyIns = escrowsWaived ? 0 : input.annualIns / 12;
  const monthlyFloodIns = escrowsWaived ? 0 : annualFloodIns / 12;
  const totalMonthlyPayment = monthlyPI + monthlyMI + monthlyTax + monthlyIns + monthlyFloodIns + Math.max(0, input.monthlyHoa || 0);
  const discountPointsAmount = closingCosts.discountPointsAmount;
  // Display the user-facing "Closing Costs" total inclusive of discount points so
  // the math (loan - payoff - closing costs - prepaids = cash to borrower) ties out
  // with what the user sees in the scenario card. Discount points are rolled into
  // the loan when sizing it, so they must be reflected in the displayed costs.
  const closingCostsTotal = closingCosts.closingCostsTotal + discountPointsAmount;
  const totalCosts = closingCostsTotal + prepaids.total;
  const netCash = baseLoanAmount - currentLoanBalance - totalCosts - roundingCash;
  const cashOutAmount =
    input.refinanceType === 'cashout' || input.refinanceType === 'specificAmount' || input.refinanceType === 'customLoanAmount'
      ? Math.max(0, netCash)
      : 0;
  const cashToClose = input.refinanceType === 'rateAndTerm' ? Math.max(0, -netCash) : -netCash;
  const monthlySavings = Math.max(0, input.currentMonthlyPayment || 0) - totalMonthlyPayment;
  const breakEvenMonths = monthlySavings > 0 && totalCosts > 0 ? totalCosts / monthlySavings : 0;
  const aprRate = calculateAPR({
    loanAmount: finalLoanAmount,
    noteRatePct,
    termMonths,
    annualMiRatePct: miInfo.annualRatePct || 0,
    aprFees: closingCosts.aprFees + (input.loanType === 'FHA' ? financedFee + prepaids.prepaidInterest : 0),
    loanType: input.loanType,
    fhaLtvPercent: miLtv,
  });

  return {
    qualified: qualification.qualified,
    qualificationReason: qualification.reason,
    maxLtv: qualification.maxLtv,
    maxCashoutAllowed,
    finalLoanAmount,
    actualLtv,
    ltvExceedsMax: actualLtv > qualification.maxLtv,
    monthlyPI,
    monthlyMI,
    monthlyTax,
    monthlyIns,
    monthlyFloodIns,
    monthlyHoa: Math.max(0, input.monthlyHoa || 0),
    totalMonthlyPayment,
    closingCostsTotal,
    discountPointsAmount,
    prepaidsTotal: prepaids.total,
    prepaidInterest: prepaids.prepaidInterest,
    prepaidTaxes: prepaids.prepaidTaxes,
    prepaidInsurance: prepaids.prepaidInsurance,
    prepaidFloodInsurance: prepaids.prepaidFloodInsurance,
    taxEscrowMonths: escrowsWaived ? 0 : escrowMonths.taxMonths,
    insuranceEscrowMonths: escrowsWaived ? 0 : escrowMonths.insuranceMonths,
    floodInsuranceEscrowMonths: escrowsWaived ? 0 : escrowMonths.floodInsuranceMonths,
    firstPaymentDate: escrowsWaived || !escrowMonths.firstPaymentDate ? '' : escrowMonths.firstPaymentDate.toISOString(),
    cashOutAmount,
    cashToClose,
    monthlySavings,
    breakEvenMonths,
    aprRate,
    financedFee,
    financedFeeRate,
    interestOnly,
    waiveEscrows: escrowsWaived,
    paymentType: interestOnly ? 'interest_only' : 'amortizing',
    closingCosts,
  };
}

function computeUsdaRefinanceScenario(input: RefinanceScenarioInputs): RefinanceScenarioResult {
  const settings = normalizeUsdaOptions(input.usda);
  const safeAmount = (value: number | undefined) => Number.isFinite(value) ? Math.max(0, value ?? 0) : 0;
  const propertyValue = safeAmount(settings.appraisedValue ?? input.propertyValue);
  const payoff = safeAmount(input.currentLoanBalance);
  const noteRatePct = safeAmount(input.noteRatePct);
  const annualTax = safeAmount(input.annualTax);
  const annualIns = safeAmount(input.annualIns);
  const annualFloodIns = safeAmount(input.annualFloodIns);
  const technologyFee = settings.chargeTechnologyFee && settings.refinanceType !== 'streamlinedAssist'
    ? USDA_TECHNOLOGY_FEE : 0;
  const financedRecapture = settings.existingLoanType === 'direct'
    && settings.refinanceType === 'nonStreamlined' && settings.financeSubsidyRecapture
    ? settings.subsidyRecaptureAmount ?? 0 : 0;
  const cashRecapture = settings.existingLoanType === 'direct'
    && !settings.subordinateSubsidyRecapture
    ? Math.max(0, (settings.subsidyRecaptureAmount ?? 0) - financedRecapture) : 0;
  const escrowMonths = applyEscrowMonthOverrides(getEscrowMonths(input), input);
  const prepaidsFor = (loanAmount: number) => {
    const prepaidInterest = loanAmount * noteRatePct / 100 / 365 * safeAmount(input.prepaidInterestDays ?? 15);
    const prepaidTaxes = annualTax / 12 * escrowMonths.taxMonths;
    const prepaidInsurance = annualIns / 12 * escrowMonths.insuranceMonths;
    const prepaidFloodInsurance = annualFloodIns / 12 * escrowMonths.floodInsuranceMonths;
    return { prepaidInterest, prepaidTaxes, prepaidInsurance, prepaidFloodInsurance,
      total: prepaidInterest + prepaidTaxes + prepaidInsurance + prepaidFloodInsurance };
  };
  const costsFor = (loanAmount: number) => {
    const costs = applyClosingCostOverrides(calculateClosingCosts({
      loanAmount, downPaymentAmount: 0, discountPointsBaseAmount: loanAmount,
      discountPointsPct: input.discountPointsPct, salesPrice: propertyValue,
      county: input.county, state: input.state, transactionType: 'refinance', existingLoanBalance: payoff,
      loanType: 'USDA', noteRate: noteRatePct, termYears: 30,
      annualTax, annualIns, waiveEscrows: false,
      buyerPaysSellerTransfer: false, fees: input.fees ?? getDefaultClosingCostFees(input.state, 'refinance'),
      useDpa: false, dpaProgram: '', dpaAmount: 0, sellerCreditAmount: 0,
    }), input);
    return { ...costs, lenderFees: costs.lenderFees + technologyFee,
      closingCostsTotal: costs.closingCostsTotal + technologyFee, aprFees: costs.aprFees + technologyFee };
  };
  const initialCosts = settings.financedClosingCosts ?? 10000;
  let loan = calculateUsdaLoanAmounts({ baseLoanAmount: payoff + financedRecapture + initialCosts, settings });
  if (settings.financedClosingCosts == null) {
    for (let iteration = 0; iteration < 30; iteration += 1) {
      const costs = costsFor(loan.totalLoanAmount);
      const prepaids = prepaidsFor(loan.totalLoanAmount);
      const nextLoan = calculateUsdaLoanAmounts({
        baseLoanAmount: payoff + financedRecapture + costs.closingCostsTotal + costs.discountPointsAmount + prepaids.total,
        settings,
      });
      if (Math.abs(nextLoan.totalLoanAmount - loan.totalLoanAmount) < 0.005) break;
      loan = nextLoan;
    }
  }
  const costs = costsFor(loan.totalLoanAmount);
  const prepaids = prepaidsFor(loan.totalLoanAmount);
  const feeSchedule = calculateUsdaAnnualFeeSchedule({ loanAmount: loan.totalLoanAmount, noteRatePct });
  const monthlyMI = feeSchedule[0]?.monthlyFee ?? 0;
  const monthlyPI = amortize(loan.totalLoanAmount, noteRatePct, 360);
  const monthlyTax = annualTax / 12;
  const monthlyIns = annualIns / 12;
  const monthlyFloodIns = annualFloodIns / 12;
  const monthlyHoa = safeAmount(input.monthlyHoa);
  const totalMonthlyPayment = monthlyPI + monthlyMI + monthlyTax + monthlyIns + monthlyFloodIns + monthlyHoa;
  const closingCostsTotal = costs.closingCostsTotal + costs.discountPointsAmount + loan.cashFee;
  const financedCosts = loan.baseLoanAmount - payoff - financedRecapture;
  const totalEligibleCosts = costs.closingCostsTotal + costs.discountPointsAmount + prepaids.total;
  const cashToClose = Math.max(0, totalEligibleCosts + loan.cashFee + cashRecapture - financedCosts);
  const validation = getUsdaValidationMessages({
    settings: input.usda, transactionType: 'refinance', termYears: input.termYears,
    interestOnly: input.interestOnly, waiveEscrows: input.waiveEscrows,
    baseLoanAmount: loan.baseLoanAmount,
    refinanceRequestType: input.refinanceType,
    proposedNoteRatePct: input.noteRatePct, proposedMonthlyPI: monthlyPI, proposedMonthlyAnnualFee: monthlyMI,
  });
  if (financedCosts > totalEligibleCosts + 0.01) validation.errors.push('USDA refinance cannot finance more closing costs than the eligible transaction costs.');
  const incomeEligibility = getUsdaIncomeEligibility(settings);
  if (incomeEligibility.status !== 'withinLimit') {
    validation.errors.push(incomeEligibility.status === 'overLimit'
      ? 'Adjusted annual household income exceeds the confirmed USDA income limit.'
      : 'Verify household size, adjusted annual household income, and the current USDA income limit before confirming refinance eligibility.');
  }
  if ((input.desiredCashout ?? 0) > 0) validation.errors.push('Remove the requested cash-out; USDA refinance does not permit equity cash-out.');
  if (settings.financeSubsidyRecapture && (settings.subsidyRecaptureAmount ?? 0) > 0 && settings.existingLoanType !== 'direct') {
    validation.errors.push('Subsidy recapture applies only to an existing Section 502 Direct loan.');
  }
  const monthlySavings = Math.max(0, input.currentMonthlyPayment || 0) - totalMonthlyPayment;
  const totalCosts = closingCostsTotal + prepaids.total;
  const maximumLtvApplies = settings.refinanceType === 'nonStreamlined';
  const actualLtv = propertyValue > 0 ? loan.baseLoanAmount / propertyValue * 100 : 0;
  return {
    qualified: validation.errors.length === 0,
    qualificationReason: validation.errors[0] ?? null,
    // Zero means no appraisal-based limit for streamlined options; not zero lending capacity.
    maxLtv: maximumLtvApplies ? 100 : 0,
    maxCashoutAllowed: 0,
    finalLoanAmount: loan.totalLoanAmount,
    actualLtv,
    ltvExceedsMax: maximumLtvApplies && loan.baseLoanAmount > propertyValue + 0.01,
    monthlyPI, monthlyMI, monthlyTax, monthlyIns, monthlyFloodIns, monthlyHoa, totalMonthlyPayment,
    closingCostsTotal,
    discountPointsAmount: costs.discountPointsAmount,
    prepaidsTotal: prepaids.total,
    prepaidInterest: prepaids.prepaidInterest, prepaidTaxes: prepaids.prepaidTaxes,
    prepaidInsurance: prepaids.prepaidInsurance, prepaidFloodInsurance: prepaids.prepaidFloodInsurance,
    taxEscrowMonths: escrowMonths.taxMonths, insuranceEscrowMonths: escrowMonths.insuranceMonths,
    floodInsuranceEscrowMonths: escrowMonths.floodInsuranceMonths,
    firstPaymentDate: escrowMonths.firstPaymentDate.toISOString(),
    cashOutAmount: 0, cashToClose, monthlySavings,
    breakEvenMonths: monthlySavings > 0 ? totalCosts / monthlySavings : 0,
    aprRate: calculateAPR({
      loanAmount: loan.totalLoanAmount, noteRatePct, termMonths: 360,
      annualMiRatePct: USDA_ANNUAL_FEE_RATE_PCT,
      aprFees: costs.aprFees + prepaids.prepaidInterest + loan.upfrontFee,
      loanType: 'USDA',
    }),
    financedFee: loan.financedFee, financedFeeRate: loan.financedFeeRate,
    interestOnly: false, waiveEscrows: false, paymentType: 'amortizing',
    closingCosts: {
      ...costs, closingCostsTotal: costs.closingCostsTotal + loan.cashFee,
      cashToClose, usdaUpfrontFee: loan.upfrontFee, usdaCashGuaranteeFee: loan.cashFee,
      usdaTechnologyFee: technologyFee, usdaFinancedClosingCosts: financedCosts,
      usdaCashSubsidyRecapture: cashRecapture, usdaFinancedSubsidyRecapture: financedRecapture,
    },
    usdaUpfrontFee: loan.upfrontFee, usdaCashGuaranteeFee: loan.cashFee, usdaTechnologyFee: technologyFee,
    usdaCashSubsidyRecapture: cashRecapture, usdaFinancedSubsidyRecapture: financedRecapture,
    usdaReviewMessages: validation.warnings, usdaErrors: validation.errors,
    usdaMaximumLtvApplies: maximumLtvApplies,
  };
}
