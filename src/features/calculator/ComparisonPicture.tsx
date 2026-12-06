// The comparison as one picture for a text message: every column at full width,
// drawn off screen so nothing is cut off where the on-screen table scrolls.
import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { Text } from '../../components/AppText';
import { compareRows, letterOf, optionLabel, type Computed } from './options';
import { MAX_IMAGE_BYTES, MAX_IMAGE_WIDTH_PX, base64Bytes } from './scenarioText';
import { INK, LINE, MUTED } from './ui';

const LABEL_WIDTH = 136;
const COLUMN_WIDTH = 124;
const PADDING = 18;

export type ComparisonPictureHandle = {
  /** The picture as base64 PNG. Rejects when this build cannot take pictures of the screen. */
  capture: () => Promise<string>;
};

export const ComparisonPicture = forwardRef<ComparisonPictureHandle, {
  items: Computed[];
  names?: string[];
  heading: string;
}>(function ComparisonPicture({ items, names, heading }, ref) {
  const view = useRef<View>(null);
  const rows = compareRows(items);
  const width = PADDING * 2 + LABEL_WIDTH + COLUMN_WIDTH * items.length + 2;

  useImperativeHandle(ref, () => ({
    capture: async () => {
      let captureRef: (target: unknown, options: Record<string, unknown>) => Promise<string>;
      try {
        // Loaded here so a build made before the picture library was added still opens.
        captureRef = require('react-native-view-shot').captureRef;
      } catch {
        throw new Error('This version of the app cannot make the picture yet. Update the app and try again.');
      }
      // Sharp enough to read on a phone, inside the texting line's size limits.
      for (const scale of [Math.min(PixelRatio.get(), 3), 2, 1.5, 1]) {
        const pixels = Math.min(Math.round(width * scale), MAX_IMAGE_WIDTH_PX);
        const image = await captureRef(view.current, { format: 'png', result: 'base64', width: pixels });
        if (base64Bytes(image) <= MAX_IMAGE_BYTES) return image;
      }
      throw new Error('The picture is too large to text. Compare fewer scenarios.');
    },
  }), [width]);

  return (
    <View style={styles.offscreen} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View ref={view} collapsable={false} style={[styles.picture, { width }]}>
        <Text style={styles.heading} allowFontScaling={false}>{heading}</Text>
        <View style={styles.table}>
          <View style={styles.labels}>
            <View style={styles.head} />
            {rows.map((row, i) => row.kind === 'section' ? (
              <View key={i} style={styles.section}><Text style={styles.sectionText} allowFontScaling={false}>{row.title}</Text></View>
            ) : (
              <View key={i} style={[styles.cell, row.strong && styles.strongCell]}>
                <Text style={[styles.label, row.strong && styles.strong]} numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false}>{row.label}</Text>
              </View>
            ))}
          </View>
          {items.map((item, column) => (
            <View key={item.option.id} style={styles.column}>
              <View style={styles.head}>
                <Text style={styles.letter} allowFontScaling={false}>{letterOf(column)}</Text>
                <Text style={styles.headLabel} numberOfLines={1} allowFontScaling={false}>{names?.[column] ?? optionLabel(item.form)}</Text>
              </View>
              {rows.map((row, i) => row.kind === 'section' ? (
                <View key={i} style={styles.section} />
              ) : (
                <View key={i} style={[styles.cell, styles.valueCell, row.strong && styles.strongCell]}>
                  <Text style={[styles.value, row.strong && styles.strong]} numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false}>
                    {row.values[column]}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
        <Text style={styles.disclaimer} allowFontScaling={false}>
          For comparison and education only. Not a Loan Estimate, a pre-qualification or a commitment to lend. Rates,
          taxes, insurance, mortgage insurance, fees and assistance amounts are estimates and can change.
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  offscreen: { position: 'absolute', left: -10000, top: 0 },
  picture: { backgroundColor: '#FFFFFF', padding: PADDING },
  heading: { fontSize: 17, fontWeight: '800', color: INK, marginBottom: 10 },
  table: { flexDirection: 'row', borderWidth: 1, borderColor: LINE, borderRadius: 12, overflow: 'hidden' },
  labels: { width: LABEL_WIDTH, borderRightWidth: 1, borderRightColor: LINE },
  column: { width: COLUMN_WIDTH, borderRightWidth: 1, borderRightColor: '#EEF2F7' },
  head: { height: 58, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  letter: { fontSize: 17, fontWeight: '800', color: INK },
  headLabel: { fontSize: 12, fontWeight: '600', color: MUTED },
  section: { height: 26, justifyContent: 'flex-end', paddingLeft: 10, paddingBottom: 4, backgroundColor: '#F1F5F9' },
  sectionText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, color: MUTED },
  cell: { height: 34, justifyContent: 'center', paddingHorizontal: 10, borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  valueCell: { alignItems: 'flex-end', paddingHorizontal: 8 },
  strongCell: { height: 40, backgroundColor: '#EEF4FE' },
  label: { fontSize: 13, color: MUTED },
  value: { fontSize: 13, fontWeight: '600', color: INK },
  strong: { fontSize: 15, fontWeight: '800', color: INK },
  disclaimer: { fontSize: 10, lineHeight: 14, color: MUTED, marginTop: 10 },
});
