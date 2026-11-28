// Section 502 Guaranteed estimates. Sources reviewed October 7, 2026:
// https://www.rd.usda.gov/files/3555-1chapter06.pdf
// https://www.rd.usda.gov/files/3555-1chapter16.pdf
// https://usdalinc.sc.egov.usda.gov/docs/rd/sfh/annualfee/Guaranteed_Annual_Fee_Calculation.pdf
export const USDA_UPFRONT_FEE_RATE = 0.01;
export const USDA_ANNUAL_FEE_RATE_PCT = 0.35;
export const USDA_TECHNOLOGY_FEE = 25;

export type UsdaScenarioOptions = {
  upfrontFeePayment?: 'financed' | 'cash' | 'partial';
  upfrontFeeCashAmount?: number;
  financedClosingCosts?: number;
  appraisedValue?: number;
  chargeTechnologyFee?: boolean;
  householdSize?: number;
  householdAnnualIncome?: number;
  eligibleDependents?: number;
  elderlyHousehold?: boolean;
  otherAnnualDeductions?: number;
  annualIncomeLimit?: number;
  incomeLimitConfirmed?: boolean;
  propertyEligibility?: 'unchecked' | 'eligible' | 'ineligible' | 'review';
  underwritingMode?: 'manual' | 'manualWaiver' | 'gusAccept';
  compensatingFactorConfirmed?: boolean;
  allBorrowersCreditScoreMin?: number;
  studentLoanBalance?: number;
  refinanceType?: 'nonStreamlined' | 'streamlined' | 'streamlinedAssist';
  existingLoanType?: 'guaranteed' | 'direct' | 'other' | 'unknown';
  loanAgeDays?: number;
  maxDaysDelinquentLast180?: number;
  existingNoteRatePct?: number;
  existingMonthlyPI?: number;
  existingMonthlyAnnualFee?: number;
  subsidyRecaptureAmount?: number;
  financeSubsidyRecapture?: boolean;
  subordinateSubsidyRecapture?: boolean;
  directPaymentSubsidyReceived?: boolean;
  borrowerRetentionConfirmed?: boolean;
};

export function normalizeUsdaOptions(value: unknown): UsdaScenarioOptions {
  const raw = value != null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
  const result: UsdaScenarioOptions = {
    upfrontFeePayment: raw.upfrontFeePayment === 'cash' || raw.upfrontFeePayment === 'partial'
      ? raw.upfrontFeePayment : 'financed',
    chargeTechnologyFee: raw.chargeTechnologyFee !== false,
    propertyEligibility: raw.propertyEligibility === 'eligible' || raw.propertyEligibility === 'ineligible' || raw.propertyEligibility === 'review'
      ? raw.propertyEligibility : 'unchecked',
    underwritingMode: raw.underwritingMode === 'manualWaiver' || raw.underwritingMode === 'gusAccept'
      ? raw.underwritingMode : 'manual',
    refinanceType: raw.refinanceType === 'streamlined' || raw.refinanceType === 'streamlinedAssist'
      ? raw.refinanceType : 'nonStreamlined',
    existingLoanType: raw.existingLoanType === 'guaranteed' || raw.existingLoanType === 'direct' || raw.existingLoanType === 'other'
      ? raw.existingLoanType : 'unknown',
  };
  const numericKeys = [
    'upfrontFeeCashAmount', 'financedClosingCosts', 'appraisedValue', 'householdSize',
    'householdAnnualIncome', 'eligibleDependents', 'otherAnnualDeductions', 'annualIncomeLimit',
    'allBorrowersCreditScoreMin', 'studentLoanBalance', 'loanAgeDays', 'maxDaysDelinquentLast180',
    'existingNoteRatePct', 'existingMonthlyPI', 'existingMonthlyAnnualFee', 'subsidyRecaptureAmount',
  ] as const;
  for (const key of numericKeys) {
    if (typeof raw[key] === 'number' && Number.isFinite(raw[key]) && raw[key] >= 0) result[key] = raw[key];
  }
  const booleanKeys = [
    'elderlyHousehold', 'incomeLimitConfirmed', 'compensatingFactorConfirmed',
    'financeSubsidyRecapture', 'subordinateSubsidyRecapture', 'directPaymentSubsidyReceived', 'borrowerRetentionConfirmed',
  ] as const;
  for (const key of booleanKeys) if (typeof raw[key] === 'boolean') result[key] = raw[key];
  return result;
}

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const positive = (value: number | undefined) => Number.isFinite(value) ? Math.max(0, value ?? 0) : 0;

