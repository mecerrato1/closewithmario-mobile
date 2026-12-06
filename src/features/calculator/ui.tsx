// Shared pieces of the calculator screen. The app is light-only, so colors are fixed.
import React from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { sheetBottom } from '../../lib/screenTop';

export const INK = '#0B1220';
export const BLUE = '#2563EB';
export const MUTED = '#64748B';
export const LINE = '#E2E8F0';

export function Chip({ label, on, onPress, grow }: { label: string; on?: boolean; onPress: () => void; grow?: boolean }) {
  return (
    <TouchableOpacity
      style={[styles.chip, grow && styles.chipGrow, on && styles.chipOn]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(on) }}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segmented}>
      {options.map((option) => (
        <TouchableOpacity
          key={option.value}
          style={[styles.segment, value === option.value && styles.segmentOn]}
          onPress={() => onChange(option.value)}
          accessibilityRole="button"
          accessibilityState={{ selected: value === option.value }}
        >
          <Text style={[styles.segmentText, value === option.value && styles.segmentTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {option.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function Row({ label, value, tag, tagTone, onPress, first }: {
  label: string;
  value: string;
  tag?: string;
  tagTone?: 'good' | 'warn';
  onPress?: () => void;
  first?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.row, !first && styles.rowBorder]}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}, ${value}`}
    >
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowRight}>
        {tag ? (
          <Text style={[styles.tag, tagTone === 'warn' && styles.tagWarn]}>{tag}</Text>
        ) : null}
        <Text style={styles.rowValue} numberOfLines={1}>{value}</Text>
        {onPress ? <Ionicons name="chevron-forward" size={15} color="#CBD5E1" /> : null}
      </View>
    </TouchableOpacity>
  );
}

export function PrimaryButton({ label, onPress, ghost, flex = 1, disabled }: {
  label: string;
  onPress: () => void;
  ghost?: boolean;
  flex?: number;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.button, ghost && styles.buttonGhost, { flex }, disabled && { opacity: 0.45 }]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
    >
      <Text style={[styles.buttonText, ghost && styles.buttonTextGhost]}>{label}</Text>
    </TouchableOpacity>
  );
}

/** A panel from the bottom. The totals at the top of the screen stay visible above it. */
export function Sheet({ title, action, onAction, onClose, children }: {
  title: string;
  action?: string;
  onAction?: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      {/* The county search uses the system keyboard, which must not cover the list. */}
      <KeyboardAvoidingView style={styles.sheetHost} behavior="padding">
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle} numberOfLines={1}>{title}</Text>
            <TouchableOpacity onPress={onAction ?? onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button">
              <Text style={styles.sheetAction}>{action ?? 'Done'}</Text>
            </TouchableOpacity>
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export const styles = StyleSheet.create({
  chip: { borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#FFFFFF', borderRadius: 18, paddingHorizontal: 13, minHeight: 36, justifyContent: 'center', alignItems: 'center' },
  chipGrow: { flex: 1, borderRadius: 9, paddingHorizontal: 4 },
  chipOn: { backgroundColor: INK, borderColor: INK },
  chipText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  chipTextOn: { color: '#FFFFFF' },
  segmented: { flexDirection: 'row', backgroundColor: '#E9EEF6', borderRadius: 11, padding: 3 },
  segment: { flex: 1, minHeight: 38, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  segmentText: { fontSize: 14, fontWeight: '600', color: MUTED },
  segmentTextOn: { color: INK },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, minHeight: 46, gap: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  rowLabel: { fontSize: 15, color: MUTED },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  rowValue: { fontSize: 15, fontWeight: '700', color: INK, flexShrink: 1 },
  tag: { fontSize: 10, fontWeight: '700', color: '#047857', backgroundColor: '#DCFCE7', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  tagWarn: { color: '#92400E', backgroundColor: '#FEF3C7' },
  button: { backgroundColor: BLUE, borderRadius: 13, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  buttonGhost: { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#CBD5E1' },
  buttonText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  buttonTextGhost: { color: INK },
  sheetHost: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(11, 18, 32, 0.12)' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 14, paddingTop: 16, paddingBottom: sheetBottom(30, 16), maxHeight: '76%', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: -4 }, elevation: 16 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 8 },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: INK, flex: 1 },
  sheetAction: { fontSize: 16, fontWeight: '700', color: BLUE },
});
