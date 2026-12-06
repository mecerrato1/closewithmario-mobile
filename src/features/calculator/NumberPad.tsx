// The large number pad. It replaces the system keyboard, which has no Done key
// and covered the field and the totals.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { formatMoney, pressKey } from './model';
import { INK, MUTED } from './ui';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'delete'];

export type PadUnit = 'dollar' | 'percent';

/**
 * Shows `value` until a key is pressed; the first key starts a new number.
 * Give it a `key` that changes with the field so typing starts over.
 */
export function NumberPad({ value, unit, decimals, hint, max, onChange, children }: {
  value: number;
  unit: PadUnit;
  decimals: number;
  hint?: string;
  max?: number;
  onChange: (value: number) => void;
  /** Extra controls between the number and the keys. */
  children?: React.ReactNode;
}) {
  const [typed, setTyped] = useState<string | null>(null);

  const press = (key: string) => {
    // Delete on an untouched value edits it; a digit replaces it.
    const from = typed ?? (key === 'delete' ? String(Math.round(value * 1000) / 1000) : '');
    const next = pressKey(from, key, decimals);
    const parsed = parseFloat(next) || 0;
    if (max != null && parsed > max) return;
    setTyped(next);
    onChange(parsed);
  };

  const [whole, fraction] = (typed ?? '').split('.');
  const shown = typed == null
    ? unit === 'dollar'
      ? formatMoney(value, !Number.isInteger(value))
      : `${Math.round(value * 1000) / 1000}%`
    : unit === 'dollar'
      ? `${formatMoney(Number(whole || 0))}${fraction != null ? `.${fraction}` : ''}`
      : `${typed || '0'}%`;

  return (
    <View>
      <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>{shown}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {/* A shortcut sets the value directly, so drop whatever was typed. */}
      <View onTouchStart={() => setTyped(null)}>{children}</View>
      <View style={styles.pad}>
        {KEYS.map((key) => {
          const disabled = key === '.' && decimals === 0;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.key, disabled && styles.keyOff]}
              onPress={() => press(key)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={key === 'delete' ? 'Delete' : key === '.' ? 'Decimal point' : key}
            >
              {key === 'delete'
                ? <Ionicons name="backspace-outline" size={24} color={INK} />
                : <Text style={styles.keyText}>{disabled ? '' : key}</Text>}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  value: { fontSize: 40, fontWeight: '800', color: INK, textAlign: 'center' },
  hint: { fontSize: 13, color: MUTED, textAlign: 'center', marginTop: 2 },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 6, marginTop: 10 },
  key: { width: '32.3%', height: 48, borderRadius: 10, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  keyOff: { backgroundColor: 'transparent' },
  keyText: { fontSize: 22, fontWeight: '600', color: INK },
});