export function calculateUsdaLoanAmounts(input: { baseLoanAmount: number; settings?: UsdaScenarioOptions | null }) {
  const baseLoanAmount = money(positive(input.baseLoanAmount));
  const settings = normalizeUsdaOptions(input.settings);
  const cashFee = settings.upfrontFeePayment === 'cash'
    ? money(baseLoanAmount * USDA_UPFRONT_FEE_RATE)
    : settings.upfrontFeePayment === 'partial'
      ? Math.min(money(positive(settings.upfrontFeeCashAmount)), money(baseLoanAmount * USDA_UPFRONT_FEE_RATE))
      : 0;
  // The guarantee fee is a percentage of the note amount, including its financed portion.
  const totalLoanAmount = settings.upfrontFeePayment === 'cash'
    ? baseLoanAmount
    : money((baseLoanAmount - cashFee) / (1 - USDA_UPFRONT_FEE_RATE));
  const financedFee = money(Math.max(0, totalLoanAmount - baseLoanAmount));
  const upfrontFee = money(financedFee + cashFee);
  return {
    baseLoanAmount, totalLoanAmount, upfrontFee, financedFee, cashFee,
    // Effective base-relative factor keeps existing DPA helper arithmetic reversible.
    financedFeeRate: baseLoanAmount > 0 ? financedFee / baseLoanAmount : 0,
  };
}

export type UsdaAnnualFeeYear = { year: number; averageUpb: number; annualFee: number; monthlyFee: number };

export function calculateUsdaAnnualFeeSchedule(input: {
  loanAmount: number;
  noteRatePct: number;
  termYears?: number;
  annualFeeRatePct?: number;
}): UsdaAnnualFeeYear[] {
  const loan = money(positive(input.loanAmount));
  const months = Math.max(1, Math.min(360, Math.round(positive(input.termYears ?? 30) * 12)));
  const rate = positive(input.noteRatePct) / 1200;
  const annualRate = positive(input.annualFeeRatePct ?? USDA_ANNUAL_FEE_RATE_PCT) / 100;
  const payment = money(rate > 0 ? loan * rate / (1 - Math.pow(1 + rate, -months)) : loan / months);
  const result: UsdaAnnualFeeYear[] = [];
  let balance = loan;
  for (let start = 0; start < months; start += 12) {
    let total = 0;
    const monthsThisYear = Math.min(12, months - start);
    for (let month = 0; month < monthsThisYear; month += 1) {
      // USDA averages the BEGINNING scheduled balances, including the original note amount.
      total += balance;
      balance = money(Math.max(0, balance + money(balance * rate) - payment));
    }
    const averageUpb = money(total / monthsThisYear);
    const annualFee = money(averageUpb * annualRate);
    result.push({ year: start / 12 + 1, averageUpb, annualFee, monthlyFee: money(annualFee / 12) });
  }
  return result;
}

