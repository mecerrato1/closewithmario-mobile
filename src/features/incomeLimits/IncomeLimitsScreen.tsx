// The Income Limits tool: HUD limits and every DPA program's income limit for a
// Florida county and household size, and the HomeReady / Home Possible cap for a
// property. The same tool as the website CRM's; the figures come from its helpers.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { API_BASE_URL } from '../../lib/apiBaseUrl';
import { screenTop } from '../../lib/screenTop';
import type { FinderCatalog } from '../../lib/websiteMortgage/dpa/finder/catalog';
import type { ProgramCapView, ProgramId } from '../../lib/websiteMortgage/dpa/programCaps';
import { Choice } from '../calculator/SimpleSheets';
import { BLUE, Chip, INK, LINE, MUTED, PrimaryButton, Row, Segmented, Sheet } from '../calculator/ui';
import {
  ALL_PROGRAMS, COUNTIES, HOUSEHOLD_SIZES, HUD_SOURCE_URL, HUD_TIERS, NINE_PLUS_NOTE, NOT_AN_APPROVAL,
  countyPicker, dateLabel, findCounty, formatDollars, homePossibleFootnote, householdLabel, hudEffectiveLabel, monthly, noLimitText,
  programPicker, startingHousehold, toolView,
  type County, type HomePossibleResult, type HudState, type PropertyAddress, type ToolRow,
} from './incomeLimits';
import { loadCatalog, loadHomePossible, loadHud, loadProgramCap } from './incomeLimitsApi';

/** What a lead brings when the tool is opened from it. */
export type IncomeLimitsStart = {
  leadName?: string;
  county?: string | null;
  householdSize?: number | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
};

type Mode = 'hud' | 'homepossible';
type Picks = { mode: Mode; county: County | null; householdSize: number; programId: string; address: PropertyAddress };

const blank = (): Picks => ({
  mode: 'hud', county: null, householdSize: startingHousehold(null), programId: '',
  address: { street: '', city: '', state: 'FL', zip: '' },
});

// The tool opened on its own keeps its selections until the app is closed.
let remembered: Picks = blank();

const fromLead = (start: IncomeLimitsStart): Picks => ({
  ...blank(),
  county: findCounty(start.county),
  householdSize: startingHousehold(start.householdSize),
  address: {
    street: start.address?.trim() ?? '',
    city: start.city?.trim() ?? '',
    state: (start.state?.trim() || 'FL').toUpperCase().slice(0, 2),
    zip: start.zip?.trim() ?? '',
  },
});

const open = (url: string) => { Linking.openURL(url).catch(() => undefined); };

