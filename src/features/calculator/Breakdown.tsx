// The detail behind the two totals, on its own screen.
import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { getDefaultClosingCostFees } from '../../lib/websiteMortgage/lib/mortgage/closingCostCalculator';
import { screenTop, sheetBottom } from '../../lib/screenTop';
import { UPFRONT_FEE_NAME, closingCostDetail, formatMoney, type CalculatorForm, type CalculatorResult } from './model';
import { BLUE, INK, LINE, MUTED, PrimaryButton } from './ui';

type Line = [label: string, amount: number, negative?: boolean];

export function Breakdown({ form, result, updating, missing, onClose, onCopy, onText }: {
  form: CalculatorForm;
  result: CalculatorResult;
  /** A live quote is on its way: closing costs and the total are about to change. */
  updating?: boolean;
  /** The place is half chosen, so the closing costs are not final. */
  missing?: 'county' | 'township';
  onClose: () => void;
  onCopy: () => void;
  onText: () => void;
}) {
  const [open, setOpen] = useState<'closing' | 'prepaids' | null>(null);
  const costs = result.closingCosts;

  const monthly: Line[] = [
    ['Principal & interest', result.monthlyPI],
    ['Property tax', result.monthlyTax],
    ['Insurance', result.monthlyIns],
  ];
  if (result.monthlyMI > 0) monthly.push([form.loanType === 'USDA' ? 'USDA annual fee' : 'Mortgage insurance', result.monthlyMI]);
  if (result.monthlyHoa > 0) monthly.push(['HOA', result.monthlyHoa]);
  if (result.dpaMonthlyPayment > 0) monthly.push(['Assistance payment', result.dpaMonthlyPayment]);

  const closingDetail = closingCostDetail(result, getDefaultClosingCostFees(form.state, 'purchase') as unknown as Record<string, number>, form.state);
  const prepaidLines: Line[] = [
    [`Property tax (${costs.prepaidTaxMonths} months)`, costs.prepaidTaxes],
    [`Insurance (${costs.prepaidInsuranceMonths} months)`, costs.prepaidInsurance],
    ['Interest (15 days)', costs.prepaidInterest],
  ];

  const line = ([label, amount, negative]: Line, i: number, indent?: boolean, live?: boolean) => (
    <View key={label} style={[styles.row, i > 0 && styles.border, indent && styles.indent]}>
      <View style={styles.labelLine}>
        <Text style={styles.label}>{label}</Text>
        {live ? <Text style={styles.live}>LIVE</Text> : null}
      </View>
      <Text style={[styles.value, negative && styles.credit]}>{negative ? '-' : ''}{formatMoney(amount, indent)}</Text>
    </View>
  );

  const expandable = (key: 'closing' | 'prepaids', label: string, amount: number, details: Line[], live: boolean[] = []) => (
    <View style={styles.border}>
      <TouchableOpacity style={styles.row} onPress={() => setOpen(open === key ? null : key)} accessibilityRole="button" accessibilityState={{ expanded: open === key }}>
        <Text style={styles.label}>{label}</Text>
        <View style={styles.right}>
          <Text style={styles.value}>{formatMoney(amount)}</Text>
          <Ionicons name={open === key ? 'chevron-up' : 'chevron-down'} size={15} color={BLUE} />
        </View>
      </TouchableOpacity>
      {open === key ? details.map((detail, i) => line(detail, i, true, live[i])) : null}
    </View>
  );

  const total = (label: string, amount: number, dim?: boolean) => (
    <View style={[styles.row, styles.border]}>
      <Text style={styles.totalLabel}>{label}</Text>
      <Text style={[styles.totalValue, dim && styles.dim]}>{formatMoney(amount, true)}</Text>
    </View>
  );

  const credits: Line[] = [];
  if (costs.dpaCredit > 0) credits.push(['Assistance', costs.dpaCredit, true]);
  if (costs.sellerCredit > 0) credits.push(['Seller credit', costs.sellerCredit, true]);

  const loan: [string, string][] = [];
  if (result.financedFee > 0) {
    loan.push([`Financed ${UPFRONT_FEE_NAME[form.loanType] ?? 'fee'}`, formatMoney(result.financedFee)]);
  }
  loan.push(['Loan amount', formatMoney(result.effectiveLoan)]);
  loan.push(['Rate', `${result.noteRate.toFixed(3)}%`]);
  loan.push(['APR', `${result.aprRate.toFixed(3)}%`]);
  loan.push(['LTV', `${result.effectiveLtv.toFixed(2)}%`]);
  if (result.dpaTotalAmount > 0) loan.push(['CLTV', `${result.cltv.toFixed(2)}%`]);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.back} accessibilityRole="button">
            <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Breakdown</Text>
          <View style={styles.back} />
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.group}>EACH MONTH</Text>
          <View style={styles.card}>
            {monthly.map((entry, i) => line(entry, i))}
            {total('Total', result.totalPayment)}
          </View>

          <Text style={styles.group}>CASH TO CLOSE</Text>
          <View style={styles.card}>
            {line(['Down payment', costs.downPayment], 0)}
            {expandable('closing', 'Closing costs', costs.closingCostsTotal,
              closingDetail.map(({ label, amount }) => [label, amount] as Line), closingDetail.map((item) => Boolean(item.live)))}
            {expandable('prepaids', 'Prepaids', costs.prepaidsTotal, prepaidLines)}
            {costs.discountPointsAmount > 0 ? line(['Discount points', costs.discountPointsAmount], 1) : null}
            {(costs.mortgageRoundingCash ?? 0) > 0 ? line(['Loan rounding', costs.mortgageRoundingCash ?? 0], 1) : null}
            {credits.map((entry) => line(entry, 1))}
            {total('Total', costs.cashToClose, updating || Boolean(missing))}
          </View>
          {missing ? <Text style={styles.updating}>Choose the {missing} to finish. Closing costs and the total are not final until then.</Text> : null}
          {updating && !missing ? <Text style={styles.updating}>Updating with a live title and tax quote. Closing costs and the total will change in a few seconds.</Text> : null}

          {form.state === 'FL' ? null : (
            <Text style={[styles.disclaimer, { marginTop: 0, marginBottom: 14 }]}>{costs.formulaStatusLabel}. {costs.formulaStatusDetail}</Text>
          )}

          <Text style={styles.group}>LOAN</Text>
          <View style={styles.card}>
            {loan.map(([label, value], i) => (
              <View key={label} style={[styles.row, i > 0 && styles.border]}>
                <Text style={styles.label}>{label}</Text>
                <Text style={styles.value}>{value}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.disclaimer}>
            These results are for comparison and education only. They are not a Loan Estimate under the Truth in Lending
            Act, a pre-qualification or a commitment to lend. Rates, taxes, insurance, mortgage insurance, fees and
            assistance amounts are estimates and can change. For an accurate assessment, request an official Loan Estimate
            from your loan officer.
          </Text>
        </ScrollView>
        <View style={styles.footer}>
          <PrimaryButton ghost label="Copy" onPress={onCopy} flex={0.6} disabled={updating || Boolean(missing)} />
          <PrimaryButton label={missing ? `Choose ${missing}` : updating ? 'Updating…' : 'Text to borrower'} onPress={onText} disabled={updating || Boolean(missing)} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: INK, paddingTop: screenTop(60, 16), paddingBottom: 12, paddingHorizontal: 10 },
  back: { flexDirection: 'row', alignItems: 'center', width: 76, minHeight: 32 },
  backText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  content: { padding: 14, paddingBottom: 24 },
  group: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: MUTED, marginBottom: 6, marginTop: 8, marginLeft: 4 },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 16, overflow: 'hidden', marginBottom: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 44 },
  border: { borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  indent: { paddingLeft: 26, minHeight: 36, backgroundColor: '#F8FAFC' },
  right: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  label: { fontSize: 15, color: MUTED, flexShrink: 1 },
  labelLine: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  live: { fontSize: 10, fontWeight: '700', color: '#047857', backgroundColor: '#DCFCE7', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  value: { fontSize: 15, fontWeight: '700', color: INK },
  credit: { color: '#047857' },
  totalLabel: { fontSize: 15, fontWeight: '800', color: INK },
  totalValue: { fontSize: 17, fontWeight: '800', color: INK },
  dim: { opacity: 0.35 },
  updating: { fontSize: 13, lineHeight: 18, color: '#92400E', marginTop: 8, marginHorizontal: 4 },
  disclaimer: { fontSize: 12, lineHeight: 17, color: MUTED, marginTop: 10, marginHorizontal: 4 },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: sheetBottom(30, 14), backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: LINE },
});