export function calculateUsdaApr(input: {
  loanAmount: number;
  noteRatePct: number;
  termMonths: number;
  aprFees: number;
  annualFeeRatePct?: number;
}): number {
  const loan = positive(input.loanAmount);
  const months = Math.max(1, Math.min(360, Math.round(positive(input.termMonths))));
  const amountFinanced = loan - positive(input.aprFees);
  if (loan <= 0 || amountFinanced <= 0 || !Number.isFinite(input.noteRatePct)) return input.noteRatePct;
  const monthlyRate = positive(input.noteRatePct) / 1200;
  const payment = monthlyRate > 0 ? loan * monthlyRate / (1 - Math.pow(1 + monthlyRate, -months)) : loan / months;
  const schedule = calculateUsdaAnnualFeeSchedule({
    loanAmount: loan, noteRatePct: input.noteRatePct, termYears: months / 12,
    annualFeeRatePct: input.annualFeeRatePct,
  });
  const presentValue = (rate: number) => {
    let value = 0;
    for (let month = 1; month <= months; month += 1) {
      value += (payment + schedule[Math.floor((month - 1) / 12)].monthlyFee) / Math.pow(1 + rate, month);
    }
    return value;
  };
  let low = 0;
  let high = 1;
  for (let i = 0; i < 100; i += 1) {
    const mid = (low + high) / 2;
    if (presentValue(mid) > amountFinanced) low = mid;
    else high = mid;
  }
  return Number((((low + high) / 2) * 1200).toFixed(3));
}