export function IncomeLimitsScreen({ start, onClose }: { start?: IncomeLimitsStart; onClose: () => void }) {
  const [picks, setPicks] = useState<Picks>(() => (start ? fromLead(start) : remembered));
  const [sheet, setSheet] = useState<'county' | 'household' | 'program' | null>(null);
  const [catalog, setCatalog] = useState<FinderCatalog | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [hudLoaded, setHudLoaded] = useState<{ geoid: string; state: HudState } | null>(null);
  const [hudAttempt, setHudAttempt] = useState(0);
  const [hudOpen, setHudOpen] = useState(false);
  const [homePossible, setHomePossible] = useState<{ loading?: 'county' | 'address'; error?: string; result?: HomePossibleResult }>({});
  const homePossibleRun = useRef(0);

  const { mode, county, householdSize, programId, address } = picks;
  const change = (next: Partial<Picks>) => setPicks((current) => {
    const merged = { ...current, ...next };
    if (!start) remembered = merged;
    return merged;
  });

  useEffect(() => {
    let active = true;
    loadCatalog()
      .then((next) => active && setCatalog(next))
      .catch(() => active && setCatalogFailed(true));
    return () => { active = false; };
  }, []);

  const geoid = county?.geoid ?? '';
  useEffect(() => {
    if (!geoid) return;
    let active = true;
    setHudLoaded({ geoid, state: { status: 'loading' } });
    loadHud(geoid)
      .then((data) => active && setHudLoaded({ geoid, state: { status: 'ready', data } }))
      .catch((error: Error) => active && setHudLoaded({ geoid, state: { status: 'error', error: error.message } }));
    return () => { active = false; };
  }, [geoid, hudAttempt]);

  // A newly chosen program starts with the county HUD card folded when it does not use it.
  useEffect(() => { setHudOpen(false); }, [programId]);

  // Never another county's numbers: the answer has to be for the county on screen.
  const hud: HudState = !county ? { status: 'idle' } : hudLoaded?.geoid === county.geoid ? hudLoaded.state : { status: 'loading' };
  const view = useMemo(
    () => toolView({ catalog, county, householdSize, hud, programId }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, county, householdSize, hud.status, hud.data, programId],
  );
  const groups = useMemo(() => programPicker(catalog, county), [catalog, county]);
  const programLabel = !programId ? 'Choose'
    : groups.flatMap((group) => group.options).find((option) => option.id === programId)?.label ?? programId;

  const pickCounty = (next: County) => {
    // A new county has its own programs and its own HUD limits.
    change({ county: next, programId: next.geoid === county?.geoid ? programId : '' });
    setHomePossible({});
    setSheet(null);
  };

  const runHomePossible = async (by: 'county' | 'address') => {
    if (by === 'county' && !county) {
      return setHomePossible({ error: 'Choose a Florida county for a county estimate, or enter a property address for exact tract lookup.' });
    }
    if (by === 'address' && (!address.street.trim() || !address.city.trim() || !address.state.trim())) {
      return setHomePossible({ error: 'Enter property street, city, and state for HomeReady/Home Possible.' });
    }
    const run = ++homePossibleRun.current;
    setHomePossible({ loading: by });
    try {
      const result = await loadHomePossible(by === 'county' && county ? { county } : { address });
      if (run === homePossibleRun.current) setHomePossible({ result });
    } catch (error) {
      if (run === homePossibleRun.current) setHomePossible({ error: error instanceof Error ? error.message : 'Failed to load HomeReady/Home Possible limit.' });
    }
  };
  const setAddress = (next: Partial<PropertyAddress>) => {
    homePossibleRun.current += 1;
    change({ address: { ...address, ...next } });
    setHomePossible({});
  };

  const hudCard = () => {
    if (!county) return null;
    if (hud.status === 'loading') {
      return (
        <View style={[styles.card, styles.state]}>
          <ActivityIndicator color={BLUE} />
          <Text style={styles.muted}>Loading HUD limits…</Text>
        </View>
      );
    }
    if (hud.status !== 'ready' || !hud.data) {
      return (
        <View style={[styles.card, styles.state]}>
          <Text style={styles.error}>{hud.error ?? 'HUD income limits are temporarily unavailable.'}</Text>
          <PrimaryButton ghost flex={0} label="Try again" onPress={() => setHudAttempt(hudAttempt + 1)} />
        </View>
      );
    }
    const folded = view.hudCard.mode === 'folded';
    return (
      <>
        {folded ? (
          <TouchableOpacity
            style={[styles.card, styles.fold]}
            onPress={() => setHudOpen(!hudOpen)}
            accessibilityRole="button"
            accessibilityState={{ expanded: hudOpen }}
          >
            <View style={styles.grow}>
              <Text style={styles.foldTitle}>County HUD limits</Text>
              <Text style={styles.muted}>{view.hudCard.notUsedBy}</Text>
            </View>
            <Ionicons name={hudOpen ? 'chevron-up' : 'chevron-down'} size={18} color={MUTED} />
          </TouchableOpacity>
        ) : null}
        {!folded || hudOpen ? (
          <View style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>{hud.data.areaName}</Text>
              <Text style={styles.muted}>FY{hud.data.year} MFI {formatDollars(hud.data.mfi)} · Household size {householdLabel(householdSize)}</Text>
              <Text style={styles.muted}>
                {hudEffectiveLabel(hud.data.year)} · <Text style={styles.link} onPress={() => open(HUD_SOURCE_URL)} accessibilityRole="link">HUD source</Text>
              </Text>
              {view.hudCard.usedBy ? <Text style={styles.usedBy}>{view.hudCard.usedBy}</Text> : null}
            </View>
            {HUD_TIERS.map((tier) => {
              const on = view.hudCard.highlighted.includes(tier);
              const refer = tier === '30' && view.referToHud;
              return (
                <View key={tier} style={[styles.tier, on && styles.tierOn]} accessibilityLabel={`${tier}% AMI, ${refer ? 'refer to HUD' : `${formatDollars(view.tiers[tier])} a year, ${monthly(view.tiers[tier])}`}${on ? ', highlighted' : ''}`}>
                  <Text style={[styles.tierLabel, on && styles.onText]}>{tier}% AMI</Text>
                  <View style={styles.tierRight}>
                    <Text style={[styles.tierAmount, on && styles.onText]}>{refer ? 'Refer to HUD' : formatDollars(view.tiers[tier])}</Text>
                    <Text style={[styles.tierMonthly, on && styles.onSoft]}>{refer ? '9+ ELI' : monthly(view.tiers[tier])}</Text>
                  </View>
                </View>
              );
            })}
            <Text style={[styles.footnote, styles.cardFoot]}>{NINE_PLUS_NOTE}</Text>
          </View>
        ) : null}
      </>
    );
  };

  const programPanel = () => {
    if (!county) return null;
    if (view.showAll) {
      return (
        <>
          <Text style={styles.hint}>Household size {householdLabel(householdSize)} · Tap a program for its notes and sources.</Text>
          {view.groups.map((group) => (
            <View key={group.id}>
              <Text style={styles.groupTitle}>{group.title.toUpperCase()}</Text>
              <View style={styles.card}>
                {group.rows.map((row, index) => (
                  <TouchableOpacity
                    key={row.program.id}
                    style={[styles.programRow, index > 0 && styles.border]}
                    onPress={() => change({ programId: row.program.id })}
                    accessibilityRole="button"
                    accessibilityLabel={`${row.program.label}, ${row.summary}`}
                  >
                    <Text style={styles.programName}>{row.program.label}</Text>
                    <Text style={[styles.programLimit, row.limit.status !== 'amount' && styles.programLimitNone]}>{row.summary}</Text>
                    <Ionicons name="chevron-forward" size={15} color="#CBD5E1" />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ))}
        </>
      );
    }
    if (view.floridaHousing) return <FloridaHousingPanel county={county.name} program={view.floridaHousing} />;
    if (view.selected) return <ProgramPanel row={view.selected} householdSize={householdSize} hud={hud} onRetry={() => setHudAttempt(hudAttempt + 1)} />;
    if (catalogFailed && !catalog) {
      return <Text style={styles.hint}>Local and lender programs are unavailable right now. Florida Housing products still load.</Text>;
    }
    return null;
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <StatusBar style="light" />
        <View style={styles.header}>
          <View style={styles.headBar}>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel="Close">
              <Text style={styles.close}>‹ Close</Text>
            </TouchableOpacity>
            {start?.leadName ? <Text style={styles.lead} numberOfLines={1}>{start.leadName}</Text> : null}
          </View>
          <Text style={styles.title}>Income Limits</Text>
          <Text style={styles.subtitle}>{mode === 'hud' ? 'Florida HUD limits by county' : 'HomeReady/Home Possible by tract or county'}</Text>
        </View>
        <KeyboardAvoidingView style={styles.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <Segmented
              options={[{ value: 'hud', label: 'HUD County' }, { value: 'homepossible', label: 'HomeReady / Possible' }]}
              value={mode}
              onChange={(next) => change({ mode: next })}
            />

            {mode === 'hud' ? (
              <>
                <View style={styles.card}>
                  <Row first label="County" value={county?.name ?? 'Choose'} onPress={() => setSheet('county')} />
                  <Row label="Household size" value={householdLabel(householdSize)} onPress={() => setSheet('household')} />
                  <Row label="DPA program" value={county ? programLabel : 'County required'} onPress={county ? () => setSheet('program') : undefined} />
                </View>
                {!county ? <Text style={styles.hint}>Choose a Florida county to see its income limits.</Text> : null}
                {programPanel()}
                {hudCard()}
                {county ? <Text style={styles.footnote}>{NOT_AN_APPROVAL}</Text> : null}
              </>
            ) : (
              <>
                <View style={styles.card}>
                  <Row first label="County" value={county?.name ?? 'Choose'} onPress={() => setSheet('county')} />
                  <View style={[styles.pad, styles.border]}>
                    <PrimaryButton
                      ghost
                      label={homePossible.loading === 'county' ? 'Estimating…' : 'County estimate'}
                      onPress={() => void runHomePossible('county')}
                      disabled={Boolean(homePossible.loading)}
                    />
                  </View>
                </View>

                <Text style={styles.groupTitle}>EXACT TRACT BY PROPERTY ADDRESS</Text>
                <View style={[styles.card, styles.pad, styles.form]}>
                  <TextInput style={styles.input} value={address.street} onChangeText={(street) => setAddress({ street })} placeholder="Street address" placeholderTextColor={MUTED} autoCorrect={false} autoCapitalize="words" accessibilityLabel="Street address" />
                  <TextInput style={styles.input} value={address.city} onChangeText={(city) => setAddress({ city })} placeholder="City" placeholderTextColor={MUTED} autoCorrect={false} autoCapitalize="words" accessibilityLabel="City" />
                  <View style={styles.inline}>
                    <TextInput style={[styles.input, styles.short]} value={address.state} onChangeText={(state) => setAddress({ state: state.toUpperCase().slice(0, 2) })} placeholder="State" placeholderTextColor={MUTED} autoCorrect={false} autoCapitalize="characters" maxLength={2} accessibilityLabel="State" />
                    <TextInput style={[styles.input, styles.grow]} value={address.zip} onChangeText={(zip) => setAddress({ zip: zip.replace(/[^\d-]/g, '').slice(0, 10) })} placeholder="ZIP (optional)" placeholderTextColor={MUTED} keyboardType="number-pad" accessibilityLabel="ZIP, optional" />
                  </View>
                  <View style={styles.inline}>
                    <PrimaryButton ghost flex={0.5} label="Clear" onPress={() => setAddress({ street: '', city: '', state: 'FL', zip: '' })} />
                    <PrimaryButton
                      label={homePossible.loading === 'address' ? 'Finding tract…' : 'Exact tract limit'}
                      onPress={() => void runHomePossible('address')}
                      disabled={Boolean(homePossible.loading)}
                    />
                  </View>
                </View>

                {homePossible.error ? <Text style={[styles.error, styles.errorBox]}>{homePossible.error}</Text> : null}
                {homePossible.result ? <HomePossibleCard result={homePossible.result} /> : null}
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>

        {sheet === 'county' ? (
          <Sheet title="Florida county" action="Cancel" onClose={() => setSheet(null)}>
            <SearchList
              placeholder="Search counties"
              groups={countyPicker(catalog)}
              selected={county?.geoid ?? ''}
              onPick={(id) => { const next = COUNTIES.find((item) => item.geoid === id); if (next) pickCounty(next); }}
            />
          </Sheet>
        ) : null}
        {sheet === 'household' ? (
          <Sheet title="Household size" onClose={() => setSheet(null)}>
            <View style={styles.chips}>
              {HOUSEHOLD_SIZES.map((size) => (
                <Chip key={size} label={householdLabel(size)} on={householdSize === size} onPress={() => { change({ householdSize: size }); setSheet(null); }} />
              ))}
            </View>
            <Text style={styles.footnote}>Everyone who will live in the home.</Text>
          </Sheet>
        ) : null}
        {sheet === 'program' && county ? (
          <Sheet title={`DPA programs in ${county.name}`} action="Cancel" onClose={() => setSheet(null)}>
            <SearchList
              placeholder="Search programs"
              groups={groups}
              selected={programId}
              onPick={(id) => { change({ programId: id }); setSheet(null); }}
              note={catalogFailed && !catalog ? 'Local and lender programs are unavailable right now. Florida Housing products still load.' : undefined}
            />
          </Sheet>
        ) : null}
      </View>
    </Modal>
  );
}

function SearchList({ groups, selected, placeholder, note, onPick }: {
  groups: { title?: string; options: { id: string; label: string }[] }[];
  selected: string;
  placeholder: string;
  note?: string;
  onPick: (id: string) => void;
}) {
  const [search, setSearch] = useState('');
  const wanted = search.trim().toLowerCase();
  const shown = groups
    .map((group) => ({ ...group, options: group.options.filter((option) => option.label.toLowerCase().includes(wanted)) }))
    .filter((group) => group.options.length > 0);
  return (
    <>
      <TextInput style={styles.search} value={search} onChangeText={setSearch} placeholder={placeholder} placeholderTextColor={MUTED} autoCorrect={false} returnKeyType="done" />
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {shown.map((group) => (
          <View key={group.title ?? 'top'}>
            {group.title ? <Text style={styles.groupTitle}>{group.title.toUpperCase()}</Text> : null}
            {group.options.map((option) => (
              <Choice key={option.id} label={option.label} on={option.id === selected} onPress={() => onPick(option.id)} />
            ))}
          </View>
        ))}
        {shown.length === 0 ? <Text style={styles.hint}>Nothing matches “{search.trim()}”.</Text> : null}
        {note ? <Text style={styles.hint}>{note}</Text> : null}
      </ScrollView>
    </>
  );
}

function ProgramPanel({ row, householdSize, hud, onRetry }: { row: ToolRow; householdSize: number; hud: HudState; onRetry: () => void }) {
  const { program, limit } = row;
  const single = limit.status === 'amount' && limit.amounts.length === 1;
  const sameLabel = program.updatedLabel === program.incomeSource?.label;
  return (
    <View style={[styles.card, styles.pad]}>
      <Text style={styles.cardTitle}>{program.label}</Text>
      {program.incomeText ? <Text style={styles.muted}>{program.incomeText}</Text> : null}
      <Text style={[styles.muted, styles.gapBelow]}>Household size {householdLabel(householdSize)}</Text>

      {limit.status === 'amount' ? limit.amounts.map((amount) => (
        <View key={amount.key} style={[styles.amount, single && styles.tierOn]}>
          <Text style={[styles.amountLabel, single && styles.onSoft]}>{amount.label}</Text>
          <Text style={[styles.amountValue, single && styles.onText]}>{formatDollars(amount.amount)}</Text>
          <Text style={[styles.tierMonthly, single && styles.onSoft]}>{monthly(amount.amount)}</Text>
        </View>
      )) : (
        <View style={styles.none}>
          {limit.status === 'pending' && hud.status === 'loading' ? <ActivityIndicator color={BLUE} /> : null}
          <Text style={styles.muted}>{noLimitText(program, limit, hud.status === 'loading')}</Text>
          {limit.status === 'pending' && hud.status === 'error' ? <PrimaryButton ghost flex={0} label="Try again" onPress={onRetry} /> : null}
        </View>
      )}

      {program.incomeBasis ? <Text style={styles.bullet}>• {program.incomeBasis}</Text> : null}
      {program.incomeNotes?.map((note) => <Text key={note} style={styles.bullet}>• {note}</Text>)}
      <Text style={styles.footnote}>
        {sameLabel ? null : (program.updatedLabel || 'Last updated: date not on file')}
        {program.incomeSource ? (
          <>
            {sameLabel ? null : ' · '}
            <Text style={styles.link} onPress={() => open(program.incomeSource!.url)} accessibilityRole="link">{program.incomeSource.label}</Text>
          </>
        ) : null}
      </Text>
    </View>
  );
}

function FloridaHousingPanel({ county, program }: { county: string; program: ProgramId }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; data?: ProgramCapView; error?: string } | null>(null);
  const key = JSON.stringify([county, program, attempt]);
  const current = loaded?.key === key ? loaded : null;

  useEffect(() => {
    let active = true;
    loadProgramCap(county, program)
      .then((data) => active && setLoaded({ key, data }))
      .catch((error: Error) => active && setLoaded({ key, error: error.message }));
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const data = current?.data;

  return (
    <View style={[styles.card, styles.pad]}>
      <Text style={styles.cardTitle}>Program income limits</Text>

      {current?.error ? (
        <View style={styles.none}>
          <Text style={styles.error}>{current.error}</Text>
          <PrimaryButton ghost flex={0} label="Try again" onPress={() => setAttempt(attempt + 1)} />
        </View>
      ) : !data ? (
        <View style={styles.none}>
          <ActivityIndicator color={BLUE} />
          <Text style={styles.muted}>Loading program limits…</Text>
        </View>
      ) : (
        <>
          <Text style={[styles.cardTitle, styles.gapAbove]}>{data.county} · {data.program}</Text>
          <View style={styles.amount}>
            <Text style={styles.amountTitle}>Limits effective {dateLabel(data.effectiveOn)}</Text>
            <Text style={styles.muted}>For reservations on or after this date.</Text>
          </View>
          <Text style={[styles.muted, styles.gapBelow]}>{data.incomeBasis}</Text>
          {data.groups.map((group) => (
            <View key={group.id}>
              <Text style={styles.groupTitle}>{group.title.toUpperCase()}</Text>
              {group.limits.map((limit) => (
                <View key={limit.key} style={styles.amount}>
                  <Text style={styles.amountLabel}>{limit.label}</Text>
                  {limit.value === null ? <Text style={styles.verify}>Needs verification</Text> : (
                    <View style={styles.capLine}>
                      <Text style={styles.amountValue}>{formatDollars(limit.value)}<Text style={styles.unit}> /yr</Text></Text>
                      <Text style={styles.capMonthly}>{formatDollars(Math.round(limit.value / 12))}<Text style={styles.unit}> /mo</Text></Text>
                    </View>
                  )}
                  {limit.warning ? <Text style={styles.muted}>{limit.warning}</Text> : null}
                </View>
              ))}
            </View>
          ))}
          {data.notes.map((note) => <Text key={note} style={styles.footnote}>{note}</Text>)}
          <Text style={styles.footnote}>
            <Text style={styles.link} onPress={() => open(`${API_BASE_URL}${data.source.snapshotUrl}#page=${data.source.pdfPage}`)} accessibilityRole="link">
              Saved source PDF · guide page {data.source.guidePage}
            </Text>
            {' · '}Guide revised {dateLabel(data.source.revisionDate)} · Verified {dateLabel(data.verifiedOn)}
          </Text>
          <Text style={styles.footnote}>
            <Text style={styles.link} onPress={() => open(data.source.originalUrl)} accessibilityRole="link">Publisher’s guide</Text>
            {' · '}Published program values; HUD estimates do not override these limits.
          </Text>
        </>
      )}
    </View>
  );
}

function HomePossibleCard({ result }: { result: HomePossibleResult }) {
  const half = result.mfi ? result.mfi * 0.5 : null;
  const where = result.countyEstimate ? 'County estimate' : result.tractId ? `Exact tract ${result.tractId}` : 'Exact tract lookup';
  const reference = (label: string, value: number | null) => (
    <View style={[styles.amount, styles.grow]}>
      <Text style={styles.refTag}>REFERENCE ONLY</Text>
      <Text style={styles.amountLabel}>{label}</Text>
      <Text style={styles.refValue}>{formatDollars(value)}</Text>
      <Text style={styles.tierMonthly}>{monthly(value)}</Text>
    </View>
  );
  return (
    <View style={[styles.card, styles.pad]}>
      <Text style={styles.cardTitle}>HomeReady / Home Possible</Text>
      <Text style={[styles.muted, styles.gapBelow]}>{where}{result.countyName ? ` • ${result.countyName}` : ''} · AMI data {result.year}</Text>
      <View style={[styles.amount, styles.tierOn]}>
        <Text style={[styles.refTag, styles.onText]}>ELIGIBILITY CAP</Text>
        <Text style={[styles.amountLabel, styles.onText]}>80% AMI for HomeReady / Home Possible</Text>
        <Text style={[styles.capValue, styles.onText]}>{formatDollars(result.ami80)}</Text>
        <Text style={[styles.tierMonthly, styles.onSoft]}>{monthly(result.ami80)}</Text>
      </View>
      <View style={styles.inline}>
        {reference('50% AMI', half)}
        {reference('100% AMI', result.mfi)}
      </View>
      <Text style={styles.footnote}>
        HomeReady/Home Possible eligibility uses the 80% AMI cap. The 50% and 100% AMI amounts are shown for reference; 50% is half the area median income.
      </Text>
      <Text style={styles.footnote}>{homePossibleFootnote(result)}</Text>
    </View>
  );
}

const GREEN = '#047857';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC' },
  grow: { flex: 1 },
  header: { backgroundColor: INK, paddingTop: screenTop(60, 16), paddingHorizontal: 18, paddingBottom: 14 },
  headBar: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  close: { fontSize: 13, fontWeight: '700', color: '#93C5FD' },
  lead: { flex: 1, fontSize: 14, fontWeight: '700', color: '#FFFFFF', textAlign: 'right' },
  title: { fontSize: 24, fontWeight: '800', color: '#FFFFFF' },
  subtitle: { fontSize: 13, color: '#CBD5E1', marginTop: 2 },
  body: { padding: 14, gap: 12, paddingBottom: 40 },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 16, overflow: 'hidden' },
  pad: { padding: 14 },
  form: { gap: 10 },
  border: { borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  state: { minHeight: 110, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 14 },
  cardHead: { padding: 14, paddingBottom: 10, gap: 2 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: INK },
  muted: { fontSize: 12, color: MUTED },
  hint: { fontSize: 12, color: MUTED, paddingHorizontal: 6 },
  footnote: { fontSize: 11, color: MUTED, paddingHorizontal: 6, marginTop: 8 },
  cardFoot: { paddingHorizontal: 14, paddingBottom: 12, marginTop: 10 },
  bullet: { fontSize: 12, color: MUTED, marginTop: 6 },
  link: { color: BLUE, fontWeight: '600' },
  error: { fontSize: 13, color: '#B91C1C', textAlign: 'center' },
  errorBox: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', borderRadius: 12, padding: 12, overflow: 'hidden' },
  usedBy: { fontSize: 12, fontWeight: '700', color: GREEN, marginTop: 6 },
  tier: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, minHeight: 50, borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  tierOn: { backgroundColor: GREEN, borderColor: GREEN },
  tierLabel: { fontSize: 15, fontWeight: '600', color: MUTED },
  tierRight: { alignItems: 'flex-end' },
  tierAmount: { fontSize: 16, fontWeight: '700', color: INK },
  tierMonthly: { fontSize: 12, color: MUTED },
  onText: { color: '#FFFFFF' },
  onSoft: { color: '#D1FAE5' },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 56 },
  foldTitle: { fontSize: 15, fontWeight: '700', color: '#334155' },
  groupTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: MUTED, marginTop: 6, marginBottom: 6, paddingHorizontal: 6 },
  programRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, minHeight: 48, paddingVertical: 8 },
  programName: { flex: 1, fontSize: 15, fontWeight: '600', color: INK },
  programLimit: { fontSize: 14, fontWeight: '700', color: INK, textAlign: 'right', flexShrink: 1, maxWidth: '52%' },
  programLimitNone: { fontSize: 12, fontWeight: '500', color: MUTED },
  amount: { borderWidth: 1, borderColor: LINE, backgroundColor: '#F8FAFC', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginTop: 8 },
  amountTitle: { fontSize: 14, fontWeight: '700', color: INK },
  amountLabel: { fontSize: 12, fontWeight: '600', color: MUTED },
  amountValue: { fontSize: 20, fontWeight: '800', color: INK, marginTop: 2 },
  capValue: { fontSize: 26, fontWeight: '800', marginTop: 2 },
  capLine: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  capMonthly: { fontSize: 15, fontWeight: '600', color: GREEN },
  unit: { fontSize: 12, fontWeight: '400' },
  verify: { fontSize: 14, fontWeight: '700', color: '#92400E', marginTop: 2 },
  refTag: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5, color: MUTED },
  refValue: { fontSize: 18, fontWeight: '700', color: '#334155', marginTop: 2 },
  none: { borderWidth: 1, borderStyle: 'dashed', borderColor: '#CBD5E1', borderRadius: 12, padding: 12, marginTop: 8, gap: 10, alignItems: 'center' },
  gapBelow: { marginBottom: 2 },
  gapAbove: { marginTop: 12 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 12, minHeight: 44, fontSize: 16, color: INK, backgroundColor: '#FFFFFF' },
  short: { width: 76 },
  search: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 12, minHeight: 42, fontSize: 16, color: INK, marginBottom: 6 },
  list: { flexGrow: 0, maxHeight: 380 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 6 },
});
