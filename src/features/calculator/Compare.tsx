// Every option side by side, and "Quick options" that makes several at once.
import React, { useRef, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text, TextInput } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { DENSE_TEXT_MAX_SCALE } from '../../brand/layout';
import { screenTop, sheetBottom } from '../../lib/screenTop';
import { MAX_OPTIONS, TAX_STEP_PCT, compareRows, letterOf, optionLabel, type Computed } from './options';
import { BLUE, INK, LINE, MUTED, PrimaryButton, Sheet } from './ui';
import { ComparisonPicture, type ComparisonPictureHandle } from './ComparisonPicture';

const LABEL_WIDTH = 104;
const MIN_COLUMN_WIDTH = 112;
/** Screen padding and the table's borders, which the columns cannot use. */
const TABLE_CHROME = 14 * 2 + 3;

export function Compare({ items, activeId, typedTax, names, title, textLabel, pictureHeading, overlay, onOpen, onQuickOptions, onClose, onCopy, onText, onTextPicture }: {
  items: Computed[];
  /** The column shown as current. Left out when no column is. */
  activeId?: string;
  /** A name for each column, for a lead's saved scenarios. */
  names?: string[];
  title?: string;
  textLabel?: string;
  /** The current option has a typed property tax, so Quick options will step it. */
  typedTax?: boolean;
  /** Makes an option current and returns to the calculator. */
  onOpen: (id: string) => void;
  /** Adds options from typed prices and rates. Returns an error message, or null when added. */
  onQuickOptions?: (prices: string, rates: string) => string | null;
  onClose: () => void;
  onCopy: () => void;
  /** Left out when there is no way to text from here. */
  onText?: () => void;
  /** Texts the comparison as a picture. Given the picture as base64 PNG. */
  onTextPicture?: (imageBase64: string) => void;
  pictureHeading?: string;
  /** Shown over the comparison, e.g. the send sheet. */
  overlay?: React.ReactNode;
}) {
  const picture = useRef<ComparisonPictureHandle>(null);
  const [preparing, setPreparing] = useState(false);
  // A column is waiting on a live quote, or on a county or township to be chosen.
  const updating = items.some((item) => item.updating || item.missing);
  const textPicture = async () => {
    if (preparing || !picture.current) return;
    setPreparing(true);
    try {
      onTextPicture?.(await picture.current.capture());
    } catch (problem: any) {
      Alert.alert('Picture not made', problem?.message || 'The comparison picture could not be made.');
    } finally {
      setPreparing(false);
    }
  };
  const [quick, setQuick] = useState(false);
  const [prices, setPrices] = useState('');
  const [rates, setRates] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rows = compareRows(items);
  const full = items.length >= MAX_OPTIONS;
  // One or two options fill the width; more keep a readable width and scroll sideways.
  const { width } = useWindowDimensions();
  const columnWidth = Math.max(MIN_COLUMN_WIDTH, Math.floor((width - TABLE_CHROME - LABEL_WIDTH) / items.length));

  const add = () => {
    const problem = onQuickOptions?.(prices, rates) ?? null;
    setError(problem);
    if (problem) return;
    setPrices('');
    setRates('');
    setQuick(false);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.back} accessibilityRole="button">
            <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.title} numberOfLines={1}>{title ?? 'Compare options'}</Text>
          <View style={styles.back} />
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.table}>
            <View style={styles.labels}>
              <View style={styles.head} />
              {rows.map((row, i) => row.kind === 'section' ? (
                <View key={`s${i}`} style={styles.section}>
                  <Text style={styles.sectionText} maxFontSizeMultiplier={DENSE_TEXT_MAX_SCALE}>{row.title}</Text>
                </View>
              ) : (
                <View key={`l${i}`} style={[styles.cell, row.strong && styles.strongCell]}>
                  <Text style={[styles.label, row.strong && styles.strongLabel]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={DENSE_TEXT_MAX_SCALE}>
                    {row.label}
                  </Text>
                </View>
              ))}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={items.length > 2} bounces={false}>
              {items.map((item, column) => {
                const on = item.option.id === activeId;
                return (
                  <View key={item.option.id} style={[styles.column, { width: columnWidth }, on && styles.columnOn]}>
                    <TouchableOpacity
                      style={styles.head}
                      onPress={() => onOpen(item.option.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Option ${letterOf(column)}, ${names?.[column] ?? optionLabel(item.form)}. Open in the calculator.`}
                    >
                      <Text style={styles.letter} maxFontSizeMultiplier={DENSE_TEXT_MAX_SCALE}>{letterOf(column)}</Text>
                      <Text style={styles.headLabel} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={DENSE_TEXT_MAX_SCALE}>{names?.[column] ?? optionLabel(item.form)}</Text>
                      <Text style={styles.edit} maxFontSizeMultiplier={DENSE_TEXT_MAX_SCALE}>Edit ›</Text>
                    </TouchableOpacity>
                    {rows.map((row, i) => row.kind === 'section' ? (
                      <View key={`s${i}`} style={styles.section} />
                    ) : (
                      <View key={`v${i}`} style={[styles.cell, styles.valueCell, row.strong && styles.strongCell]}>
                        <Text
                          style={[styles.value, row.strong && styles.strongValue]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          maxFontSizeMultiplier={DENSE_TEXT_MAX_SCALE}
                          accessibilityLabel={`Option ${letterOf(column)}, ${row.label}, ${row.values[column]}`}
                        >
                          {row.values[column]}
                        </Text>
                      </View>
                    ))}
                  </View>
                );
              })}
            </ScrollView>
          </View>

          {onQuickOptions ? (
          <TouchableOpacity
            style={styles.quick}
            onPress={() => { setError(null); setQuick(true); }}
            accessibilityRole="button"
          >
            <Ionicons name="flash-outline" size={18} color={BLUE} />
            <View style={styles.quickTextBox}>
              <Text style={styles.quickTitle}>Quick options</Text>
              <Text style={styles.quickHint}>
                {full ? `You have all ${MAX_OPTIONS} options. Remove one to add more.` : 'Type a few prices or rates and get one option for each.'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
          </TouchableOpacity>
          ) : null}

          <Text style={styles.disclaimer}>
            These results are for comparison and education only. They are not a Loan Estimate under the Truth in Lending
            Act, a pre-qualification or a commitment to lend. Rates, taxes, insurance, mortgage insurance, fees and
            assistance amounts are estimates and can change.
          </Text>
        </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton ghost={Boolean(onText || onTextPicture)} label="Copy" onPress={onCopy} flex={onText || onTextPicture ? 0.6 : 1} disabled={updating} />
          {onTextPicture ? (
            <PrimaryButton label={preparing ? 'Making picture…' : textLabel ?? 'Text to borrower'} onPress={textPicture} disabled={preparing || updating} />
          ) : onText ? <PrimaryButton label={updating ? 'Not ready…' : textLabel ?? 'Text to borrower'} onPress={onText} disabled={updating} /> : null}
        </View>

        {quick ? (
          <Sheet title="Quick options" action="Cancel" onClose={() => setQuick(false)}>
            <Text style={styles.fieldLabel}>Prices</Text>
            <TextInput
              style={styles.input}
              value={prices}
              onChangeText={setPrices}
              placeholder="425k, 450k, 475k"
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              accessibilityLabel="Prices"
            />
            <Text style={styles.fieldLabel}>Rates</Text>
            <TextInput
              style={styles.input}
              value={rates}
              onChangeText={setRates}
              placeholder="6.5, 6.875"
              placeholderTextColor="#94A3B8"
              keyboardType="numbers-and-punctuation"
              autoCorrect={false}
              accessibilityLabel="Rates"
            />
            {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
            <Text style={styles.sheetHint}>
              Each price and rate becomes a new option copied from the one you have open. Leave a box empty to keep
              its current value.{typedTax ? ` Your typed property tax rises ${TAX_STEP_PCT}% for each higher price.` : ''}
            </Text>
            <View style={styles.sheetButton}><PrimaryButton label="Add options" onPress={add} flex={0} /></View>
          </Sheet>
        ) : null}
        {onTextPicture ? <ComparisonPicture ref={picture} items={items} names={names} heading={pictureHeading ?? 'Mortgage options'} /> : null}
        {overlay}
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
  table: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 16, overflow: 'hidden' },
  labels: { width: LABEL_WIDTH, borderRightWidth: 1, borderRightColor: LINE },
  column: { borderRightWidth: 1, borderRightColor: '#EEF2F7' },
  columnOn: { backgroundColor: '#F5F9FF' },
  head: { height: 76, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, gap: 1 },
  letter: { fontSize: 17, fontWeight: '800', color: INK },
  headLabel: { fontSize: 12, fontWeight: '600', color: MUTED },
  edit: { fontSize: 12, fontWeight: '700', color: BLUE },
  section: { height: 28, justifyContent: 'flex-end', paddingLeft: 10, paddingBottom: 4, backgroundColor: '#F1F5F9' },
  sectionText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, color: MUTED },
  cell: { height: 38, justifyContent: 'center', paddingHorizontal: 10, borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  valueCell: { alignItems: 'flex-end', paddingHorizontal: 8 },
  strongCell: { height: 44, backgroundColor: 'rgba(37, 99, 235, 0.06)' },
  label: { fontSize: 13, color: MUTED },
  strongLabel: { fontWeight: '800', color: INK },
  value: { fontSize: 13, fontWeight: '600', color: INK },
  strongValue: { fontSize: 15, fontWeight: '800' },
  quick: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, marginTop: 10, minHeight: 56 },
  quickTextBox: { flex: 1 },
  quickTitle: { fontSize: 15, fontWeight: '700', color: INK },
  quickHint: { fontSize: 13, color: MUTED, marginTop: 1 },
  disclaimer: { fontSize: 12, lineHeight: 17, color: MUTED, marginTop: 12, marginHorizontal: 4 },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: sheetBottom(30, 14), backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: LINE },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: MUTED, marginTop: 8, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 12, minHeight: 48, fontSize: 17, color: INK },
  error: { fontSize: 14, color: '#B91C1C', marginTop: 8 },
  sheetHint: { fontSize: 13, lineHeight: 18, color: MUTED, marginTop: 10 },
  sheetButton: { marginTop: 12 },
});
