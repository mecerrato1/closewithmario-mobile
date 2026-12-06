import React from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text, TextInput } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { PUBLIC_BRAND } from '../../brand/brands';
import { MAX_MESSAGE_LENGTH } from './problemReport';
import type { useProblemReport } from './useProblemReport';

const ACCENT = PUBLIC_BRAND.colors.accentStrong;

export default function ReportForm({ report }: { report: ReturnType<typeof useProblemReport> }) {
  if (report.sent) {
    return (
      <View style={s.sent}>
        <Ionicons name="checkmark-circle" size={44} color="#047857" />
        <Text style={s.sentTitle}>Message sent</Text>
        <Text style={s.hint}>Thank you. If we need to reply, we'll write to your account email.</Text>
      </View>
    );
  }

  return (
    <View style={s.form}>
      <TextInput
        accessibilityLabel="How can we help, or what went wrong?"
        style={s.input}
        value={report.message}
        onChangeText={report.setMessage}
        placeholder="How can we help, or what went wrong?"
        placeholderTextColor="#94A3B8"
        multiline
        maxLength={MAX_MESSAGE_LENGTH}
        editable={!report.sending}
      />

      {report.screenshot ? (
        <View style={s.attached}>
          <Image accessibilityLabel="Attached screenshot" source={{ uri: report.screenshot.uri }} style={s.thumb} />
          <Text style={s.attachedText}>Screenshot attached</Text>
          <TouchableOpacity accessibilityRole="button" hitSlop={8} onPress={report.removeScreenshot} disabled={report.sending}>
            <Text style={s.link}>Remove</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity accessibilityRole="button" style={s.add} onPress={report.addScreenshot} disabled={report.sending}>
          <Ionicons name="image-outline" size={18} color={ACCENT} />
          <Text style={s.link}>Add screenshot</Text>
        </TouchableOpacity>
      )}

      <Text style={s.hint}>
        Sent with your name, email, app version and phone model. Check that a screenshot shows nothing you don't want to share.
      </Text>
      {report.error ? <Text accessibilityRole="alert" style={s.error}>{report.error}</Text> : null}

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ disabled: !report.canSend }}
        style={[s.send, !report.canSend && s.sendDisabled]}
        disabled={!report.canSend}
        onPress={report.send}
      >
        {report.sending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.sendText}>Send</Text>}
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  form: { gap: 12 },
  input: { minHeight: 120, maxHeight: 200, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, backgroundColor: '#FFFFFF', padding: 12, fontSize: 15, color: '#0F172A', textAlignVertical: 'top' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  attached: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 40, height: 56, borderRadius: 6, backgroundColor: '#E2E8F0' },
  attachedText: { flex: 1, fontSize: 14, color: '#0F172A' },
  link: { fontSize: 15, fontWeight: '700', color: ACCENT },
  hint: { fontSize: 12, lineHeight: 17, color: '#64748B', textAlign: 'left' },
  error: { fontSize: 13, color: '#B91C1C' },
  send: { minHeight: 48, borderRadius: 12, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },
  sendDisabled: { opacity: 0.45 },
  sendText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  sent: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  sentTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
});
