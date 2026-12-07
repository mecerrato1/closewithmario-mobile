// A lead's refinance: the new payment and the cash at closing stay at the top; each
// answer is one line that opens the number pad or a short list. The math and the
// saved record are the website's (src/features/calculator/refinance.ts).
import React, { useMemo, useState } from 'react';
import { TouchableOpacity } from '../components/AppTouchable';
import { Text } from '../components/AppText';
import { View } from 'react-native';
import { getRateForLoanType } from '../utils/rateService';
import { EditSheet } from '../features/calculator/EditSheet';
import {
  CREDIT_BANDS, DEFAULT_FORM, LOAN_LABEL, TERMS, VA_USAGE_LABEL, formatMoney, formatNumber, type VaUsage,
} from '../features/calculator/model';
import { shortCountyName, stateCodeOf, stateName } from '../features/calculator/places';
import {
  REFI_LOAN_TYPES, REFI_TYPES, REFI_TYPE_LABEL, blankRefinanceRecord, buildRefinanceRecord, refiCash, refiFormFromRecord,
  refiNotes, refiSections, refiShareText, refinanceKept, refinanceName, refinanceViewOnlyReasons, runRefinance, savedRefinance,
  type RefiForm,
} from '../features/calculator/refinance';
import { ScenarioFrame, frameStyles } from '../features/calculator/ScenarioFrame';
import { ChoiceSheet, PadSheet, SectionsScreen } from '../features/calculator/SimpleSheets';
import type { LeadScenarioSession } from '../features/calculator/session';
import { Chip, Row, Segmented, Sheet } from '../features/calculator/ui';
import { copyMessage, textMessage, useRates, useSave } from '../features/calculator/useScenarioActions';

type Editing =
  | 'value' | 'balance' | 'payment' | 'cashOut' | 'custom' | 'rate' | 'tax' | 'insurance' | 'hoa' | 'points'
  | 'type' | 'loan' | 'va' | 'state' | 'county';

const TYPE_DETAIL: Record<(typeof REFI_TYPES)[number], string> = {
  rateAndTerm: 'Pays off the current loan and the costs. No cash out.',
  cashout: 'The most cash this loan type allows.',
  specificAmount: 'You enter the cash wanted. The loan is sized to it.',
  customLoanAmount: 'You enter the new loan amount.',
};

