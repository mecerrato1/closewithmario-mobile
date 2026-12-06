// The message "Text to borrower" and "Copy" produce.
import { shortCountyName } from './places';
import { LOAN_NAME, UPFRONT_FEE_NAME, downPercent, formatMoney, formatNumber, type CalculatorForm, type CalculatorResult } from './model';

export function shareText(form: CalculatorForm, result: CalculatorResult): string {
  const costs = result.closingCosts;
  const money = (value: number) => formatMoney(value);
  const assisted = result.dpaTotalAmount > 0;
  const programs = form.assistance.filter((_, i) => result.assistanceAmounts[i] > 0).map((item) => item.program);
  const feeName = form.loanType === 'VA' ? 'VA Funding Fee' : UPFRONT_FEE_NAME[form.loanType] ?? 'Financed fee';
  const down = formatNumber(Math.round(downPercent(form) * 100) / 100);
  const lines = (list: (string | false)[]) => list.filter(Boolean).join('\n');

  const loan = lines([
    `• Type: ${LOAN_NAME[form.loanType]}${programs.length ? ` + ${programs.join(', ')}` : ''}`,
    `• Term: ${form.termYears} years`,
    `• Rate: ${result.noteRate.toFixed(3)}% | APR: ${result.aprRate.toFixed(3)}%`,
    result.financedFee > 0 && `• ${feeName}: ${money(result.financedFee)} (financed)`,
    `• Loan Amount: ${money(result.effectiveLoan)}`,
  ]);
  const monthly = lines([
    `• P&I: ${money(result.monthlyPI)}`,
    `• Taxes: ${money(result.monthlyTax)}`,
    `• Insurance: ${money(result.monthlyIns)}`,
    result.monthlyMI > 0 && `• ${form.loanType === 'USDA' ? 'USDA Annual Fee' : 'MI'}: ${money(result.monthlyMI)}`,
    result.monthlyHoa > 0 && `• HOA: ${money(result.monthlyHoa)}`,
    result.dpaMonthlyPayment > 0 && `• Assistance Payment: ${money(result.dpaMonthlyPayment)}`,
  ]);
  const cash = lines([
    `• Down Payment: ${money(costs.downPayment)}`,
    `• Closing Costs: ${money(costs.closingCostsTotal)}`,
    `• Prepaids: ${money(costs.prepaidsTotal)}`,
    costs.discountPointsAmount > 0 && `• Discount Points (${formatNumber(form.discountPoints)}%): ${money(costs.discountPointsAmount)}`,
    assisted && `• Assistance: -${money(result.dpaTotalAmount)}`,
    costs.sellerCredit > 0 && `• Seller Credit: -${money(costs.sellerCredit)}`,
  ]);

  return `Hi,

🏠 See Mortgage Illustration:

📍 ${form.county ? `${shortCountyName(form.county)} County, ` : ''}${form.state}
💰 Sales Price: ${money(form.price)}
💵 Down Payment: ${money(costs.downPayment)}${assisted ? '' : ` (${down}%)`}
📊 LTV: ${result.effectiveLtv.toFixed(2)}%${assisted ? ` | CLTV: ${result.cltv.toFixed(2)}%` : ''}

📋 Loan Details
${loan}

💳 Monthly Payment: ${formatMoney(result.totalPayment, true)}
${monthly}

🔑 Cash to Close: ${formatMoney(costs.cashToClose, true)}
${cash}

⚠️ This is an illustration only and not a commitment to lend. Actual rates, payments, and costs may vary. Please contact me for a personalized quote.`;
}
