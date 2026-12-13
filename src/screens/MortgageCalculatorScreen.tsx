// src/screens/MortgageCalculatorScreen.tsx
// Totals stay at the top; each answer is one line that opens a large number pad or
// a short list. The math is the website's Scenario Builder (src/lib/websiteMortgage).
// Up to seven versions of the estimate ("options") are kept on the device and compared.
// Opened from a lead, it edits one of the lead's saved scenarios instead (leadScenario).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Clipboard, Linking, Modal, Platform, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { hapticError, hapticSuccess } from '../lib/haptics';
import { TouchableOpacity } from '../components/AppTouchable';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchRates, getRateForLoanType, type RateData } from '../utils/rateService';
import { screenTop } from '../lib/screenTop';
import { Breakdown } from '../features/calculator/Breakdown';
import { Compare } from '../features/calculator/Compare';
import { EditSheet, type Editing } from '../features/calculator/EditSheet';
import {
  DEFAULT_FORM, LOAN_LABEL, LOAN_TYPES, MIN_DOWN, VA_USAGE_LABEL, downDollars, downPercent, formatMoney, formatNumber,
  runCalculator, withLoanType, withState, yearlyTax, type CalculatorForm,
} from '../features/calculator/model';
import { chooseTownship, floridaStandInNote, quotesEnabled, toQuoteCounty, stateCodeOf, shortCountyName, stateName, type QuoteScenario } from '../features/calculator/places';
import { useQuotes, type QuoteStatus } from '../features/calculator/useQuotes';
import { loadTownships } from '../features/calculator/quoteApi';
import {
  MAX_OPTIONS, OPTIONS_KEY, activeOption, addOption, addQuickOptions, compareText, letterOf, optionLabel,
  readOptionSet, removeOption, setActiveForm, singleOption, type Computed, type OptionSet,
} from '../features/calculator/options';
import {
  buildLeadRecord, floridaHousingRateContextFor, formFromRecord, keptFromWebsite, newLeadRecord, runLeadScenario, savedRateOf,
  roundTripDifferences, savedResult, scenarioNameFor, viewOnlyReasons,
  type SavedRecord,
} from '../features/calculator/leadScenario';
import { activeDpaProgramNames, formatPublicationDate, isCurrentSheet } from '../features/calculator/floridaHousingRate';
import { useFloridaHousingRateCheck } from '../features/calculator/useFloridaHousingRateCheck';
import { dpaProgramLabel } from '../lib/websiteMortgage/lib/dpaProgramLabel';
import {
  NEW_SCENARIO, kindOfNewId, kindOfSession, sessionId, siblingOf, type LeadScenarioSession, type ScenarioKind,
} from '../features/calculator/session';
import { ScenarioList, ScenarioStrip, scenarioTitleOf } from '../features/calculator/ScenarioSwitcher';
import RefinanceScenarioScreen from './RefinanceScenarioScreen';
import SecondLienScenarioScreen from './SecondLienScenarioScreen';
import { SaveToLead } from '../features/calculator/SaveToLead';
import { OpenFromLead } from '../features/calculator/OpenFromLead';
import { IncomeLimitsScreen } from '../features/incomeLimits/IncomeLimitsScreen';
import { leadNameOf } from '../features/calculator/LeadSearchList';
import { saveLeadScenario } from '../features/calculator/leadScenarioApi';
import type { CrmLeadScope, CrmLeadSource } from '../features/leads/crmLeadApi';
import { shareText } from '../features/calculator/shareText';
import { FORM_KEY, LEGACY_KEY } from '../features/calculator/storage';
import { Ionicons } from '@expo/vector-icons';
import { BLUE, Chip, INK, LINE, MUTED, PrimaryButton, Row, Segmented, Sheet } from '../features/calculator/ui';

export { NEW_SCENARIO, type LeadScenarioSession };

interface MortgageCalculatorScreenProps {
  onClose: () => void;
  leadScenario?: LeadScenarioSession;
  /** Lets options built here be saved to a lead. Left out for people who cannot change leads. */
  saveToLead?: {
    scope: CrmLeadScope;
    assistedLoId?: string | null;
    onOpenLead: (id: string, source: CrmLeadSource) => void;
  };
}

/** A new scenario starts in the lead's state when it has one; otherwise in Florida. */
function startingForm(leadState?: string | null): CalculatorForm {
  const code = stateCodeOf(leadState);
  return code ? withState(DEFAULT_FORM, code) : DEFAULT_FORM;
}

/** What is said under the location rows outside Florida. No text means the formula's own note is shown. */
const QUOTE_NOTE: Record<QuoteStatus, { text?: string; warn?: boolean }> = {
  off: {},
  loading: { text: 'Getting a live title and tax quote…' },
  quoted: { text: '✓ Live quote applied to title and transfer taxes.' },
  needs_county: { text: 'Choose the county to get a live quote.', warn: true },
  needs_township: { text: 'Choose a city or township to get a live quote.', warn: true },
  unavailable: { text: 'Live quote not available. Using the built-in estimate.', warn: true },
};

