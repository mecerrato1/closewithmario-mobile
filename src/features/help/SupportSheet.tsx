import React from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Pressable, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { PUBLIC_BRAND } from '../../brand/brands';
import { sheetBottom } from '../../lib/screenTop';
import { appDetails } from './appDetails';
import { openPrivacyPolicy } from './openPrivacyPolicy';
import { versionLabel } from './problemReport';
import ReportForm from './ReportForm';
import { useProblemReport } from './useProblemReport';

export default function SupportSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const report = useProblemReport();

  // The draft stays; only a finished or failed attempt is cleared.
  const close = () => {
    report.clearOutcome();
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={s.overlay} behavior="padding">
        {/* A stray tap outside must not close the form mid-message. */}
        <Pressable style={s.backdrop} accessible={false} onPress={Keyboard.dismiss} />
        <View style={s.sheet}>
          <View style={s.header}>
            <Text accessibilityRole="header" style={s.title}>Contact support</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={close}>
              <Ionicons name="close" size={24} color="#64748B" />
            </TouchableOpacity>
          </View>
          <ReportForm report={report} />
          <View style={s.footer}>
            <TouchableOpacity accessibilityRole="link" hitSlop={10} onPress={openPrivacyPolicy}>
              <Text style={s.link}>Privacy Policy</Text>
            </TouchableOpacity>
            <Text selectable style={s.version}> · Version {versionLabel(appDetails())}</Text>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  backdrop: { flex: 1 },
  sheet: { backgroundColor: '#F8FAFC', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: sheetBottom(34, 20) },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  title: { flex: 1, fontSize: 20, fontWeight: '800', color: '#0F172A' },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 14 },
  link: { fontSize: 12, fontWeight: '700', color: PUBLIC_BRAND.colors.accentStrong },
  version: { fontSize: 12, color: '#64748B' },
});
