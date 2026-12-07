// One bottom sheet whose contents follow what is being edited, so "Next" can move
// between fields without closing and reopening a modal.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text, TextInput } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { FLORIDA_COUNTIES } from '../../utils/floridaCounties';
import { NumberPad, type PadUnit } from './NumberPad';
import {
  BROWARD_CITIES, CREDIT_BANDS, MIN_DOWN, VA_USAGE_LABEL, termsFor, amountOptions, clampDown, downDollars,
  downPercent, formatMoney, formatNumber, programsForCounty, withCounty, withState, yearlyTax, TAX_ESTIMATE_PCT,
  type Assistance, type CalculatorForm, type CalculatorResult, type ProgramName, type VaUsage,
} from './model';
import { US_STATES, quotesEnabled, shortCountyName, stateCostNote, stateName, toQuoteCounty } from './places';
import { fetchCounties, loadTownships } from './quoteApi';
import { BLUE, Chip, INK, MUTED, PrimaryButton, Segmented, Sheet } from './ui';

export type Editing =
  | { field: 'price' | 'down' | 'rate' | 'tax' | 'insurance' | 'hoa' | 'sellerCredit' | 'points' }
  | { field: 'loan' | 'state' | 'county' | 'township' | 'va' }
  | { field: 'programs' }
  | { field: 'program'; index: number }
  | { field: 'custom'; index: number; part: 'amount' | 'monthlyPayment' | 'minContributionPct' };

type Props = {
  editing: Editing;
  form: CalculatorForm;
  result: CalculatorResult;
  /** Today's rate for the loan type, used when no custom rate is set. */
  todaysRate: number;
  onChange: (form: CalculatorForm) => void;
  onEdit: (editing: Editing | null) => void;
  /** Called with the form once a county is picked, so the screen can ask for a township next. */
  onCountyPicked?: (form: CalculatorForm) => void;
};

const NEXT = { price: 'down', down: 'rate', rate: 'tax', tax: 'insurance' } as const;
const NEXT_LABEL = { price: 'Next: Down', down: 'Next: Rate', rate: 'Next: Taxes', tax: 'Next: Insurance' } as const;

