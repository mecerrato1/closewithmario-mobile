// Small sheets shared by the refinance and 2nd lien screens: a number pad for one
// figure, a short list to choose from, and the breakdown behind the totals.
import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { screenTop, sheetBottom } from '../../lib/screenTop';
import { NumberPad, type PadUnit } from './NumberPad';
import { formatMoney } from './model';
import { shownLines, type Section, type SectionLine } from './sections';
import { BLUE, INK, LINE, MUTED, PrimaryButton, Sheet } from './ui';

export function PadSheet({ title, value, unit, decimals = 0, hint, max, padKey, onChange, onClose, children }: {
  title: string;
  value: number;
  unit: PadUnit;
  decimals?: number;
  hint?: string;
  max?: number;
  /** Changes when the field does, so typing starts over. */
  padKey: string;
  onChange: (value: number) => void;
  onClose: () => void;
  /** Shortcuts between the number and the keys. */
  children?: React.ReactNode;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <NumberPad key={padKey} value={value} unit={unit} decimals={decimals} hint={hint} max={max} onChange={onChange}>
        {children ? <View style={styles.extra}>{children}</View> : null}
      </NumberPad>
    </Sheet>
  );
}

export function Choice({ label, detail, on, onPress }: { label: string; detail?: string; on?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      style={[styles.choice, on && styles.choiceOn]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(on) }}
    >
      <View style={styles.choiceText}>
        <Text style={styles.choiceLabel}>{label}</Text>
        {detail ? <Text style={styles.choiceDetail}>{detail}</Text> : null}
      </View>
      {on ? <Ionicons name="checkmark" size={18} color={BLUE} /> : null}
    </TouchableOpacity>
  );
}

export function ChoiceSheet<T extends string | number>({ title, options, value, onPick, onClose }: {
  title: string;
  options: { value: T; label: string; detail?: string }[];
  value: T;
  onPick: (value: T) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <ScrollView style={styles.list}>
        {options.map((option) => (
          <Choice key={String(option.value)} label={option.label} detail={option.detail} on={option.value === value} onPress={() => onPick(option.value)} />
        ))}
      </ScrollView>
    </Sheet>
  );
}

/** The detail behind the totals, on its own screen. */
export function SectionsScreen({ sections, note, onClose, onCopy, onText }: {
  sections: Section[];
  note?: string;
  onClose: () => void;
  onCopy: () => void;
  onText: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);

  const amountOf = (line: SectionLine, cents: boolean) =>
    line.text ?? `${line.negative ? '-' : ''}${formatMoney(line.amount ?? 0, cents)}`;

  const row = (line: SectionLine, first: boolean) => {
    const details = line.details ? shownLines(line.details) : [];
    const expanded = open === line.label;
    const body = (
      <>
        <Text style={line.total ? styles.totalLabel : styles.label}>{line.label}</Text>
        <View style={styles.right}>
          <Text style={line.total ? styles.totalValue : styles.value}>{amountOf(line, Boolean(line.total))}</Text>
          {details.length > 0 ? <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={15} color={BLUE} /> : null}
        </View>
      </>
    );
    return (
      <View key={line.label} style={first ? null : styles.border}>
        {details.length > 0 ? (
          <TouchableOpacity style={styles.row} onPress={() => setOpen(expanded ? null : line.label)} accessibilityRole="button" accessibilityState={{ expanded }}>
            {body}
          </TouchableOpacity>
        ) : (
          <View style={styles.row}>{body}</View>
        )}
        {expanded ? details.map((detail) => (
          <View key={detail.label} style={[styles.row, styles.border, styles.indent]}>
            <View style={styles.labelLine}>
              <Text style={styles.label}>{detail.label}</Text>
              {detail.live ? <Text style={styles.live}>LIVE</Text> : null}
            </View>
            <Text style={styles.value}>{amountOf(detail, true)}</Text>
          </View>
        )) : null}
      </View>
    );
  };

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
          {sections.map((section) => (
            <View key={section.title}>
              <Text style={styles.group}>{section.title}</Text>
              <View style={styles.card}>{shownLines(section.lines).map((line, i) => row(line, i === 0))}</View>
            </View>
          ))}
          {note ? <Text style={styles.disclaimer}>{note}</Text> : null}
          <Text style={styles.disclaimer}>
            These results are for comparison and education only. They are not a Loan Estimate under the Truth in Lending
            Act, a pre-qualification or a commitment to lend. Rates, taxes, insurance, mortgage insurance and fees are
            estimates and can change. For an accurate assessment, request an official Loan Estimate from your loan officer.
          </Text>
        </ScrollView>
        <View style={styles.footer}>
          <PrimaryButton ghost label="Copy" onPress={onCopy} flex={0.6} />
          <PrimaryButton label="Text to borrower" onPress={onText} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  extra: { marginTop: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  list: { flexGrow: 0, maxHeight: 420 },
  choice: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#EEF2F7' },
  choiceOn: { backgroundColor: '#EFF6FF' },
  choiceText: { flex: 1 },
  choiceLabel: { fontSize: 15, fontWeight: '600', color: INK },
  choiceDetail: { fontSize: 13, color: MUTED, marginTop: 1 },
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
  totalLabel: { fontSize: 15, fontWeight: '800', color: INK },
  totalValue: { fontSize: 17, fontWeight: '800', color: INK },
  disclaimer: { fontSize: 12, lineHeight: 17, color: MUTED, marginTop: 10, marginHorizontal: 4 },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: sheetBottom(30, 14), backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: LINE },
});