export default function RefinanceScenarioScreen({ session, onClose }: { session: LeadScenarioSession; onClose: () => void }) {
  // The saved record, or the blank one a new refinance starts from.
  const base = useMemo(
    () => session.existing ?? blankRefinanceRecord({ state: stateCodeOf(session.leadState), lead: session.lead }),
    [session],
  );
  const [form, setForm] = useState<RefiForm>(() => refiFormFromRecord(base));
  const [opened] = useState(form);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const { rates, loading } = useRates();
  const set = (patch: Partial<RefiForm>) => setForm((current) => ({ ...current, ...patch }));

  const lockedReasons = useMemo(() => (session.existing ? refinanceViewOnlyReasons(session.existing) : []), [session]);
  const viewOnly = lockedReasons.length > 0;
  const kept = useMemo(() => (session.existing ? refinanceKept(session.existing) : []), [session]);
  const todaysRate = getRateForLoanType(rates, form.loanType);
  const run = useMemo(
    () => (viewOnly ? savedRefinance(base) : runRefinance(form, todaysRate, base)),
    [viewOnly, form, todaysRate, base],
  );
  const { result, groups } = run;
  const rate = groups.loan.interestRate;
  const waitingForRate = !viewOnly && form.customRate == null && loading;
  const changed = form !== opened;
  const cash = refiCash(result);
  const notes = viewOnly ? [] : refiNotes(run, form);
  // A rate-and-term refinance pays off a loan, so it needs one. A cash-out can start from a home owned outright.
  const needsBalance = form.refinanceType === 'rateAndTerm' && !(form.balance > 0);

  const { saving, run: save } = useSave(async () => {
    const record = buildRefinanceRecord({ form, marketRate: todaysRate, existing: base, lead: session.lead });
    await session.onSave(record, session.existing ? undefined : refinanceName(session.lead));
  }, onClose);

  const parts = [
    `${result.interestOnly ? 'Interest' : 'P&I'} ${formatMoney(result.monthlyPI)}`,
    `Tax ${formatMoney(result.monthlyTax)}`,
    `Ins ${formatMoney(result.monthlyIns + result.monthlyFloodIns)}`,
    result.monthlyMI > 0 && `MI ${formatMoney(result.monthlyMI)}`,
    result.monthlyHoa > 0 && `HOA ${formatMoney(result.monthlyHoa)}`,
  ].filter(Boolean).join('   ');
  const close = () => setEditing(null);
  const dollars = (title: string, value: number, key: keyof RefiForm, hint?: string) => (
    <PadSheet title={title} padKey={key} value={value} unit="dollar" hint={hint} onChange={(next) => set({ [key]: next })} onClose={close} />
  );

  const sheet = () => {
    switch (editing) {
      case 'value': return dollars('Home value', form.propertyValue, 'propertyValue');
      case 'balance': return dollars('Current loan balance', form.balance, 'balance', 'What is owed on the loan being paid off');
      case 'payment': return dollars('Current monthly payment', form.currentPayment, 'currentPayment', 'With taxes and insurance, to compare with the new payment');
      case 'cashOut': return dollars('Cash wanted', form.cashOut, 'cashOut', `Up to ${formatMoney(result.maxCashoutAllowed)} before costs`);
      case 'custom': return dollars('New loan amount', groups.loan.customLoanAmount, 'customAmount', 'Before any financed fee');
      case 'hoa': return dollars('HOA per month', form.monthlyHoa, 'monthlyHoa');
      case 'tax':
        return dollars('Property tax per year', groups.property.annualTax, 'annualTax', `${formatMoney(groups.property.annualTax / 12)} a month`);
      case 'insurance':
        return dollars('Insurance per year', groups.property.annualIns, 'annualIns', `${formatMoney(groups.property.annualIns / 12)} a month`);
      case 'rate':
        return (
          <PadSheet
            title="Interest rate" padKey="rate" value={rate} unit="percent" decimals={3} max={25}
            hint={form.customRate == null ? "Today's rate" : `Your rate · today's is ${formatNumber(todaysRate)}%`}
            onChange={(next) => set({ customRate: next > 0 ? next : null })} onClose={close}
          >
            <Chip label="Use today's rate" on={form.customRate == null} onPress={() => set({ customRate: null })} />
          </PadSheet>
        );
      case 'points':
        return (
          <PadSheet
            title="Discount points" padKey="points" value={form.points} unit="percent" decimals={3} max={10}
            hint={`${formatMoney(result.discountPointsAmount)} added to the costs`}
            onChange={(points) => set({ points })} onClose={close}
          />
        );
      case 'type':
        return (
          <ChoiceSheet
            title="Kind of refinance" value={form.refinanceType}
            options={REFI_TYPES.map((value) => ({ value, label: REFI_TYPE_LABEL[value], detail: TYPE_DETAIL[value] }))}
            onPick={(refinanceType) => {
              set({ refinanceType });
              // The amount it needs is asked for next.
              setEditing(refinanceType === 'specificAmount' ? 'cashOut' : refinanceType === 'customLoanAmount' ? 'custom' : null);
            }}
            onClose={close}
          />
        );
      case 'va':
        return (
          <ChoiceSheet
            title="VA loan use" value={form.vaUsage}
            options={(Object.keys(VA_USAGE_LABEL) as VaUsage[]).map((value) => ({ value, label: VA_USAGE_LABEL[value] }))}
            onPick={(vaUsage) => { set({ vaUsage }); close(); }}
            onClose={close}
          />
        );
      case 'loan':
        return (
          <Sheet title="Term and credit" onClose={close}>
            <Segmented
              options={Array.from(new Set([...TERMS, form.termYears])).sort((a, b) => b - a).map((years) => ({ value: String(years), label: `${years} years` }))}
              value={String(form.termYears)}
              onChange={(years) => set({ termYears: Number(years) })}
            />
            <View style={[frameStyles.adds, { marginTop: 12 }]}>
              {CREDIT_BANDS.map((band) => (
                <Chip key={band} label={band} on={form.creditBand === band} onPress={() => set({ creditBand: band })} />
              ))}
            </View>
          </Sheet>
        );
      case 'state':
      case 'county':
        // The purchase calculator's own state and county lists.
        return (
          <EditSheet
            editing={{ field: editing }}
            form={{ ...DEFAULT_FORM, state: form.state, county: form.county }}
            result={null as never}
            todaysRate={todaysRate}
            onChange={(next) => set({ state: next.state, county: next.county })}
            onEdit={(next) => setEditing(next?.field === 'county' ? 'county' : null)}
          />
        );
      default: return null;
    }
  };

  return (
    <ScenarioFrame
      session={session}
      big={{ label: 'New monthly payment', value: formatMoney(result.totalMonthlyPayment) }}
      side={{ label: cash.label, value: formatMoney(cash.amount) }}
      parts={parts}
      foot={`Loan ${formatMoney(result.finalLoanAmount)}   LTV ${Number(result.actualLtv || 0).toFixed(2)}%`}
      lockedReasons={lockedReasons}
      kept={kept}
      changed={changed}
      saveLabel={saving ? 'Saving…' : waitingForRate ? 'Loading rate…' : needsBalance ? 'Enter the balance' : 'Save to lead'}
      saveDisabled={saving || waitingForRate || needsBalance || (Boolean(session.existing) && !changed)}
      onSave={save}
      onBreakdown={() => setShowBreakdown(true)}
      onClose={onClose}
      overlays={(
        <>
          {editing ? sheet() : null}
          {showBreakdown ? (
            <SectionsScreen
              sections={refiSections(run, form)}
              note={form.state === 'FL' ? undefined : `${result.closingCosts.formulaStatusLabel}. ${result.closingCosts.formulaStatusDetail}`}
              onClose={() => setShowBreakdown(false)}
              onCopy={() => copyMessage(refiShareText(run, form))}
              onText={() => textMessage(refiShareText(run, form))}
            />
          ) : null}
        </>
      )}
    >
      <Segmented
        options={REFI_LOAN_TYPES.map((value) => ({ value, label: LOAN_LABEL[value] }))}
        value={form.loanType}
        onChange={(loanType) => set({ loanType })}
      />

      <View style={frameStyles.card}>
        <TouchableOpacity style={frameStyles.field} onPress={() => setEditing('value')} accessibilityRole="button" accessibilityLabel={`Home value, ${formatMoney(form.propertyValue)}`}>
          <Text style={frameStyles.fieldLabel}>Home value</Text>
          <Text style={frameStyles.fieldValue}>{formatMoney(form.propertyValue)}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[frameStyles.field, frameStyles.fieldBorder]} onPress={() => setEditing('balance')} accessibilityRole="button" accessibilityLabel={`Current loan balance, ${formatMoney(form.balance)}`}>
          <Text style={frameStyles.fieldLabel}>Current loan balance</Text>
          <View style={frameStyles.fieldLine}>
            <Text style={frameStyles.fieldValue}>{formatMoney(form.balance)}</Text>
            {form.propertyValue > 0 && form.balance > 0 ? (
              <Text style={frameStyles.fieldOther}>{formatNumber(Math.round(form.balance / form.propertyValue * 1000) / 10)}% of the value</Text>
            ) : null}
          </View>
        </TouchableOpacity>
      </View>

      <View style={frameStyles.card}>
        <Row first label="Kind" value={REFI_TYPE_LABEL[form.refinanceType]} onPress={() => setEditing('type')} />
        {form.refinanceType === 'specificAmount' ? (
          <Row label="Cash wanted" value={formatMoney(form.cashOut)} onPress={() => setEditing('cashOut')} />
        ) : null}
        {form.refinanceType === 'customLoanAmount' ? (
          <Row
            label="New loan amount"
            tag={groups.loan.customLoanInputMode === 'ltv' ? `${formatNumber(groups.loan.customLtv)}% LTV` : undefined}
            value={formatMoney(groups.loan.customLoanAmount)}
            onPress={() => setEditing('custom')}
          />
        ) : null}
        <Row
          label="Rate"
          tag={form.customRate != null || loading ? undefined : rates?.source === 'live' ? 'LIVE' : 'DEFAULT'}
          tagTone={rates?.source === 'live' ? 'good' : 'warn'}
          value={waitingForRate ? 'Loading…' : `${rate.toFixed(3)}%`}
          onPress={() => setEditing('rate')}
        />
        <Row label="Term · Credit" value={`${form.termYears} yr · ${form.creditBand}`} onPress={() => setEditing('loan')} />
        <Row
          label="Current payment"
          tag={form.currentPayment > 0 ? undefined : 'ADD'}
          tagTone="warn"
          value={form.currentPayment > 0 ? `${formatMoney(form.currentPayment)}/mo` : ''}
          onPress={() => setEditing('payment')}
        />
        {form.loanType === 'VA' ? <Row label="VA loan use" value={VA_USAGE_LABEL[form.vaUsage]} onPress={() => setEditing('va')} /> : null}
      </View>

      <View style={frameStyles.card}>
        <Row first label="State" value={stateName(form.state)} onPress={() => setEditing('state')} />
        <Row
          label="County"
          tag={form.county ? undefined : 'CHOOSE'}
          tagTone="warn"
          value={form.county ? shortCountyName(form.county) : ''}
          onPress={() => setEditing('county')}
        />
        <Row
          label="Property tax"
          tag={groups.taxEstimated ? 'EST.' : undefined}
          tagTone="warn"
          value={`${formatMoney(groups.property.annualTax)}/yr`}
          onPress={() => setEditing('tax')}
        />
        <Row
          label="Insurance"
          tag={groups.insEstimated ? 'EST.' : undefined}
          tagTone="warn"
          value={`${formatMoney(groups.property.annualIns)}/yr`}
          onPress={() => setEditing('insurance')}
        />
        {form.monthlyHoa > 0 ? <Row label="HOA" value={`${formatMoney(form.monthlyHoa)}/mo`} onPress={() => setEditing('hoa')} /> : null}
        {form.points !== 0 ? <Row label="Discount points" value={`${formatNumber(form.points)}%`} onPress={() => setEditing('points')} /> : null}
      </View>

      {form.monthlyHoa === 0 || form.points === 0 ? (
        <View style={frameStyles.adds}>
          {form.monthlyHoa === 0 ? <Chip label="+ HOA" onPress={() => setEditing('hoa')} /> : null}
          {form.points === 0 ? <Chip label="+ Points" onPress={() => setEditing('points')} /> : null}
        </View>
      ) : null}

      {notes.length > 0 ? (
        <View style={frameStyles.notes}>
          {notes.map((note) => <Text key={note} style={frameStyles.noteText}>{note}</Text>)}
        </View>
      ) : null}

    </ScenarioFrame>
  );
}
