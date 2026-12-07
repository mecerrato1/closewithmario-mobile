// A lead's 2nd lien (HELOC or closed-end second): its payment and the cash at closing
// stay at the top; each answer is one line. The math and the saved record are the
// website's (src/features/calculator/secondLien.ts).
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { TouchableOpacity } from '../components/AppTouchable';
import { Text } from '../components/AppText';
import { EditSheet } from '../features/calculator/EditSheet';
import { DEFAULT_FORM, formatMoney, formatNumber } from '../features/calculator/model';
import { shortCountyName, stateCodeOf } from '../features/calculator/places';
import { ScenarioFrame, frameStyles } from '../features/calculator/ScenarioFrame';
import {
  LIEN_TERMS, blankSecondLienRecord, buildSecondLienRecord, lienCash, lienFormFromRecord, lienNotes, lienSections,
  lienShareText, runSecondLien, secondLienKept, secondLienName, secondLienViewOnlyReasons, type LienForm,
} from '../features/calculator/secondLien';
import { ChoiceSheet, PadSheet, SectionsScreen } from '../features/calculator/SimpleSheets';
import type { LeadScenarioSession } from '../features/calculator/session';
import { Chip, Row, Segmented } from '../features/calculator/ui';
import { copyMessage, textMessage, useSave } from '../features/calculator/useScenarioActions';

type Editing =
  | 'value' | 'amount' | 'firstBalance' | 'firstPayment' | 'rate' | 'maxCltv' | 'tax' | 'insurance' | 'hoa' | 'points'
  | 'term' | 'county';