/** A lead's refinance or 2nd lien has its own screen; everything else is the purchase calculator. */
export default function MortgageCalculatorScreen(props: MortgageCalculatorScreenProps) {
  const kind = props.leadScenario ? kindOfSession(props.leadScenario) : 'purchase';
  if (kind === 'refinance') return <RefinanceScenarioScreen session={props.leadScenario!} onClose={props.onClose} />;
  if (kind === 'second_lien') return <SecondLienScenarioScreen session={props.leadScenario!} onClose={props.onClose} />;
  return <PurchaseCalculator {...props} />;
}

function PurchaseCalculator({ onClose, leadScenario, saveToLead }: MortgageCalculatorScreenProps) {
  const [showOptions, setShowOptions] = useState(false);
  const [showSaveToLead, setShowSaveToLead] = useState(false);
  const [showOpenFromLead, setShowOpenFromLead] = useState(false);
  const [showIncomeLimits, setShowIncomeLimits] = useState(false);
  const [showSiblings, setShowSiblings] = useState(false);
  // A lead's saved scenario opened from this tab, edited in its own full screen.
  const [fromLead, setFromLead] = useState<LeadScenarioSession | null>(null);
  const [set, setSet] = useState<OptionSet>(() =>
    singleOption(leadScenario?.existing ? formFromRecord(leadScenario.existing) : startingForm(leadScenario?.leadState)));
  const [opened] = useState(() => activeOption(set).form);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const form = activeOption(set).form;
  const setForm = (next: CalculatorForm) => setSet((current) => setActiveForm(current, next));
  const [rates, setRates] = useState<RateData | null>(null);
  const [loadingRates, setLoadingRates] = useState(true);
  const loaded = useRef(false);

  useEffect(() => {
    let active = true;
    fetchRates()
      .then((data) => active && setRates(data))
      .catch((error) => console.error('Failed to fetch rates:', error))
      .finally(() => active && setLoadingRates(false));
    // A lead's scenario lives on the lead, not in the device's saved options.
    if (leadScenario) return () => { active = false; };
    AsyncStorage.multiGet([OPTIONS_KEY, FORM_KEY, LEGACY_KEY])
      .then(([[, options], [, saved], [, legacy]]) => {
        if (active) setSet(readOptionSet(options, saved, legacy));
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
    if (!loaded.current || leadScenario) return;
    AsyncStorage.setItem(OPTIONS_KEY, JSON.stringify(set)).catch((error) => console.error('Failed to save calculator inputs:', error));
  }, [set]);

  const todaysRate = getRateForLoanType(rates, form.loanType);
  const rate = form.customRate ?? todaysRate;
  const lockedReasons = useMemo(
    () => (leadScenario?.existing ? viewOnlyReasons(leadScenario.existing, 0) : []),
    [leadScenario],
  );
  const viewOnly = lockedReasons.length > 0;
  // In development, say which saved fields keep a scenario view-only (names only, no values).
  useEffect(() => {
    if (__DEV__ && viewOnly && leadScenario?.existing) {
      console.log('[view-only] fields that would change on save:', roundTripDifferences(leadScenario.existing, 0));
    }
  }, [viewOnly, leadScenario]);
  // For a lead: the saved record, or the blank one a new scenario would be saved as.
  // Everything else the record holds is priced into the numbers shown.
  const leadRecord: SavedRecord | null = useMemo(() => {
    if (!leadScenario) return null;
    return leadScenario.existing ?? newLeadRecord({ form, marketRate: todaysRate, lead: leadScenario.lead });
  }, [leadScenario, form, todaysRate]);
  // First without a live quote: this gives the loan amount a quote is priced on, and
  // shows whether a quote saved with the scenario still fits it.
  const plain = useMemo(
    () => set.options.map((option) => {
      const marketRate = getRateForLoanType(rates, option.form.loanType);
      return leadRecord
        ? viewOnly ? savedResult(leadRecord, option.form) : runLeadScenario(option.form, marketRate, leadRecord)
        : runCalculator(option.form, option.form.customRate ?? marketRate);
    }),
    [set.options, rates, leadRecord, viewOnly],
  );
  const savedTownship = (leadScenario?.existing?.scenarioData as any)?.calculatorState?.closingCostTownship || null;
  const quotesOn = quotesEnabled();
  const quoteScenarios: (QuoteScenario | null)[] = set.options.map(({ form: item }, index) => {
    if (viewOnly || item.state === 'FL') return null;
    // The saved quote is still good: nothing new to ask for.
    if (plain[index].closingCosts.formulaStatus === 'quoted' && (item.township ?? null) === savedTownship) return null;
    return {
      state: item.state,
      county: item.county,
      city: leadScenario?.lead?.subjectCity,
      township: item.township,
      loanAmount: plain[index].effectiveLoan,
      salesPrice: item.price,
      loanType: item.loanType,
    };
  });
  const quotes = useQuotes(quoteScenarios, quotesOn);
  // Null keeps a saved quote for another township from being used while a new one loads.
  const quoteFor = (index: number) => (quoteScenarios[index] ? quotes[index].outcome?.costs ?? null : undefined);
  const quoteSignature = quotes.map((quote, index) => `${quoteScenarios[index] ? 1 : 0}${quote.status}${set.options[index]?.form.county ? 1 : 0}${quote.outcome?.costs?.retrievedAt ?? ''}`).join('|');
  const computed: Computed[] = useMemo(
    () => set.options.map((option, index) => {
      const quote = quoteFor(index);
      const missing = option.form.state !== 'FL' && !option.form.county
        ? 'county' as const
        : quotes[index].status === 'needs_township' ? 'township' as const : undefined;
      if (quote === undefined) return { option, form: option.form, result: plain[index], missing };
      const marketRate = getRateForLoanType(rates, option.form.loanType);
      return {
        option,
        form: option.form,
        // The closing costs shown are about to be replaced by the quote.
        updating: quote === null && quotes[index].status === 'loading',
        missing,
        result: leadRecord
          ? runLeadScenario(option.form, marketRate, leadRecord, quote)
          : runCalculator(option.form, option.form.customRate ?? marketRate, undefined, quote),
      };
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plain, quoteSignature],
  );
  const activeIndex = Math.max(0, set.options.findIndex((option) => option.id === activeOption(set).id));
  const kept = useMemo(() => (leadScenario?.existing ? keptFromWebsite(leadScenario.existing) : []), [leadScenario]);
  const changed = form !== opened;
  const waitingForRate = form.customRate == null && loadingRates;

  const save = async () => {
    if (!leadScenario || !leadRecord || saving) return;
    setSaving(true);
    try {
      // The Florida Housing offering and date go with the rate they priced, and only while it is the rate entered.
      const floridaHousingRate = rateCheck.rateSource;
      const record = leadScenario.existing
        ? buildLeadRecord({ form, marketRate: todaysRate, existing: leadScenario.existing, lead: leadScenario.lead, quote: quoteFor(activeIndex), floridaHousingRate })
        : buildLeadRecord({ form, marketRate: todaysRate, existing: leadRecord, lead: leadScenario.lead, quote: quoteFor(activeIndex), floridaHousingRate });
      await leadScenario.onSave(record, scenarioNameFor(form, leadScenario.scenarioName));
      hapticSuccess();
      onClose();
    } catch (error: any) {
      hapticError();
      Alert.alert('Not saved', error?.message || 'The scenario could not be saved. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    if (!leadScenario || viewOnly || !changed) return onClose();
    Alert.alert('Leave without saving?', 'Your changes to this scenario will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: onClose },
    ]);
  };
  const scenarioTitle = leadScenario ? scenarioTitleOf(leadScenario) : '';
  /** Jumps to another of the lead's scenarios, asking first when changes here would be lost. */
  const switchTo = (id: string) => {
    setShowSiblings(false);
    if (!leadScenario?.onSwitch || id === sessionId(leadScenario)) return;
    const go = () => leadScenario.onSwitch?.(id);
    // The list finishes closing before a question or the next scenario appears.
    setTimeout(() => {
      if (viewOnly || !changed) return go();
      Alert.alert('Leave without saving?', 'Your changes to this scenario will be lost.', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: go },
      ]);
    }, 400);
  };
  const result = computed[activeIndex].result;
  const outsideFlorida = form.state !== 'FL';
  const quote = quotes[activeIndex];
  // A quote saved with the scenario counts as applied, like one that just arrived.
  const quoteStatus: QuoteStatus = result.closingCosts.formulaStatus === 'quoted' ? 'quoted' : quote.status;
  const townships = quote.outcome?.townships ?? [];
  const township = quote.outcome?.township ?? form.township;
  const askTownship = outsideFlorida && !viewOnly && (townships.length > 1 || Boolean(form.township));
  const cashToClose = result.closingCosts.cashToClose;
  const updating = Boolean(computed[activeIndex].updating);
  // Nothing is copied, texted or saved with a number that is about to change.
  const anyUpdating = computed.some((item) => item.updating || item.missing);
  const missing = computed[activeIndex].missing;
  // The number on screen is not one to rely on yet.
  const notFinal = updating || Boolean(missing);
  const assisted = result.dpaTotalAmount > 0;
  const several = set.options.length > 1;

  // A saved Florida purchase scenario with a Florida Housing program can have its
  // rate brought up to the latest published one, without leaving the calculator.
  const rateContext = useMemo(
    () => floridaHousingRateContextFor(form, result, leadRecord, leadScenario ? sessionId(leadScenario) : ''),
    [form, result, leadRecord, leadScenario],
  );
  const saved = useMemo(() => savedRateOf(leadScenario?.existing), [leadScenario]);
  const rateCheck = useFloridaHousingRateCheck({
    enabled: Boolean(leadScenario?.existing) && !viewOnly,
    context: rateContext,
    enteredRate: form.customRate,
    savedRate: saved.rate,
    savedRateSource: saved.source,
    // On the form as it is when the rate arrives, so nothing typed meanwhile is lost.
    applyRate: (published) => setSet((current) => setActiveForm(current, { ...activeOption(current).form, customRate: published })),
  });
  const checkingRate = rateCheck.inlineCheck === 'checking';
  // The programs chosen, primary first. A view-only scenario lists what the website saved.
  const dpaNames = viewOnly
    ? activeDpaProgramNames((leadScenario?.existing?.scenarioData as any)?.calculatorState)
    : form.assistance.map((item) => dpaProgramLabel(item.program));
  const scroll = useRef<ScrollView>(null);
  const inputsTop = useRef(0);
  const extrasTop = useRef(0);
  const editDpa = () => {
    // The assistance rows are where each program is changed; with none yet, the list of programs opens.
    if (extraRows.length === 0) return setEditing({ field: 'programs' });
    scroll.current?.scrollTo({ y: Math.max(0, inputsTop.current + extrasTop.current - 8), animated: true });
  };

  // Where the county has several townships and none can be picked for the user, the
  // list opens straight after the county, as the county list does after the state.
  const latest = useRef({ form, editing });
  latest.current = { form, editing };
  const askForTownship = (picked: CalculatorForm) => {
    if (!quotesOn || viewOnly || picked.state === 'FL' || picked.loanType === 'USDA' || !picked.county) return;
    void loadTownships(picked.state, toQuoteCounty(picked.county)).then((list) => {
      if (!list || chooseTownship(list, leadScenario?.lead?.subjectCity) !== null) return;
      const now = latest.current;
      // Not if the user has moved on to something else in the meantime.
      if (now.editing || now.form.state !== picked.state || now.form.county !== picked.county || now.form.township) return;
      setEditing({ field: 'township' });
    });
  };

  const copyMessage = (message: string) => {
    Clipboard.setString(message);
    Alert.alert('Copied', 'Results copied to the clipboard.');
  };
  const copy = () => copyMessage(shareText(form, result));

  const textMessage = async (message: string) => {
    const body = encodeURIComponent(message);
    try {
      await Linking.openURL(Platform.OS === 'ios' ? `sms:&body=${body}` : `sms:?body=${body}`);
    } catch (error) {
      console.log('Error opening SMS:', error);
      Alert.alert('Unable to send', 'Could not open the messaging app.');
    }
  };

  const text = () => textMessage(shareText(form, result));

  const reset = () =>
    Alert.alert(
      several ? `Reset option ${letterOf(activeIndex)}?` : 'Reset the calculator?',
      several ? 'Its inputs go back to their starting values. Your other options stay.' : 'Every input goes back to its starting value.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reset', style: 'destructive', onPress: () => setForm(DEFAULT_FORM) },
      ],
    );

  const remove = () =>
    Alert.alert(`Remove option ${letterOf(activeIndex)}?`, 'Your other options stay.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => setSet((current) => removeOption(current, activeOption(current).id)) },
    ]);

  const quickOptions = (prices: string, rateList: string) => {
    const next = addQuickOptions(set, prices, rateList);
    if (!next.error) setSet(next.set);
    return next.error;
  };

  const min = MIN_DOWN[form.loanType];
  // Never a shortcut below the loan type's minimum (Non-QM starts at 20%).
  const shortcuts = Array.from(new Set([min, 5, 10, 20, 25, 30])).filter((value) => value >= min).slice(0, 4);
  const percent = downPercent(form);

  const parts = [
    `P&I ${formatMoney(result.monthlyPI)}`,
    `Tax ${formatMoney(result.monthlyTax)}`,
    `Ins ${formatMoney(result.monthlyIns)}`,
    result.monthlyMI > 0 && `${form.loanType === 'USDA' ? 'Fee' : 'MI'} ${formatMoney(result.monthlyMI)}`,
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
        {leadScenario ? (
          <View style={styles.leadBar}>
            <TouchableOpacity onPress={close} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel="Close">
              <Text style={styles.link}>‹ Close</Text>
            </TouchableOpacity>
            <Text style={styles.leadTitle} numberOfLines={1}>
              {leadScenario.onSwitch ? leadScenario.leadName : `${leadScenario.leadName} · ${scenarioTitle}`}
            </Text>
          </View>
        ) : (
          <View style={styles.leadBar}>
            <TouchableOpacity
              style={styles.home}
              onPress={onClose}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel="Back to dashboard"
            >
              <Ionicons name="chevron-back" size={16} color="#93C5FD" />
              <Text style={styles.link}>Home</Text>
            </TouchableOpacity>
          </View>
        )}
        <View style={styles.totals}>
          <View style={styles.payment}>
            <Text style={styles.totalLabel}>Monthly payment</Text>
            <Text style={styles.paymentValue} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(result.totalPayment)}</Text>
          </View>
          <View style={styles.cash}>
            <View style={styles.cashLabel} accessibilityLiveRegion="polite">
              {updating ? <ActivityIndicator size="small" color="#FCD34D" style={styles.cashSpinner} /> : null}
              <Text style={[styles.totalLabel, notFinal && styles.updatingLabel]}>
                {missing ? `Cash to close · choose ${missing}` : updating ? 'Cash to close · updating' : 'Cash to close'}
              </Text>
            </View>
            <Text
              style={[styles.cashValue, notFinal && styles.cashValueUpdating]}
              numberOfLines={1}
              adjustsFontSizeToFit
              accessibilityLabel={missing ? `${formatMoney(cashToClose)}, not final until you choose the ${missing}` : updating ? `${formatMoney(cashToClose)}, updating with a live quote` : undefined}
            >
              {formatMoney(cashToClose)}
            </Text>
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

      {leadScenario?.onSwitch ? <ScenarioStrip session={leadScenario} onPress={() => setShowSiblings(true)} /> : null}
      {leadScenario ? (
        viewOnly || kept.length > 0 ? (
          <View style={[styles.leadNote, viewOnly && styles.leadNoteLocked]}>
            {viewOnly ? (
              <Text style={styles.leadNoteText}>View only. {lockedReasons.join(' ')}</Text>
            ) : (
              <Text style={styles.leadNoteText}>
                Set on the website and kept as is: {kept.join(', ')}. The totals include them.
              </Text>
            )}
          </View>
        ) : null
      ) : (
      <View style={styles.strip}>
        <TouchableOpacity
          style={styles.optionPicker}
          onPress={() => setShowOptions(true)}
          accessibilityRole="button"
          accessibilityLabel={`Option ${letterOf(activeIndex)}, ${optionLabel(form)}. ${set.options.length} ${several ? 'options' : 'option'}. Choose or add an option.`}
        >
          <Text style={styles.optionLetter}>{letterOf(activeIndex)}</Text>
          <Text style={styles.optionName} numberOfLines={1}>{optionLabel(form)}</Text>
          <Text style={styles.optionCount}>{several ? `${activeIndex + 1} of ${set.options.length}` : 'Add option'}</Text>
          <Ionicons name="chevron-down" size={16} color={MUTED} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setShowCompare(true)}
          style={styles.compare}
          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel={`Compare ${set.options.length} ${several ? 'options' : 'option'}`}
        >
          <Text style={styles.compareText}>Compare ›</Text>
        </TouchableOpacity>
      </View>
      )}

      <ScrollView ref={scroll} style={styles.scroll} contentContainerStyle={styles.content}>
        {dpaNames.length > 0 ? (
          <View style={styles.dpaSummary} accessibilityLabel={`Down payment assistance: ${dpaNames.join(', then ')}`}>
            <View style={styles.dpaSummaryHead}>
              <Text style={styles.dpaSummaryTitle}>Down payment assistance</Text>
              {viewOnly ? null : (
                <TouchableOpacity onPress={editDpa} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel="Edit DPA">
                  <Text style={styles.dpaSummaryEdit}>Edit DPA</Text>
                </TouchableOpacity>
              )}
            </View>
            {dpaNames.map((name, index) => (
              <Text key={`${index}:${name}`} style={styles.dpaSummaryName} numberOfLines={2}>{name}</Text>
            ))}
          </View>
        ) : null}
        {/* A view-only scenario can be read and scrolled, not changed. */}
        <View style={styles.inputs} pointerEvents={viewOnly ? 'none' : 'auto'} onLayout={(event) => { inputsTop.current = event.nativeEvent.layout.y; }}>
        <Segmented
          options={LOAN_TYPES.map((value) => ({ value, label: LOAN_LABEL[value] }))}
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
          {rateCheck.visible ? (
            <View style={styles.rateCheck} accessibilityLiveRegion="polite">
              <Text style={styles.rateCheckText}>
                {rateCheck.publishedOn ? `Dated ${formatPublicationDate(rateCheck.publishedOn)}` : 'Rate undated'}
              </Text>
              {rateCheck.canCheck && rateCheck.inlineCheck !== 'choose' ? (
                <TouchableOpacity
                  onPress={rateCheck.check}
                  disabled={checkingRate}
                  hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel={checkingRate ? 'Checking Florida Housing rates' : 'Check Florida Housing rates'}
                  accessibilityState={{ disabled: checkingRate, busy: checkingRate }}
                >
                  <Text style={[styles.rateCheckLink, checkingRate && styles.rateCheckBusy]}>{checkingRate ? 'Checking…' : 'Check rates'}</Text>
                </TouchableOpacity>
              ) : null}
              {rateCheck.inlineCheck === 'unavailable' ? <Text style={styles.rateCheckStatus}>Rates unavailable</Text> : null}
              {rateCheck.inlineCheck === 'older' ? <Text style={styles.rateCheckStatus}>Saved rate is newer</Text> : null}
            </View>
          ) : null}
          <Row label="Term · Credit" value={`${form.termYears} yr · ${form.creditBand}`} onPress={() => setEditing({ field: 'loan' })} />
          <Row label="State" value={stateName(form.state)} onPress={() => setEditing({ field: 'state' })} />
          <Row
            label="County"
            tag={form.county ? undefined : 'CHOOSE'}
            tagTone="warn"
            value={form.county ? shortCountyName(form.county) : ''}
            onPress={() => setEditing({ field: 'county' })}
          />
          {askTownship ? (
            <Row
              label="City / township"
              tag={township ? undefined : 'CHOOSE'}
              tagTone="warn"
              value={township ?? ''}
              onPress={() => setEditing({ field: 'township' })}
            />
          ) : null}
          <Row
            label="Property tax"
            tag={form.annualTax == null ? 'EST.' : undefined}
            tagTone="warn"
            value={`${formatMoney(yearlyTax(form))}/yr`}
            onPress={() => setEditing({ field: 'tax' })}
          />
          <Row label="Insurance" value={`${formatMoney(form.annualIns)}/yr`} onPress={() => setEditing({ field: 'insurance' })} />
        </View>

        {outsideFlorida && !viewOnly ? (
          <Text style={[styles.quoteNote, (QUOTE_NOTE[quoteStatus].warn || (quoteStatus === 'off' && result.closingCosts.formulaStatus !== 'reviewed')) && styles.quoteNoteWarn]}>
            {QUOTE_NOTE[quoteStatus].text
            ? `${QUOTE_NOTE[quoteStatus].text}${floridaStandInNote(quoteStatus, form.state)}`
            : `${result.closingCosts.formulaStatusLabel}. ${result.closingCosts.formulaStatusDetail}`}
          </Text>
        ) : null}

        {extraRows.length > 0 ? (
          <View style={styles.card} onLayout={(event) => { extrasTop.current = event.nativeEvent.layout.y; }}>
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
          {form.loanType === 'USDA' ? (
            <View style={[styles.switchRow, styles.switchBorder]}>
              <Text style={styles.switchLabel}>Pay the 1% guarantee fee at closing</Text>
              <Switch
                value={form.usdaFeeCash}
                onValueChange={(usdaFeeCash) => setForm({ ...form, usdaFeeCash })}
                accessibilityLabel="Pay the 1% USDA guarantee fee at closing instead of adding it to the loan"
              />
            </View>
          ) : null}
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Buyer pays seller transfer tax</Text>
            <Switch
              value={form.buyerPaysSellerTransfer}
              onValueChange={(buyerPaysSellerTransfer) => setForm({ ...form, buyerPaysSellerTransfer })}
              accessibilityLabel="Buyer pays seller transfer tax"
            />
          </View>
        </View>

        </View>
        {leadScenario ? null : (
        <View style={styles.resetRow}>
          <TouchableOpacity onPress={reset} style={styles.reset} accessibilityRole="button">
            <Text style={styles.resetText}>{several ? `Reset option ${letterOf(activeIndex)}` : 'Reset'}</Text>
          </TouchableOpacity>
          {several ? (
            <TouchableOpacity onPress={remove} style={styles.reset} accessibilityRole="button">
              <Text style={[styles.resetText, styles.removeText]}>Remove option {letterOf(activeIndex)}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        )}
        <Text style={styles.disclaimer}>Estimate only, not a Loan Estimate or a commitment to lend.</Text>
      </ScrollView>

      {leadScenario ? (
        <View style={styles.footer}>
          <PrimaryButton ghost label="Close" onPress={close} flex={viewOnly ? 1 : 0.6} />
          {viewOnly ? null : (
            <PrimaryButton
              label={saving ? 'Saving…' : waitingForRate ? 'Loading rate…' : missing ? `Choose ${missing}` : updating ? 'Updating quote…' : 'Save to lead'}
              onPress={save}
              disabled={saving || waitingForRate || notFinal || (Boolean(leadScenario.existing) && !changed)}
            />
          )}
        </View>
      ) : (
        <View style={styles.footer}>
          <PrimaryButton ghost label="Copy" onPress={copy} flex={0.6} disabled={notFinal} />
          {saveToLead ? <PrimaryButton ghost label="Save to lead" onPress={() => setShowSaveToLead(true)} flex={0.9} disabled={anyUpdating} /> : null}
          <PrimaryButton label={updating ? 'Updating…' : saveToLead ? 'Text' : 'Text to borrower'} onPress={text} disabled={notFinal} />
        </View>
      )}

      {showOptions ? (
        <Sheet title="Options" onClose={() => setShowOptions(false)}>
          <ScrollView>
            {computed.map((item, index) => {
              const on = index === activeIndex;
              return (
                <TouchableOpacity
                  key={item.option.id}
                  style={styles.optionRow}
                  onPress={() => {
                    setSet({ ...set, activeId: item.option.id });
                    setShowOptions(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Option ${letterOf(index)}, ${optionLabel(item.form)}, ${formatMoney(item.result.totalPayment)} a month, ${formatMoney(item.result.closingCosts.cashToClose)} cash to close`}
                >
                  <Text style={[styles.optionLetter, on && styles.optionLetterOn]}>{letterOf(index)}</Text>
                  <View style={styles.optionRowText}>
                    <Text style={styles.optionRowName} numberOfLines={1}>{optionLabel(item.form)}</Text>
                    <Text style={styles.optionRowNumbers} numberOfLines={1}>
                      {formatMoney(item.result.totalPayment)}/mo · {item.missing ? `choose ${item.missing}` : item.updating ? 'cash to close updating…' : `${formatMoney(item.result.closingCosts.cashToClose)} to close`}
                    </Text>
                  </View>
                  {on ? <Ionicons name="checkmark" size={20} color={BLUE} /> : null}
                </TouchableOpacity>
              );
            })}
            {set.options.length < MAX_OPTIONS ? (
              <TouchableOpacity
                style={styles.optionRow}
                onPress={() => {
                  setSet(addOption(set));
                  setShowOptions(false);
                }}
                accessibilityRole="button"
              >
                <Ionicons name="add-circle-outline" size={22} color={BLUE} />
                <View style={styles.optionRowText}>
                  <Text style={[styles.optionRowName, styles.optionAdd]}>Add option</Text>
                  <Text style={styles.optionRowNumbers}>Starts as a copy of option {letterOf(activeIndex)}</Text>
                </View>
              </TouchableOpacity>
            ) : (
              <Text style={styles.optionFull}>You have all {MAX_OPTIONS} options. Remove one to add another.</Text>
            )}
            {saveToLead ? (
              <TouchableOpacity
                style={styles.optionRow}
                onPress={() => {
                  setShowOptions(false);
                  // One sheet finishes closing before the next opens.
                  setTimeout(() => setShowOpenFromLead(true), 400);
                }}
                accessibilityRole="button"
              >
                <Ionicons name="folder-open-outline" size={22} color={BLUE} />
                <View style={styles.optionRowText}>
                  <Text style={[styles.optionRowName, styles.optionAdd]}>Open from a lead</Text>
                  <Text style={styles.optionRowNumbers}>A scenario saved on one of your leads</Text>
                </View>
              </TouchableOpacity>
            ) : null}
            {/* PROVISIONAL entry point, until the way in is chosen. */}
            <TouchableOpacity
              style={styles.optionRow}
              onPress={() => {
                setShowOptions(false);
                setTimeout(() => setShowIncomeLimits(true), 400);
              }}
              accessibilityRole="button"
            >
              <Ionicons name="cash-outline" size={22} color={BLUE} />
              <View style={styles.optionRowText}>
                <Text style={[styles.optionRowName, styles.optionAdd]}>Income limits</Text>
                <Text style={styles.optionRowNumbers}>HUD and DPA program limits by county</Text>
              </View>
            </TouchableOpacity>
          </ScrollView>
        </Sheet>
      ) : null}
      {showIncomeLimits ? <IncomeLimitsScreen onClose={() => setShowIncomeLimits(false)} /> : null}
      {rateCheck.choices.length > 0 && rateCheck.sheet && !editing ? (
        <Sheet title="Florida Housing rate" action="Cancel" onClose={rateCheck.dismissChoice}>
          <Text style={styles.rateChoiceIntro}>
            {rateCheck.programLabel} · published {formatPublicationDate(rateCheck.sheet.publishedOn)}. More than one offering could apply. Choose the one for this loan.
          </Text>
          <ScrollView>
            {rateCheck.choices.map((choice) => (
              <TouchableOpacity
                key={choice.value}
                style={styles.optionRow}
                disabled={choice.disabled}
                onPress={() => rateCheck.choose(choice.value)}
                accessibilityRole="button"
                accessibilityState={{ disabled: choice.disabled }}
                accessibilityLabel={`${choice.label}, ${choice.rate === null ? 'unavailable' : `${choice.rate.toFixed(3)} percent`}`}
              >
                <View style={styles.optionRowText}>
                  <Text style={[styles.optionRowName, choice.disabled && styles.optionOff]}>{choice.product}</Text>
                  {choice.tiers ? <Text style={styles.optionRowNumbers}>{choice.tiers}</Text> : null}
                </View>
                <Text style={[styles.rateChoiceRate, choice.disabled && styles.optionOff]}>
                  {choice.rate === null ? 'Unavailable' : `${choice.rate.toFixed(3)}%`}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <Text style={styles.rateChoiceNote}>
            {isCurrentSheet(rateCheck.sheet)
              ? 'Confirm the rate in eHPortal before locking.'
              : 'Latest posted rates, for estimates. Confirm the current rate in eHPortal before locking.'}
          </Text>
        </Sheet>
      ) : null}
      {showSiblings && leadScenario ? (
        <ScenarioList session={leadScenario} onPick={switchTo} onClose={() => setShowSiblings(false)} />
      ) : null}
      {showSaveToLead && saveToLead ? (
        <SaveToLead
          scope={saveToLead.scope}
          assistedLoId={saveToLead.assistedLoId}
          options={set.options.map((option) => ({ form: option.form, marketRate: getRateForLoanType(rates, option.form.loanType) }))}
          activeIndex={activeIndex}
          onClose={() => setShowSaveToLead(false)}
          onSaved={(lead, count) => {
            setShowSaveToLead(false);
            Alert.alert('Saved', `${count === 1 ? '1 scenario' : `${count} scenarios`} added to ${lead.name}.`, [
              { text: 'Stay here', style: 'cancel' },
              { text: 'Open lead', onPress: () => saveToLead.onOpenLead(lead.id, lead.source) },
            ]);
          }}
        />
      ) : null}

      {showOpenFromLead && saveToLead ? (
        <OpenFromLead
          scope={saveToLead.scope}
          assistedLoId={saveToLead.assistedLoId}
          onClose={() => setShowOpenFromLead(false)}
          onOpen={(lead, picked, all, newKind) => {
            const field = (value: unknown) => (typeof value === 'string' && value ? value : null);
            setShowOpenFromLead(false);
            const sessionFor = (scenario: typeof picked, kind: ScenarioKind = 'purchase'): LeadScenarioSession => ({
              kind,
              leadName: leadNameOf(lead),
              scenarioName: scenario?.name ?? null,
              existing: scenario
                ? {
                    scenarioData: scenario.scenarioData,
                    borrowerInputs: scenario.borrowerInputs,
                    qualificationState: scenario.qualificationState,
                    resultSnapshot: scenario.resultSnapshot,
                  } as LeadScenarioSession['existing']
                : null,
              lead: { subjectAddress: field(lead.subject_address), subjectCity: field(lead.subject_city), subjectZipcode: field(lead.subject_zipcode) },
              leadState: field((lead as any).subject_state),
              scenarioId: scenario?.id ?? null,
              siblings: all.map(siblingOf),
              onSwitch: (id) => setFromLead(sessionFor(all.find((item) => item.id === id) ?? null, kindOfNewId(id) ?? 'purchase')),
              onSave: async (record, name) => {
                await saveLeadScenario({ leadId: lead.id, source: lead.source, scenarioId: scenario?.id, name, record });
              },
            });
            setTimeout(() => setFromLead(sessionFor(picked, newKind)), 400);
          }}
        />
      ) : null}
      {leadScenario ? null : (
        <Modal visible={fromLead != null} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setFromLead(null)}>
          {fromLead ? (
            <MortgageCalculatorScreen key={sessionId(fromLead)} onClose={() => setFromLead(null)} leadScenario={fromLead} />
          ) : null}
        </Modal>
      )}

      {editing ? (
        <EditSheet
          editing={editing}
          form={form}
          result={result}
          todaysRate={todaysRate}
          onChange={setForm}
          onEdit={setEditing}
          onCountyPicked={askForTownship}
        />
      ) : null}
      {showBreakdown ? (
        <Breakdown form={form} result={result} updating={updating} missing={missing} onClose={() => setShowBreakdown(false)} onCopy={copy} onText={text} />
      ) : null}
      {showCompare ? (
        <Compare
          items={computed}
          activeId={activeOption(set).id}
          typedTax={form.annualTax != null}
          onOpen={(id) => {
            setSet({ ...set, activeId: id });
            setShowCompare(false);
          }}
          onQuickOptions={quickOptions}
          onClose={() => setShowCompare(false)}
          onCopy={() => copyMessage(compareText(computed))}
          onText={() => textMessage(compareText(computed))}
        />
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
  cashValueUpdating: { opacity: 0.4 },
  cashLabel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  cashSpinner: { transform: [{ scale: 0.7 }], marginRight: 2 },
  updatingLabel: { color: '#FCD34D', fontWeight: '600' },
  parts: { fontSize: 12, color: '#CBD5E1', marginTop: 4 },
  headerFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 },
  link: { fontSize: 13, fontWeight: '700', color: '#93C5FD' },
  strip: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: LINE },
  optionPicker: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, minHeight: 48 },
  optionLetter: { width: 26, height: 26, borderRadius: 13, overflow: 'hidden', textAlign: 'center', lineHeight: 26, fontSize: 13, fontWeight: '800', color: INK, backgroundColor: '#E9EEF6' },
  optionLetterOn: { color: '#FFFFFF', backgroundColor: INK },
  optionName: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: INK },
  optionCount: { flex: 1, textAlign: 'right', fontSize: 13, color: MUTED },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, borderBottomWidth: 1, borderBottomColor: '#EEF2F7' },
  optionRowText: { flex: 1 },
  optionRowName: { fontSize: 16, fontWeight: '700', color: INK },
  optionRowNumbers: { fontSize: 13, color: MUTED, marginTop: 1 },
  optionOff: { color: MUTED },
  optionAdd: { color: BLUE },
  optionFull: { fontSize: 13, color: MUTED, textAlign: 'center', paddingVertical: 14 },
  compare: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: LINE },
  compareText: { fontSize: 14, fontWeight: '700', color: BLUE },
  scroll: { flex: 1 },
  content: { padding: 14, gap: 10 },
  inputs: { gap: 10 },
  leadBar: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  home: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  leadTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: '#FFFFFF', textAlign: 'right' },
  leadNote: { backgroundColor: '#EFF6FF', borderBottomWidth: 1, borderBottomColor: '#BFDBFE', paddingHorizontal: 14, paddingVertical: 9 },
  leadNoteLocked: { backgroundColor: '#FEF3C7', borderBottomColor: '#FCD34D' },
  leadNoteText: { fontSize: 13, lineHeight: 18, color: INK },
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
  switchBorder: { borderBottomWidth: 1, borderBottomColor: '#EEF2F7' },
  resetRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  reset: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  removeText: { color: '#B91C1C' },
  resetText: { fontSize: 14, fontWeight: '600', color: BLUE },
  disclaimer: { fontSize: 11, color: MUTED, textAlign: 'center' },
  quoteNote: { fontSize: 12, color: MUTED, paddingHorizontal: 6, marginTop: -4 },
  quoteNoteWarn: { color: '#92400E' },
  rateCheck: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 2, paddingHorizontal: 14, marginTop: -8, paddingBottom: 9 },
  rateCheckText: { fontSize: 12, color: MUTED },
  rateCheckLink: { fontSize: 12, fontWeight: '700', color: BLUE },
  rateCheckBusy: { color: MUTED },
  rateCheckStatus: { fontSize: 12, color: '#92400E' },
  rateChoiceIntro: { fontSize: 13, lineHeight: 18, color: MUTED, marginBottom: 4 },
  rateChoiceRate: { fontSize: 16, fontWeight: '800', color: INK },
  rateChoiceNote: { fontSize: 12, color: MUTED, marginTop: 10 },
  dpaSummary: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, gap: 3 },
  dpaSummaryHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  dpaSummaryTitle: { fontSize: 12, fontWeight: '600', color: MUTED },
  dpaSummaryEdit: { fontSize: 13, fontWeight: '700', color: BLUE },
  dpaSummaryName: { fontSize: 15, fontWeight: '700', color: INK },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: LINE },
});