export function EditSheet({ editing, form, result, todaysRate, onChange, onEdit, onCountyPicked }: Props) {
  const set = (patch: Partial<CalculatorForm>) => onChange({ ...form, ...patch });

  // Leaving the down payment (or the price it depends on) applies the loan type's minimum.
  const leave = (next: Editing | null) => {
    const clamped = clampDown(form);
    if (clamped !== form) onChange(clamped);
    onEdit(next);
  };
  const close = () => leave(null);

  const pad = (title: string, props: {
    value: number;
    unit: PadUnit;
    decimals: number;
    onValue: (value: number) => void;
    hint?: string;
    max?: number;
    padKey?: string;
  }, extra?: React.ReactNode) => {
    const next = editing.field in NEXT ? NEXT[editing.field as keyof typeof NEXT] : null;
    return (
      <Sheet
        title={title}
        action={next ? NEXT_LABEL[editing.field as keyof typeof NEXT] : 'Done'}
        onAction={next ? () => leave({ field: next }) : close}
        onClose={close}
      >
        <NumberPad
          key={props.padKey ?? editing.field}
          value={props.value}
          unit={props.unit}
          decimals={props.decimals}
          hint={props.hint}
          max={props.max}
          onChange={props.onValue}
        >
          {extra}
        </NumberPad>
        {next ? <View style={styles.done}><PrimaryButton label="Done" onPress={close} flex={0} /></View> : null}
      </Sheet>
    );
  };

  switch (editing.field) {
    case 'price':
      return pad('Purchase price', { value: form.price, unit: 'dollar', decimals: 0, onValue: (price) => set({ price }) });

    case 'down': {
      const percent = form.downMode === 'percent';
      const min = MIN_DOWN[form.loanType];
      const shortcuts = Array.from(new Set([min, 5, 10, 20, 25])).filter((value) => value >= min);
      return pad(
        'Down payment',
        {
          value: form.downValue,
          unit: percent ? 'percent' : 'dollar',
          decimals: percent ? 3 : 0,
          padKey: `down-${form.downMode}`,
          max: percent ? 100 : undefined,
          onValue: (downValue) => set({ downValue }),
          hint: `${percent ? formatMoney(downDollars(form)) : `${formatNumber(downPercent(form))}%`} down · minimum ${min}%`,
        },
        <View style={styles.extra}>
          <View style={styles.toggle}>
            <Segmented
              options={[{ value: 'percent', label: 'Percent' }, { value: 'dollar', label: 'Dollars' }]}
              value={form.downMode}
              onChange={(downMode) => {
                if (downMode === form.downMode) return;
                set({
                  downMode,
                  downValue: downMode === 'dollar'
                    ? Math.round(downDollars(form))
                    : Math.round(downPercent(form) * 1000) / 1000,
                });
              }}
            />
          </View>
          <View style={styles.chipRow}>
            {shortcuts.map((value) => (
              <Chip
                key={value}
                grow
                label={`${value}%`}
                on={percent && form.downValue === value}
                onPress={() => set({ downMode: 'percent', downValue: value })}
              />
            ))}
          </View>
        </View>,
      );
    }

    case 'rate':
      return pad(
        'Interest rate',
        {
          value: form.customRate ?? todaysRate,
          unit: 'percent',
          decimals: 3,
          max: 25,
          onValue: (rate) => set({ customRate: rate > 0 ? rate : null }),
          hint: form.customRate == null ? "Today's rate" : `Your rate · today's is ${formatNumber(todaysRate)}%`,
        },
        <View style={[styles.chipRow, styles.extra, styles.centered]}>
          <Chip label="Use today's rate" on={form.customRate == null} onPress={() => set({ customRate: null })} />
        </View>,
      );

    case 'tax':
      return pad(
        'Property tax per year',
        {
          value: yearlyTax(form),
          unit: 'dollar',
          decimals: 0,
          onValue: (annualTax) => set({ annualTax }),
          hint: `${formatMoney(yearlyTax(form) / 12)} a month${form.annualTax == null ? ` · estimated at ${TAX_ESTIMATE_PCT}% of price` : ''}`,
        },
        <View style={[styles.chipRow, styles.extra, styles.centered]}>
          <Chip label="Use estimate" on={form.annualTax == null} onPress={() => set({ annualTax: null })} />
        </View>,
      );

    case 'insurance':
      return pad('Insurance per year', {
        value: form.annualIns, unit: 'dollar', decimals: 0, onValue: (annualIns) => set({ annualIns }),
        hint: `${formatMoney(form.annualIns / 12)} a month`,
      });

    case 'hoa':
      return pad('HOA per month', {
        value: form.monthlyHoa, unit: 'dollar', decimals: 0, onValue: (monthlyHoa) => set({ monthlyHoa }),
      });

    case 'sellerCredit': {
      const percent = form.sellerCreditType === 'percentage';
      return pad(
        'Seller credit',
        {
          value: form.sellerCredit,
          unit: percent ? 'percent' : 'dollar',
          decimals: percent ? 3 : 0,
          max: percent ? 10 : undefined,
          padKey: `credit-${form.sellerCreditType}`,
          onValue: (sellerCredit) => set({ sellerCredit }),
          hint: percent ? `${formatMoney((form.price * form.sellerCredit) / 100)} · up to 10%` : undefined,
        },
        <View style={[styles.toggle, styles.extra]}>
          <Segmented
            options={[{ value: 'percentage', label: 'Percent' }, { value: 'dollar', label: 'Dollars' }]}
            value={form.sellerCreditType}
            onChange={(sellerCreditType) => {
              if (sellerCreditType !== form.sellerCreditType) set({ sellerCreditType, sellerCredit: 0 });
            }}
          />
        </View>,
      );
    }

    case 'points':
      return pad('Discount points', {
        value: form.discountPoints, unit: 'percent', decimals: 3, max: 10,
        onValue: (discountPoints) => set({ discountPoints }),
        hint: `${formatMoney(result.closingCosts.discountPointsAmount)} paid at closing`,
      });

    case 'loan':
      return (
        <Sheet title="Term and credit score" onClose={close}>
          <Text style={styles.group}>TERM</Text>
          <View style={styles.chipRow}>
            {termsFor(form.loanType).map((term) => (
              <Chip key={term} grow label={`${term} years`} on={form.termYears === term} onPress={() => set({ termYears: term })} />
            ))}
          </View>
          <Text style={styles.group}>CREDIT SCORE</Text>
          <View style={styles.chipWrap}>
            {CREDIT_BANDS.map((band) => (
              <Chip key={band} label={band} on={form.creditBand === band} onPress={() => set({ creditBand: band })} />
            ))}
          </View>
        </Sheet>
      );

    case 'state':
      return (
        <Sheet title="State" onClose={close}>
          <PlaceList
            key="state"
            placeholder="Search states"
            items={US_STATES.map((state) => ({
              value: state.code,
              label: state.name,
              detail: stateCostNote(state.code, quotesEnabled()).text,
            }))}
            selected={form.state}
            onPick={(state) => {
              const next = withState(form, state);
              onChange(next);
              // A new state has no county yet, so the county list comes next.
              onEdit(next.county ? null : { field: 'county' });
            }}
          />
          <Text style={styles.note}>The label says how title and government charges are worked out for that state.</Text>
        </Sheet>
      );

    case 'county':
      return (
        <Sheet title={`County in ${stateName(form.state)}`} onClose={close}>
          <PlaceList
            key={`county-${form.state}`}
            placeholder="Search counties"
            load={form.state === 'FL' ? undefined : () => fetchCounties(form.state)}
            items={form.state === 'FL' ? FLORIDA_COUNTIES.map((county) => ({ value: county, label: county })) : undefined}
            label={shortCountyName}
            selected={form.county}
            onPick={(county) => {
              const next = withCounty(form, county);
              onChange(next);
              onEdit(null);
              onCountyPicked?.(next);
            }}
          />
        </Sheet>
      );

    case 'township':
      return (
        <Sheet title="City or township" onClose={close}>
          <PlaceList
            key={`township-${form.state}-${form.county}`}
            placeholder="Search cities and townships"
            load={async () => {
              const list = await loadTownships(form.state, toQuoteCounty(form.county));
              if (!list) throw new Error('The list is not available right now. Try again.');
              return list;
            }}
            selected={form.township ?? ''}
            onPick={(township) => {
              set({ township });
              onEdit(null);
            }}
          />
          <Text style={styles.note}>Local transfer taxes in this county depend on the city or township.</Text>
        </Sheet>
      );

    case 'va':
      return (
        <Sheet title="VA loan use" onClose={close}>
          {(Object.keys(VA_USAGE_LABEL) as VaUsage[]).map((usage) => (
            <Choice
              key={usage}
              label={VA_USAGE_LABEL[usage]}
              on={form.vaUsage === usage}
              onPress={() => {
                set({ vaUsage: usage });
                onEdit(null);
              }}
            />
          ))}
        </Sheet>
      );

    case 'programs': {
      const taken = form.assistance.map((item) => item.program);
      const add = (program: ProgramName) => {
        const index = form.assistance.length;
        set({ assistance: [...form.assistance, { program, option: 0 }] });
        const choices = amountOptions(program, result.baseLoan, form.price).length;
        // Nothing to choose when the program has exactly one amount.
        onEdit(choices === 1 ? null : { field: 'program', index });
      };
      return (
        <Sheet title="Down payment assistance" action="Cancel" onClose={close}>
          <ScrollView style={styles.list}>
            {programsForCounty(form.county, form.state).filter((program) => !taken.includes(program)).map((program) => (
              <Choice key={program} label={program} onPress={() => add(program)} />
            ))}
          </ScrollView>
          <Text style={styles.note}>
            {form.state === 'FL'
              ? `Programs shown for ${form.county} County. Confirm the buyer qualifies.`
              : `The listed programs are Florida's. In ${stateName(form.state)}, enter the assistance amount yourself.`}
          </Text>
        </Sheet>
      );
    }

    case 'program': {
      const item = form.assistance[editing.index];
      if (!item) return null;
      const update = (patch: Partial<Assistance>) =>
        set({ assistance: form.assistance.map((entry, i) => (i === editing.index ? { ...entry, ...patch } : entry)) });
      const options = amountOptions(item.program, result.baseLoan, form.price);
      const custom = item.program === 'Custom DPA Amount';
      const openCustom = (part: 'amount' | 'monthlyPayment' | 'minContributionPct') =>
        onEdit({ field: 'custom', index: editing.index, part });
      return (
        <Sheet title={item.program} onClose={close}>
          <ScrollView style={styles.list}>
            {item.program === 'Broward County HPA'
              ? BROWARD_CITIES.map(({ city, amount }) => (
                  <Choice key={city} label={city} detail={formatMoney(amount)} on={item.city === city} onPress={() => update({ city })} />
                ))
              : custom
                ? (
                  <>
                    <Choice label="Amount" detail={formatMoney(item.amount ?? 0)} onPress={() => openCustom('amount')} />
                    <Choice label="Monthly payment" detail={formatMoney(item.monthlyPayment ?? 0)} onPress={() => openCustom('monthlyPayment')} />
                    <Choice label="Minimum from the buyer" detail={`${formatNumber(item.minContributionPct ?? 0)}%`} onPress={() => openCustom('minContributionPct')} />
                  </>
                )
                : options.map((option, i) => (
                    <Choice
                      key={option.label}
                      label={option.label}
                      on={options.length === 1 || item.option === i}
                      onPress={() => update({ option: i })}
                    />
                  ))}
          </ScrollView>
          <TouchableOpacity
            style={styles.remove}
            onPress={() => {
              set({ assistance: form.assistance.filter((_, i) => i !== editing.index) });
              onEdit(null);
            }}
            accessibilityRole="button"
          >
            <Text style={styles.removeText}>Remove this program</Text>
          </TouchableOpacity>
        </Sheet>
      );
    }

    case 'custom': {
      const item = form.assistance[editing.index];
      if (!item) return null;
      const { part, index } = editing;
      const title = part === 'amount' ? 'Assistance amount' : part === 'monthlyPayment' ? 'Assistance payment per month' : 'Minimum from the buyer';
      const percent = part === 'minContributionPct';
      return (
        <Sheet title={title} onAction={() => onEdit({ field: 'program', index })} onClose={close}>
          <NumberPad
            key={part}
            value={item[part] ?? 0}
            unit={percent ? 'percent' : 'dollar'}
            decimals={percent ? 3 : 0}
            max={percent ? 100 : undefined}
            onChange={(value) =>
              set({ assistance: form.assistance.map((entry, i) => (i === index ? { ...entry, [part]: value } : entry)) })
            }
          />
        </Sheet>
      );
    }
  }
}

