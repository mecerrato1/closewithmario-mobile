import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '../../components/AppText';

import { MIN_TOUCH_TARGET, TEXT_MAX_SCALE } from '../../brand/layout';
import { NURTURE_REASON_MAX, nurtureReasonProblem } from './leadNurture';

type Props = {
  visible: boolean;
  leadName: string;
  /** Resolves with an error message, or null when saved. */
  onSave: (reason: string) => Promise<string | null>;
  onClose: () => void;
};

export function NurtureReasonSheet({ visible, leadName, onSave, onClose }: Props) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setReason('');
      setError(null);
      setSaving(false);
    }
  }, [visible]);

  const save = async () => {
    const problem = nurtureReasonProblem(reason);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    const failure = await onSave(reason);
    setSaving(false);
    if (failure) setError(failure);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={saving ? undefined : onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.overlay}>
        <Pressable style={s.backdrop} onPress={saving ? undefined : onClose} accessibilityLabel="Close" />
        <View style={s.sheet}>
          <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={TEXT_MAX_SCALE}>
            Move to Nurturing
          </Text>
          <Text style={s.label} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
            Why is {leadName || 'this lead'} moving to Nurturing?
          </Text>
          <TextInput
            style={s.input}
            value={reason}
            onChangeText={(text) => {
              setReason(text);
              if (error) setError(null);
            }}
            placeholder="Example: Lease ends in six months; plans to revisit buying then."
            placeholderTextColor="#94A3B8"
            multiline
            maxLength={NURTURE_REASON_MAX}
            editable={!saving}
            autoFocus
            accessibilityLabel="Nurture reason"
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
          />
          <Text style={s.hint} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
            Saved in Activity with your name and the date. This internal note is not sent to the borrower.
          </Text>
          {error ? (
            <Text style={s.error} accessibilityRole="alert" maxFontSizeMultiplier={TEXT_MAX_SCALE}>
              {error}
            </Text>
          ) : null}
          <View style={s.actions}>
            <Pressable accessibilityRole="button" onPress={onClose} disabled={saving} style={[s.button, s.secondary]}>
              <Text style={s.secondaryText} maxFontSizeMultiplier={TEXT_MAX_SCALE}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: saving, disabled: saving }}
              onPress={() => void save()}
              disabled={saving}
              style={[s.button, s.primary]}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={s.primaryText} maxFontSizeMultiplier={TEXT_MAX_SCALE}>Move to Nurturing</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(11,18,32,0.5)' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 32, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', color: '#0B1220' },
  label: { fontSize: 15, fontWeight: '600', color: '#334155' },
  input: {
    minHeight: 110,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    color: '#0B1220',
    textAlignVertical: 'top',
  },
  hint: { fontSize: 13, color: '#64748B' },
  error: { fontSize: 14, color: '#B91C1C', fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 12, marginTop: 4 },
  button: { flex: 1, minHeight: MIN_TOUCH_TARGET, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  secondary: { backgroundColor: '#F1F5F9' },
  secondaryText: { fontSize: 16, fontWeight: '600', color: '#0B1220' },
  primary: { backgroundColor: '#2563EB' },
  primaryText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
});
