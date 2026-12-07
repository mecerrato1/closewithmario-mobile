// The frame around a lead's refinance or 2nd lien: the two totals, the scenario
// switcher, what is kept from the website, and Close and Save. The purchase
// calculator has its own, older copy of this layout.
import React, { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { screenTop } from '../../lib/screenTop';
import { ScenarioList, ScenarioStrip, scenarioTitleOf } from './ScenarioSwitcher';
import { sessionId, type LeadScenarioSession } from './session';
import { INK, LINE, MUTED, PrimaryButton } from './ui';

export function ScenarioFrame({
  session, big, side, parts, foot, lockedReasons, kept, changed, saveLabel, saveDisabled, onSave, onBreakdown, onClose, overlays, children,
}: {
  session: LeadScenarioSession;
  big: { label: string; value: string };
  /** `waiting` says the amount is not final: a live quote is on its way, or a place is still to be chosen. */
  side: { label: string; value: string; waiting?: 'quote' | 'county' | 'township' };
  parts: string;
  foot: string;
  /** Why it cannot be changed here. Empty when it can. */
  lockedReasons: string[];
  kept: string[];
  changed: boolean;
  saveLabel: string;
  saveDisabled: boolean;
  onSave: () => void;
  onBreakdown: () => void;
  onClose: () => void;
  /** Sheets and screens shown over this one. They stay usable when the scenario is view-only. */
  overlays?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [showList, setShowList] = useState(false);
  const viewOnly = lockedReasons.length > 0;

  const leaving = (go: () => void) => {
    if (viewOnly || !changed) return go();
    Alert.alert('Leave without saving?', 'Your changes to this scenario will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: go },
    ]);
  };
  const close = () => leaving(onClose);
  const switchTo = (id: string) => {
    setShowList(false);
    if (!session.onSwitch || id === sessionId(session)) return;
    // The list finishes closing before a question or the next scenario appears.
    setTimeout(() => leaving(() => session.onSwitch?.(id)), 400);
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View style={styles.leadBar}>
          <TouchableOpacity onPress={close} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel="Close">
            <Text style={styles.link}>‹ Close</Text>
          </TouchableOpacity>
          <Text style={styles.leadTitle} numberOfLines={1}>
            {session.onSwitch ? session.leadName : `${session.leadName} · ${scenarioTitleOf(session)}`}
          </Text>
        </View>
        <View style={styles.totals}>
          <View style={styles.payment}>
            <Text style={styles.totalLabel}>{big.label}</Text>
            <Text style={styles.paymentValue} numberOfLines={1} adjustsFontSizeToFit>{big.value}</Text>
          </View>
          <View style={styles.cash}>
            <View style={styles.cashLabel} accessibilityLiveRegion="polite">
              {side.waiting === 'quote' ? <ActivityIndicator size="small" color="#FCD34D" style={styles.cashSpinner} /> : null}
              <Text style={[styles.totalLabel, side.waiting && styles.waitingLabel]}>
                {side.waiting ? `${side.label} · ${side.waiting === 'quote' ? 'updating' : `choose ${side.waiting}`}` : side.label}
              </Text>
            </View>
            <Text
              style={[styles.cashValue, side.waiting && styles.cashValueWaiting]}
              numberOfLines={1}
              adjustsFontSizeToFit
              accessibilityLabel={side.waiting === 'quote' ? `${side.value}, updating with a live quote` : side.waiting ? `${side.value}, not final until you choose the ${side.waiting}` : undefined}
            >
              {side.value}
            </Text>
          </View>
        </View>
        <Text style={styles.parts}>{parts}</Text>
        <View style={styles.headerFoot}>
          <Text style={styles.parts}>{foot}</Text>
          <TouchableOpacity onPress={onBreakdown} hitSlop={{ top: 12, bottom: 12, left: 16, right: 8 }} accessibilityRole="button">
            <Text style={styles.link}>Breakdown ›</Text>
          </TouchableOpacity>
        </View>
      </View>

      {session.onSwitch ? <ScenarioStrip session={session} onPress={() => setShowList(true)} /> : null}
      {viewOnly || kept.length > 0 ? (
        <View style={[styles.note, viewOnly && styles.noteLocked]}>
          <Text style={styles.noteText}>
            {viewOnly ? `View only. ${lockedReasons.join(' ')}` : `Set on the website and kept as is: ${kept.join(', ')}. The totals include them.`}
          </Text>
        </View>
      ) : null}

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {/* A view-only scenario can be read and scrolled, not changed. */}
        <View style={styles.inputs} pointerEvents={viewOnly ? 'none' : 'auto'}>{children}</View>
        <Text style={styles.disclaimer}>Estimate only, not a Loan Estimate or a commitment to lend.</Text>
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton ghost label="Close" onPress={close} flex={viewOnly ? 1 : 0.6} />
        {viewOnly ? null : <PrimaryButton label={saveLabel} onPress={onSave} disabled={saveDisabled} />}
      </View>

      {overlays}
      {showList ? <ScenarioList session={session} onPick={switchTo} onClose={() => setShowList(false)} /> : null}
    </View>
  );
}

/** Styles for the cards and fields inside the frame. */
export const frameStyles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 16, overflow: 'hidden' },
  field: { paddingHorizontal: 14, paddingVertical: 9 },
  fieldBorder: { borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  fieldLabel: { fontSize: 12, color: MUTED },
  fieldValue: { fontSize: 26, fontWeight: '800', color: INK },
  fieldLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 },
  fieldOther: { fontSize: 14, color: MUTED, flexShrink: 1, textAlign: 'right' },
  adds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quoteNote: { fontSize: 12, color: '#64748B', paddingHorizontal: 6, marginTop: -4 },
  quoteNoteWarn: { color: '#92400E' },
  notes: { backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 12, padding: 12, gap: 6 },
  noteText: { fontSize: 13, lineHeight: 18, color: '#1E3A8A' },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { backgroundColor: INK, paddingTop: screenTop(60, 16), paddingHorizontal: 18, paddingBottom: 12 },
  leadBar: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  leadTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: '#FFFFFF', textAlign: 'right' },
  totals: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  payment: { flexShrink: 1 },
  cash: { flexShrink: 1, alignItems: 'flex-end' },
  totalLabel: { fontSize: 12, color: '#B6C2D6' },
  paymentValue: { fontSize: 38, fontWeight: '800', color: '#FFFFFF', letterSpacing: -1 },
  cashValue: { fontSize: 24, fontWeight: '700', color: '#FFFFFF', marginBottom: 5 },
  cashLabel: { flexDirection: 'row', alignItems: 'center' },
  cashSpinner: { transform: [{ scale: 0.7 }], marginRight: 2 },
  waitingLabel: { color: '#FCD34D', fontWeight: '600' },
  cashValueWaiting: { opacity: 0.4 },
  parts: { fontSize: 12, color: '#CBD5E1', marginTop: 4, flexShrink: 1 },
  headerFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 },
  link: { fontSize: 13, fontWeight: '700', color: '#93C5FD' },
  note: { backgroundColor: '#EFF6FF', borderBottomWidth: 1, borderBottomColor: '#BFDBFE', paddingHorizontal: 14, paddingVertical: 9 },
  noteLocked: { backgroundColor: '#FEF3C7', borderBottomColor: '#FCD34D' },
  noteText: { fontSize: 13, lineHeight: 18, color: INK },
  scroll: { flex: 1 },
  content: { padding: 14, gap: 10 },
  inputs: { gap: 10 },
  disclaimer: { fontSize: 11, color: MUTED, textAlign: 'center' },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: LINE },
});
