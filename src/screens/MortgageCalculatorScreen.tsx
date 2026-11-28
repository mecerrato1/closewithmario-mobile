// src/screens/MortgageCalculatorScreen.tsx
// Totals stay at the top; each answer is one line that opens a large number pad or
// a short list. The math is the website's Scenario Builder (src/lib/websiteMortgage).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Clipboard, Linking, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchRates, getRateForLoanType, type RateData } from '../utils/rateService';
import { screenTop } from '../lib/screenTop';
import { Breakdown } from '../features/calculator/Breakdown';
import { EditSheet, type Editing } from '../features/calculator/EditSheet';
import {
  DEFAULT_FORM, LOAN_TYPES, MIN_DOWN, VA_USAGE_LABEL, downDollars, downPercent, formatMoney, formatNumber,
  runCalculator, withLoanType, yearlyTax, type CalculatorForm,
} from '../features/calculator/model';
import { shareText } from '../features/calculator/shareText';
import { FORM_KEY, LEGACY_KEY, readForm } from '../features/calculator/storage';
import { BLUE, Chip, INK, LINE, MUTED, PrimaryButton, Row, Segmented } from '../features/calculator/ui';

interface MortgageCalculatorScreenProps {
  onClose: () => void;
}

export default function MortgageCalculatorScreen(_props: MortgageCalculatorScreenProps) {
  const [form, setForm] = useState<CalculatorForm>(DEFAULT_FORM);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [rates, setRates] = useState<RateData | null>(null);
  const [loadingRates, setLoadingRates] = useState(true);
  const loaded = useRef(false);

  useEffect(() => {
    let active = true;
    fetchRates()
      .then((data) => active && setRates(data))
      .catch((error) => console.error('Failed to fetch rates:', error))
      .finally(() => active && setLoadingRates(false));
    AsyncStorage.multiGet([FORM_KEY, LEGACY_KEY])
      .then(([[, saved], [, legacy]]) => {
        if (active) setForm(readForm(saved, legacy));
      })
      .catch((error) => console.error('Failed to load calculator inputs:', error))
      .finally(() => {
        loaded.current = true;
      });
    return () => {
      active = false;
    };
  }, []);

  // Nothing is written until the saved inputs have been read, so they are never overwritten by defaults.
  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(FORM_KEY, JSON.stringify(form)).catch((error) => console.error('Failed to save calculator inputs:', error));
  }, [form]);

  const todaysRate = getRateForLoanType(rates, form.loanType);
  const rate = form.customRate ?? todaysRate;
  const result = useMemo(() => runCalculator(form, rate), [form, rate]);
  const cashToClose = result.closingCosts.cashToClose;
  const assisted = result.dpaTotalAmount > 0;

  const copy = () => {
    Clipboard.setString(shareText(form, result));
    Alert.alert('Copied', 'Results copied to the clipboard.');
  };

  const text = async () => {
    const body = encodeURIComponent(shareText(form, result));
    try {
      await Linking.openURL(Platform.OS === 'ios' ? `sms:&body=${body}` : `sms:?body=${body}`);
    } catch (error) {
      console.log('Error opening SMS:', error);
      Alert.alert('Unable to send', 'Could not open the messaging app.');
    }
  };

  const reset = () =>
    Alert.alert('Reset the calculator?', 'Every input goes back to its starting value.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: () => setForm(DEFAULT_FORM) },
    ]);

  const min = MIN_DOWN[form.loanType];
  const shortcuts = Array.from(new Set([min, 5, 10, 20]));
  const percent = downPercent(form);

  const parts = [
    `P&I ${formatMoney(result.monthlyPI)}`,
    `Tax ${formatMoney(result.monthlyTax)}`,
    `Ins ${formatMoney(result.monthlyIns)}`,
    result.monthlyMI > 0 && `MI ${formatMoney(result.monthlyMI)}`,
    result.monthlyHoa > 0 && `HOA ${formatMoney(result.monthlyHoa)}`,
    result.dpaMonthlyPayment > 0 && `DPA ${formatMoney(result.dpaMonthlyPayment)}`,
  ].filter(Boolean).join('   ');

  const extraRows = [
    form.loanType === 'VA' && { key: 'va', label: 'VA loan use', value: VA_USAGE_LABEL[form.vaUsage], edit: { field: 'va' } as Editing },
    form.monthlyHoa > 0 && { key: 'hoa', label: 'HOA', value: `${formatMoney(form.monthlyHoa)}/mo`, edit: { field: 'hoa' } as Editing },
    form.sellerCredit > 0 && {
      key: 'credit',
      label: 'Seller credit',
      value: form.sellerCreditType === 'percentage' ? `${formatNumber(form.sellerCredit)}%` : formatMoney(form.sellerCredit),
      edit: { field: 'sellerCredit' } as Editing,
    },
    form.discountPoints > 0 && { key: 'points', label: 'Discount points', value: `${formatNumber(form.discountPoints)}%`, edit: { field: 'points' } as Editing },
    ...form.assistance.map((item, index) => ({
      key: item.program,
      label: item.program,
      value: result.assistanceAmounts[index] > 0 ? formatMoney(result.assistanceAmounts[index]) : 'Choose amount',
      edit: { field: 'program', index } as Editing,
    })),
  ].filter((row): row is { key: string; label: string; value: string; edit: Editing } => Boolean(row));

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View style={styles.totals}>
          <View style={styles.payment}>
            <Text style={styles.totalLabel}>Monthly payment</Text>
            <Text style={styles.paymentValue} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(result.totalPayment)}</Text>
          </View>
          <View style={styles.cash}>
            <Text style={styles.totalLabel}>Cash to close</Text>
            <Text style={styles.cashValue} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(cashToClose)}</Text>
          </View>
        </View>
        <Text style={styles.parts}>{parts}</Text>
        <View style={styles.headerFoot}>
          <Text style={styles.parts}>
            Loan {formatMoney(result.effectiveLoan)}
            {assisted ? `   CLTV ${result.cltv.toFixed(2)}%` : ''}
          </Text>
          <TouchableOpacity onPress={() => setShowBreakdown(true)} hitSlop={{ top: 12, bottom: 12, left: 16, right: 8 }} accessibilityRole="button">
            <Text style={styles.link}>Breakdown ›</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Segmented
          options={LOAN_TYPES.map((value) => ({ value, label: value }))}
          value={form.loanType}
          onChange={(loanType) => setForm(withLoanType(form, loanType))}
        />

        <View style={styles.card}>
          <TouchableOpacity style={styles.field} onPress={() => setEditing({ field: 'price' })} accessibilityRole="button" accessibilityLabel={`Purchase price, ${formatMoney(form.price)}`}>
            <Text style={styles.fieldLabel}>Purchase price</Text>
            <Text style={styles.fieldValue}>{formatMoney(form.price)}</Text>
          </TouchableOpacity>
          <View style={[styles.field, styles.fieldBorder]}>
            <TouchableOpacity onPress={() => setEditing({ field: 'down' })} accessibilityRole="button" accessibilityLabel={`Down payment, ${formatNumber(percent)} percent`}>
              <Text style={styles.fieldLabel}>Down payment</Text>
              <View style={styles.downLine}>
                <Text style={styles.fieldValue}>
                  {form.downMode === 'percent' ? `${formatNumber(form.downValue)}%` : formatMoney(form.downValue)}
                </Text>
                <Text style={styles.downOther}>
                  {form.downMode === 'percent' ? formatMoney(downDollars(form)) : `${formatNumber(percent)}%`}
                </Text>
              </View>
            </TouchableOpacity>
            <View style={styles.shortcuts}>
              {shortcuts.map((value) => (
                <Chip
                  key={value}
                  grow
                  label={`${value}%`}
                  on={form.downMode === 'percent' && form.downValue === value}
                  onPress={() => setForm({ ...form, downMode: 'percent', downValue: value })}
                />
              ))}
              <Chip grow label="Other" onPress={() => setEditing({ field: 'down' })} />
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Row
            first
            label="Rate"
            tag={form.customRate != null ? undefined : loadingRates ? undefined : rates?.source === 'live' ? 'LIVE' : 'DEFAULT'}
            tagTone={rates?.source === 'live' ? 'good' : 'warn'}
            value={loadingRates && form.customRate == null ? 'Loading…' : `${rate.toFixed(3)}%`}
            onPress={() => setEditing({ field: 'rate' })}
          />
          <Row label="Term · Credit" value={`${form.termYears} yr · ${form.creditBand}`} onPress={() => setEditing({ field: 'loan' })} />
          <Row label="County" value={form.county} onPress={() => setEditing({ field: 'county' })} />
          <Row
            label="Property tax"
            tag={form.annualTax == null ? 'EST.' : undefined}
            tagTone="warn"
            value={`${formatMoney(yearlyTax(form))}/yr`}
            onPress={() => setEditing({ field: 'tax' })}
          />
          <Row label="Insurance" value={`${formatMoney(form.annualIns)}/yr`} onPress={() => setEditing({ field: 'insurance' })} />
        </View>

        {extraRows.length > 0 ? (
          <View style={styles.card}>
            {extraRows.map((row, i) => (
              <Row key={row.key} first={i === 0} label={row.label} value={row.value} onPress={() => setEditing(row.edit)} />
            ))}
          </View>
        ) : null}

        <View style={styles.adds}>
          {form.monthlyHoa === 0 ? <Chip label="+ HOA" onPress={() => setEditing({ field: 'hoa' })} /> : null}
          {form.sellerCredit === 0 ? <Chip label="+ Seller credit" onPress={() => setEditing({ field: 'sellerCredit' })} /> : null}
          {form.discountPoints === 0 ? <Chip label="+ Points" onPress={() => setEditing({ field: 'points' })} /> : null}
          {form.assistance.length < 2 ? <Chip label="+ DPA" onPress={() => setEditing({ field: 'programs' })} /> : null}
        </View>

        {result.notes.length > 0 ? (
          <View style={styles.notes}>
            {result.notes.map((note) => (
              <Text key={note} style={styles.noteText}>{note}</Text>
            ))}
          </View>
        ) : null}

        <View style={styles.card}>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Buyer pays seller transfer tax</Text>
            <Switch
              value={form.buyerPaysSellerTransfer}
              onValueChange={(buyerPaysSellerTransfer) => setForm({ ...form, buyerPaysSellerTransfer })}
              accessibilityLabel="Buyer pays seller transfer tax"
            />
          </View>
        </View>

        <TouchableOpacity onPress={reset} style={styles.reset} accessibilityRole="button">
          <Text style={styles.resetText}>Reset</Text>
        </TouchableOpacity>
        <Text style={styles.disclaimer}>Estimate only, not a Loan Estimate or a commitment to lend.</Text>
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton ghost label="Copy" onPress={copy} flex={0.6} />
        <PrimaryButton label="Text to borrower" onPress={text} />
      </View>

      {editing ? (
        <EditSheet
          editing={editing}
          form={form}
          result={result}
          todaysRate={todaysRate}
          onChange={setForm}
          onEdit={setEditing}
        />
      ) : null}
      {showBreakdown ? (
        <Breakdown form={form} result={result} onClose={() => setShowBreakdown(false)} onCopy={copy} onText={text} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { backgroundColor: INK, paddingTop: screenTop(60, 16), paddingHorizontal: 18, paddingBottom: 12 },
  totals: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  payment: { flexShrink: 1 },
  cash: { flexShrink: 1, alignItems: 'flex-end' },
  totalLabel: { fontSize: 12, color: '#B6C2D6' },
  paymentValue: { fontSize: 38, fontWeight: '800', color: '#FFFFFF', letterSpacing: -1 },
  cashValue: { fontSize: 24, fontWeight: '700', color: '#FFFFFF', marginBottom: 5 },
  parts: { fontSize: 12, color: '#CBD5E1', marginTop: 4 },
  headerFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 },
  link: { fontSize: 13, fontWeight: '700', color: '#93C5FD' },
  scroll: { flex: 1 },
  content: { padding: 14, gap: 10 },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 16, overflow: 'hidden' },
  field: { paddingHorizontal: 14, paddingVertical: 9 },
  fieldBorder: { borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  fieldLabel: { fontSize: 12, color: MUTED },
  fieldValue: { fontSize: 26, fontWeight: '800', color: INK },
  downLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  downOther: { fontSize: 15, color: MUTED },
  shortcuts: { flexDirection: 'row', gap: 6, marginTop: 6 },
  adds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  notes: { backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 12, padding: 12, gap: 6 },
  noteText: { fontSize: 13, lineHeight: 18, color: '#1E3A8A' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, minHeight: 50, gap: 10 },
  switchLabel: { fontSize: 15, color: MUTED, flex: 1 },
  reset: { alignSelf: 'center', minHeight: 36, justifyContent: 'center', paddingHorizontal: 20 },
  resetText: { fontSize: 14, fontWeight: '600', color: BLUE },
  disclaimer: { fontSize: 11, color: MUTED, textAlign: 'center' },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: LINE },
});