export default function SecondLienScenarioScreen({ session, onClose }: { session: LeadScenarioSession; onClose: () => void }) {
  // The saved record, or the blank one a new 2nd lien starts from.
  const base = useMemo(
    () => session.existing ?? blankSecondLienRecord({ state: stateCodeOf(session.leadState), lead: session.lead }),
    [session],
  );
  const [form, setForm] = useState<LienForm>(() => lienFormFromRecord(base));
  const [opened] = useState(form);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const set = (patch: Partial<LienForm>) => setForm((current) => ({ ...current, ...patch }));

  const lockedReasons = useMemo(() => (session.existing ? secondLienViewOnlyReasons(session.existing) : []), [session]);
  const kept = useMemo(() => (session.existing ? secondLienKept(session.existing) : []), [session]);
  const run = useMemo(() => runSecondLien(form, base), [form, base]);
  const { result, groups } = run;
  const changed = form !== opened;
  const cash = lienCash(result);
  const notes = lienNotes(run);

  const { saving, run: save } = useSave(async () => {
    const record = buildSecondLienRecord({ form, existing: base, lead: session.lead });
    await session.onSave(record, session.existing ? undefined : secondLienName(session.lead));
  }, onClose);

  const close = () => setEditing(null);
  const dollars = (title: string, value: number, key: keyof LienForm, hint?: string) => (
    <PadSheet title={title} padKey={key} value={value} unit="dollar" hint={hint} onChange={(next) => set({ [key]: next })} onClose={close} />
  );

  const sheet = () => {
    switch (editing) {
      case 'value': return dollars('Home value', form.propertyValue, 'propertyValue');
      case 'amount':
        return dollars('2nd lien amount', form.amount, 'amount', `Up to ${formatMoney(result.availableSecondLien)} at ${formatNumber(form.maxCltv)}% combined`);
      case 'firstBalance': return dollars('First mortgage balance', form.firstBalance, 'firstBalance');
      case 'firstPayment': return dollars('First mortgage payment', form.firstPayment, 'firstPayment', 'Principal and interest each month');
      case 'hoa': return dollars('HOA per month', form.monthlyHoa, 'monthlyHoa');
      case 'tax':
        return dollars('Property tax per year', groups.property.annualTax, 'annualTax', `${formatMoney(groups.property.annualTax / 12)} a month`);
      case 'insurance':
        return dollars('Insurance per year', groups.property.annualIns, 'annualIns', `${formatMoney(groups.property.annualIns / 12)} a month`);
      case 'rate':
        return (
          <PadSheet title="2nd lien rate" padKey="rate" value={form.rate} unit="percent" decimals={3} max={30} onChange={(rate) => set({ rate })} onClose={close} />
        );
      case 'maxCltv':
        return (
          <PadSheet
            title="Combined loan to value limit" padKey="maxCltv" value={form.maxCltv} unit="percent" decimals={2} max={125}
            hint="Both loans together, as a share of the value. 0 for no limit."
            onChange={(maxCltv) => set({ maxCltv })} onClose={close}
          >
            {[80, 85, 90, 95].map((value) => (
              <Chip key={value} label={`${value}%`} on={form.maxCltv === value} onPress={() => set({ maxCltv: value })} />
            ))}
          </PadSheet>
        );
      case 'points':
        return (
          <PadSheet
            title="Discount points" padKey="points" value={form.points} unit="percent" decimals={3} max={10}
            hint={`${formatMoney(result.closingFees.discountPointsAmount)} added to the costs`}
            onChange={(points) => set({ points })} onClose={close}
          />
        );
      case 'term':
        return (
          <ChoiceSheet
            title="Term" value={form.termYears}
            options={Array.from(new Set([...LIEN_TERMS, form.termYears])).sort((a, b) => b - a).map((value) => ({ value, label: `${value} years` }))}
            onPick={(termYears) => { set({ termYears }); close(); }}
            onClose={close}
          />
        );
      case 'county':
        // The purchase calculator's own Florida county list.
        return (
          <EditSheet
            editing={{ field: 'county' }}
            form={{ ...DEFAULT_FORM, state: 'FL', county: form.county }}
            result={null as never}
            todaysRate={0}
            onChange={(next) => set({ county: next.county })}
            onEdit={() => setEditing(null)}
          />
        );
      default: return null;
    }
  };

  return (
    <ScenarioFrame
      session={session}
      big={{ label: form.interestOnly ? '2nd lien payment, interest only' : '2nd lien payment', value: formatMoney(result.secondLienPayment) }}
      side={{ label: cash.label, value: formatMoney(cash.amount) }}
      parts={`With the first mortgage ${formatMoney(result.totalMortgagePayment)}   Housing ${formatMoney(result.totalHousingPayment)}`}
      foot={`Combined ${result.cltv.toFixed(2)}%${result.maxCltv > 0 ? ` of ${formatNumber(result.maxCltv)}% allowed` : ''}`}
      lockedReasons={lockedReasons}
      kept={kept}
      changed={changed}
      saveLabel={saving ? 'Saving…' : result.amount > 0 ? 'Save to lead' : 'Enter the amount'}
      saveDisabled={saving || !(result.amount > 0) || (Boolean(session.existing) && !changed)}
      onSave={save}
      onBreakdown={() => setShowBreakdown(true)}
      onClose={onClose}
      overlays={(
        <>
          {editing ? sheet() : null}
          {showBreakdown ? (
            <SectionsScreen
              sections={lienSections(run, form)}
              onClose={() => setShowBreakdown(false)}
              onCopy={() => copyMessage(lienShareText(run, form))}
              onText={() => textMessage(lienShareText(run, form))}
            />
          ) : null}
        </>
      )}
    >
      <Segmented
        options={[{ value: 'amortizing', label: 'Principal & interest' }, { value: 'interest_only', label: 'Interest only' }]}
        value={form.interestOnly ? 'interest_only' : 'amortizing'}
        onChange={(type) => set({ interestOnly: type === 'interest_only' })}
      />

      <View style={frameStyles.card}>
        <TouchableOpacity style={frameStyles.field} onPress={() => setEditing('value')} accessibilityRole="button" accessibilityLabel={`Home value, ${formatMoney(form.propertyValue)}`}>
          <Text style={frameStyles.fieldLabel}>Home value</Text>
          <Text style={frameStyles.fieldValue}>{formatMoney(form.propertyValue)}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[frameStyles.field, frameStyles.fieldBorder]} onPress={() => setEditing('amount')} accessibilityRole="button" accessibilityLabel={`2nd lien amount, ${formatMoney(form.amount)}`}>
          <Text style={frameStyles.fieldLabel}>2nd lien amount</Text>
          <View style={frameStyles.fieldLine}>
            <Text style={frameStyles.fieldValue}>{formatMoney(form.amount)}</Text>
            <Text style={frameStyles.fieldOther}>up to {formatMoney(result.availableSecondLien)}</Text>
          </View>
        </TouchableOpacity>
      </View>

      <View style={frameStyles.card}>
        <Row first label="First mortgage balance" value={formatMoney(form.firstBalance)} onPress={() => setEditing('firstBalance')} />
        <Row label="First mortgage payment" value={`${formatMoney(form.firstPayment)}/mo`} onPress={() => setEditing('firstPayment')} />
        <Row label="Rate" value={`${form.rate.toFixed(3)}%`} onPress={() => setEditing('rate')} />
        <Row label="Term" value={`${form.termYears} yr`} onPress={() => setEditing('term')} />
        <Row label="Combined limit" value={form.maxCltv > 0 ? `${formatNumber(form.maxCltv)}%` : 'None'} onPress={() => setEditing('maxCltv')} />
      </View>

      <View style={frameStyles.card}>
        <Row
          first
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