export function getUsdaValidationMessages(input: {
  settings?: UsdaScenarioOptions | null;
  transactionType?: 'purchase' | 'refinance';
  termYears?: number;
  interestOnly?: boolean;
  waiveEscrows?: boolean;
  salesPrice?: number;
  baseLoanAmount?: number;
  sellerCreditAmount?: number;
  refinanceRequestType?: string;
  proposedNoteRatePct?: number;
  proposedMonthlyPI?: number;
  proposedMonthlyAnnualFee?: number;
}): { errors: string[]; warnings: string[] } {
  const settings = normalizeUsdaOptions(input.settings);
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const key of ['upfrontFeeCashAmount', 'financedClosingCosts', 'appraisedValue', 'loanAgeDays',
    'maxDaysDelinquentLast180', 'existingNoteRatePct', 'existingMonthlyPI', 'existingMonthlyAnnualFee',
    'subsidyRecaptureAmount'] as const) {
    const value = input.settings?.[key];
    if (value != null && (!Number.isFinite(value) || value < 0)) errors.push(`USDA ${key} must be a finite, nonnegative number.`);
  }
  if (input.proposedNoteRatePct != null && (!Number.isFinite(input.proposedNoteRatePct) || input.proposedNoteRatePct < 0)) errors.push('Enter a valid USDA note rate.');
  if (settings.upfrontFeePayment === 'partial' && input.baseLoanAmount != null
    && (settings.upfrontFeeCashAmount ?? 0) > input.baseLoanAmount * USDA_UPFRONT_FEE_RATE + 0.005) {
    errors.push('The cash-paid USDA guarantee fee cannot exceed the full cash-paid fee; choose cash payment instead.');
  }
  if (input.termYears != null && input.termYears !== 30) errors.push('USDA Guaranteed loans require a 30-year fixed term.');
  if (input.interestOnly) errors.push('USDA does not allow interest-only payments.');
  if (input.waiveEscrows) errors.push('USDA requires tax and insurance escrows.');
  if (input.transactionType !== 'refinance') {
    if (settings.propertyEligibility === 'ineligible') errors.push('The property is marked ineligible for USDA purchase financing.');
    else if (settings.propertyEligibility !== 'eligible') warnings.push('Confirm the address in USDA’s property eligibility tool.');
    const value = settings.appraisedValue ?? input.salesPrice ?? 0;
    if ((input.baseLoanAmount ?? 0) > value + 0.01) errors.push('The USDA base loan, including financed closing costs, exceeds the property value.');
    if ((settings.financedClosingCosts ?? 0) > 0 && !(settings.appraisedValue && settings.appraisedValue > 0)) errors.push('Enter the appraised value before financing USDA closing costs.');
    if ((input.sellerCreditAmount ?? 0) > (input.salesPrice ?? 0) * 0.06 + 0.01) errors.push('USDA interested-party contributions cannot exceed 6% of the sales price.');
  } else {
    if (settings.existingLoanType !== 'guaranteed' && settings.existingLoanType !== 'direct') errors.push('USDA refinance requires an existing USDA Guaranteed or Section 502 Direct loan.');
    if (settings.loanAgeDays == null) errors.push('Enter the existing loan age to verify the 180-day refinance requirement.');
    else if (settings.loanAgeDays < 180) errors.push('The existing USDA loan must be at least 180 days old.');
    if (settings.maxDaysDelinquentLast180 == null) errors.push('Review the existing mortgage payment history for the last 180 days.');
    else if (settings.maxDaysDelinquentLast180 > 30) errors.push('USDA refinance does not allow a delinquency greater than 30 days in the last 180 days.');
    if (!(settings.existingNoteRatePct && settings.existingNoteRatePct > 0)) errors.push('Enter the existing note rate to verify the USDA refinance rate limit.');
    else if ((input.proposedNoteRatePct ?? 0) > settings.existingNoteRatePct) errors.push('The new USDA note rate cannot exceed the existing note rate.');
    if (input.refinanceRequestType && input.refinanceRequestType !== 'rateAndTerm') errors.push('USDA refinance does not permit cash-out or unrestricted custom loan amounts.');
    if (settings.borrowerRetentionConfirmed !== true) errors.push('Confirm USDA borrower-retention, same-property, and primary-residence requirements.');
    if (settings.financeSubsidyRecapture && (settings.subsidyRecaptureAmount ?? 0) > 0 && settings.refinanceType !== 'nonStreamlined') errors.push('Only a non-streamlined USDA refinance can finance Direct loan subsidy recapture.');
    if (settings.financeSubsidyRecapture && settings.subordinateSubsidyRecapture) errors.push('Choose either financing or documented subordination for USDA subsidy recapture, not both.');
    if (settings.refinanceType === 'nonStreamlined') {
      if (!(settings.appraisedValue && settings.appraisedValue > 0)) errors.push('A non-streamlined USDA refinance requires a new appraised value.');
      else if ((input.baseLoanAmount ?? 0) > settings.appraisedValue + 0.01) errors.push('The USDA refinance base loan exceeds the new appraised value.');
    }
    if (settings.existingLoanType === 'direct' && (settings.subsidyRecaptureAmount ?? 0) > 0) warnings.push('Verify Direct loan subsidy recapture with USDA; streamlined options require separate payment or subordination and an appraisal when payment subsidy was received.');
    if (settings.existingLoanType === 'direct' && settings.refinanceType !== 'nonStreamlined') {
      if (settings.directPaymentSubsidyReceived == null) errors.push('Confirm whether the Direct loan received payment subsidy to determine the appraisal requirement.');
      if ((settings.directPaymentSubsidyReceived || (settings.subsidyRecaptureAmount ?? 0) > 0)
        && !(settings.appraisedValue && settings.appraisedValue > 0)) errors.push('A Direct loan that received payment subsidy requires an appraisal to determine recapture for a streamlined refinance.');
    }
    if (settings.refinanceType === 'streamlinedAssist') {
      if (settings.existingMonthlyPI == null || settings.existingMonthlyAnnualFee == null) errors.push('Enter existing principal and interest and the monthly annual fee to verify the $50 benefit.');
      else if (input.proposedMonthlyPI != null && input.proposedMonthlyAnnualFee != null && settings.existingMonthlyPI + settings.existingMonthlyAnnualFee - input.proposedMonthlyPI - input.proposedMonthlyAnnualFee < 50 - 0.005) errors.push('Streamlined-assist requires at least $50 monthly savings in principal, interest, and annual fee, excluding escrows.');
      warnings.push('Streamlined-assist uses manual submission; repayment ratios are not required, and only deceased borrowers may be removed.');
    }
    warnings.push('Only eligible payoff and closing costs may be financed; subordinate liens, repairs, arrears, and late fees must not be included.');
  }
  if (!settings.incomeLimitConfirmed) warnings.push('Confirm adjusted annual household income against the current USDA income limit; repayment income is a separate calculation.');
  warnings.push('Scenario estimates do not constitute USDA, GUS, or lender approval.');
  return { errors, warnings };
}