type Place = { value: string; label: string; detail?: string };

/** A searchable list of places, given outright or loaded from the website. */
function PlaceList({ items, load, label, placeholder, selected, onPick }: {
  items?: Place[];
  load?: () => Promise<string[]>;
  label?: (value: string) => string;
  placeholder: string;
  selected: string;
  onPick: (value: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [loaded, setLoaded] = useState<Place[] | null>(items ?? null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!load) return;
    let active = true;
    setError(null);
    load()
      .then((values) => active && setLoaded(values.map((value) => ({ value, label: label ? label(value) : value }))))
      .catch((failure: Error) => active && setError(failure.message));
    return () => {
      active = false;
    };
    // Loads once per list, and again when Try again is pressed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  if (error) {
    return (
      <View style={styles.placeState}>
        <Text style={styles.note}>{error}</Text>
        <PrimaryButton ghost flex={0} label="Try again" onPress={() => setAttempt(attempt + 1)} />
      </View>
    );
  }
  if (!loaded) {
    return (
      <View style={styles.placeState}>
        <ActivityIndicator color={BLUE} />
      </View>
    );
  }
  const wanted = search.trim().toLowerCase();
  const matches = loaded.filter((item) => item.label.toLowerCase().includes(wanted) || item.value.toLowerCase() === wanted);
  return (
    <>
      <TextInput
        style={styles.search}
        value={search}
        onChangeText={setSearch}
        placeholder={placeholder}
        placeholderTextColor={MUTED}
        autoCorrect={false}
        returnKeyType="done"
      />
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {matches.map((item) => (
          <Choice key={item.value} label={item.label} detail={item.detail} on={selected === item.value} onPress={() => onPick(item.value)} />
        ))}
        {matches.length === 0 ? <Text style={styles.note}>Nothing matches “{search.trim()}”.</Text> : null}
      </ScrollView>
    </>
  );
}

function Choice({ label, detail, on, onPress }: { label: string; detail?: string; on?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      style={[styles.choice, on && styles.choiceOn]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(on) }}
    >
      <Text style={styles.choiceText}>{label}</Text>
      <View style={styles.choiceRight}>
        {detail ? <Text style={styles.choiceDetail}>{detail}</Text> : null}
        {on ? <Ionicons name="checkmark" size={18} color={BLUE} /> : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  done: { marginTop: 10 },
  extra: { marginTop: 10, gap: 8 },
  centered: { justifyContent: 'center' },
  toggle: { width: 200, alignSelf: 'center' },
  chipRow: { flexDirection: 'row', gap: 6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  group: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: MUTED, marginTop: 10, marginBottom: 8 },
  search: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 12, minHeight: 42, fontSize: 16, color: INK, marginBottom: 6 },
  list: { flexGrow: 0, maxHeight: 360 },
  choice: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: 46, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: '#EEF2F7' },
  choiceOn: { backgroundColor: '#EFF6FF' },
  choiceText: { fontSize: 15, fontWeight: '600', color: INK, flexShrink: 1 },
  choiceRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  choiceDetail: { fontSize: 14, color: MUTED },
  note: { fontSize: 12, color: MUTED, marginTop: 8 },
  placeState: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 12 },
  remove: { alignItems: 'center', justifyContent: 'center', minHeight: 44, marginTop: 6 },
  removeText: { fontSize: 15, fontWeight: '600', color: '#DC2626' },
});
