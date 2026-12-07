// A lead's 2nd lien (HELOC or closed-end second): its payment and the cash at closing
// stay at the top; each answer is one line. The math and the saved record are the
// website's (src/features/calculator/secondLien.ts).
import React, { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { TouchableOpacity } from '../components/AppTouchable';
import { Text } from '../components/AppText';
import { EditSheet } from '../features/calculator/EditSheet';
import { DEFAULT_FORM, formatMoney, formatNumber } from '../features/calculator/model';
import { chooseTownship, quotesEnabled, shortCountyName, stateCodeOf, stateName, toQuoteCounty } from '../features/calculator/places';
import { loadTownships } from '../features/calculator/quoteApi';
import { ScenarioFrame, frameStyles } from '../features/calculator/ScenarioFrame';
import {
  LIEN_TERMS, blankSecondLienRecord, buildSecondLienRecord, lienCash, lienFormFromRecord, lienGroups, lienNeedsQuote, lienNotes,
  lienQuoteScenario, lienSections, lienShareText, runSecondLien, secondLienKept, secondLienName, secondLienViewOnlyReasons, type LienForm,
} from '../features/calculator/secondLien';
import { ChoiceSheet, PadSheet, SectionsScreen } from '../features/calculator/SimpleSheets';
import type { LeadScenarioSession } from '../features/calculator/session';
import { Chip, Row, Segmented } from '../features/calculator/ui';
import { useQuotes, type QuoteStatus } from '../features/calculator/useQuotes';
import { copyMessage, textMessage, useSave } from '../features/calculator/useScenarioActions';

type Editing =
  | 'value' | 'amount' | 'firstBalance' | 'firstPayment' | 'rate' | 'maxCltv' | 'tax' | 'insurance' | 'hoa' | 'points'
  | 'term' | 'state' | 'county' | 'township';

const QUOTE_NOTE: Record<QuoteStatus, { text?: string; warn?: boolean }> = {
  off: {},
  loading: { text: 'Getting live taxes and recording fees…' },
  quoted: { text: '✓ Live quote applied to taxes and recording fees.' },
  needs_county: { text: 'Choose the county to get live taxes and recording fees.', warn: true },
  needs_township: { text: 'Choose a city or township to get live taxes and recording fees.', warn: true },
  unavailable: { text: 'Live quote not available. Taxes and recording fees are estimates.', warn: true },
};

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
  // Where the live quote is priced, in a county with more than one area. Not saved.
  const [pickedTownship, setPickedTownship] = useState<string | null>(null);
  const viewOnly = lockedReasons.length > 0;
  const changed = form !== opened || pickedTownship !== null;
  const unquoted = useMemo(() => lienGroups(form, base), [form, base]);
  const state = form.state;
  const outsideFlorida = state !== 'FL';
  // Saved with the built-in tax formulas: a quote is asked for on opening, as for a refinance.
  const savedWithoutTaxes = unquoted.closing.deedTaxOverride == null;
  // Each quote spends a monthly search: none is asked for until what it is priced on changes.
  const wantsQuote = !viewOnly && outsideFlorida && quotesEnabled()
    && lienNeedsQuote(form, opened, !session.existing || savedWithoutTaxes, pickedTownship !== null);
  const scenario = useMemo(
    () => (wantsQuote ? lienQuoteScenario(unquoted, session.lead?.subjectCity, pickedTownship) : null),
    [wantsQuote, unquoted, session, pickedTownship],
  );
  const [quote] = useQuotes([scenario], wantsQuote);
  const costs = quote.outcome?.costs ?? null;
  const run = useMemo(() => runSecondLien(form, base, costs), [form, base, costs]);
  const { result, groups } = run;
  const quoteStatus: QuoteStatus = quote.status === 'quoted' && !run.quote ? 'unavailable' : quote.status;
  const townships = quote.outcome?.townships ?? [];
  const township = quote.outcome?.township ?? pickedTownship;
  const askTownship = wantsQuote && (townships.length > 1 || Boolean(pickedTownship));
  const quotePending = wantsQuote && result.amount > 0 && ['loading', 'needs_county', 'needs_township'].includes(quoteStatus);

  // Where the county has several townships and none can be picked for the user, the
  // list opens straight after the county.
  const latest = useRef({ form, editing, pickedTownship });
  latest.current = { form, editing, pickedTownship };
  const askForTownship = (picked: { state: string; county: string }) => {
    if (!quotesEnabled() || viewOnly || picked.state === 'FL' || !picked.county) return;
    void loadTownships(picked.state, toQuoteCounty(picked.county)).then((list) => {
      if (!list || chooseTownship(list, session.lead?.subjectCity) !== null) return;
      const now = latest.current;
      // Not if the user has moved on to something else in the meantime.
      if (now.editing || now.form.state !== picked.state || now.form.county !== picked.county || now.pickedTownship) return;
      setEditing('township');
    });
  };
  const cash = lienCash(result);
  const notes = lienNotes(run);

  const { saving, run: save } = useSave(async () => {
    const record = buildSecondLienRecord({ form, existing: base, lead: session.lead, quote: costs });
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
      case 'state':
      case 'county':
      case 'township':
        // The purchase calculator's own state, county and township lists.
        return (
          <EditSheet
            editing={{ field: editing }}
            form={{ ...DEFAULT_FORM, state, county: form.county, township: pickedTownship }}
            result={null as never}
            todaysRate={0}
            onChange={(next) => {
              if (next.state !== form.state || next.county !== form.county) {
                set({ state: next.state, county: next.county });
                setPickedTownship(null);
              } else if (next.township !== pickedTownship) {
                setPickedTownship(next.township);
              }
            }}
            onEdit={(next) => setEditing(next?.field === 'county' ? 'county' : null)}
            onCountyPicked={askForTownship}
          />
        );
      default: return null;
    }
  };

  return (
    <ScenarioFrame
      session={session}
      big={{ label: form.interestOnly ? '2nd lien payment, interest only' : '2nd lien payment', value: formatMoney(result.secondLienPayment) }}
      side={{ label: cash.label, value: formatMoney(cash.amount), waiting: quotePending ? (quoteStatus === 'needs_county' ? 'county' : quoteStatus === 'needs_township' ? 'township' : 'quote') : undefined }}
      parts={`With the first mortgage ${formatMoney(result.totalMortgagePayment)}   Housing ${formatMoney(result.totalHousingPayment)}`}
      foot={`Combined ${result.cltv.toFixed(2)}%${result.maxCltv > 0 ? ` of ${formatNumber(result.maxCltv)}% allowed` : ''}`}
      lockedReasons={lockedReasons}
      kept={kept}
      changed={changed}
      saveLabel={
        saving ? 'Saving…' : !(result.amount > 0) ? 'Enter the amount'
          : !quotePending ? 'Save to lead'
            : quoteStatus === 'needs_county' ? 'Choose county' : quoteStatus === 'needs_township' ? 'Choose township' : 'Updating quote…'
      }
      saveDisabled={saving || !(result.amount > 0) || quotePending || (Boolean(session.existing) && !changed && !run.quote)}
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
        <Row first label="State" value={stateName(form.state)} onPress={() => setEditing('state')} />
        <Row
          label="County"
          tag={form.county ? undefined : 'CHOOSE'}
          tagTone="warn"
          value={form.county ? shortCountyName(form.county) : ''}
          onPress={() => setEditing('county')}
        />
        {askTownship ? (
          <Row
            label="City / township"
            tag={township ? undefined : 'CHOOSE'}
            tagTone="warn"
            value={township ?? ''}
            onPress={() => setEditing('township')}
          />
        ) : null}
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

      {QUOTE_NOTE[quoteStatus].text && result.amount > 0 ? (
        <Text style={[frameStyles.quoteNote, QUOTE_NOTE[quoteStatus].warn && frameStyles.quoteNoteWarn]}>{QUOTE_NOTE[quoteStatus].text}</Text>
      ) : null}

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
