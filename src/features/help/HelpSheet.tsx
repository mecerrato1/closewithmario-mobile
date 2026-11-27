import React, { useState } from 'react';
import { Alert, Keyboard, KeyboardAvoidingView, Linking, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PUBLIC_BRAND } from '../../brand/brands';
import { sheetBottom } from '../../lib/screenTop';
import { appDetails } from './appDetails';
import { PRIVACY_URL, SUPPORT_URL, versionLabel } from './problemReport';
import ReportForm from './ReportForm';
import { useProblemReport } from './useProblemReport';

function openPage(url: string) {
  Linking.openURL(url).catch(() => Alert.alert('Could not open the page', url));
}

export default function HelpSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [reporting, setReporting] = useState(false);
  const report = useProblemReport();

  // The draft stays; only a finished or failed attempt is cleared.
  const leaveForm = () => {
    setReporting(false);
    report.clearOutcome();
  };
  const close = () => {
    leaveForm();
    onClose();
  };

  const rows: { label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void }[] = [
    { label: 'Report a problem', icon: 'bug-outline', onPress: () => setReporting(true) },
    { label: 'Help center', icon: 'help-circle-outline', onPress: () => openPage(SUPPORT_URL) },
    { label: 'Privacy Policy', icon: 'shield-outline', onPress: () => openPage(PRIVACY_URL) },
  ];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={reporting ? leaveForm : close}>
      <KeyboardAvoidingView style={s.overlay} behavior="padding">
        {/* A stray tap outside must not close the form mid-report. */}
        <Pressable style={s.backdrop} accessibilityLabel="Close Help & Support" onPress={reporting ? Keyboard.dismiss : close} />
        <View style={s.sheet}>
          <View style={s.header}>
            {reporting ? (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" hitSlop={12} onPress={leaveForm}>
                <Ionicons name="chevron-back" size={24} color="#64748B" />
              </TouchableOpacity>
            ) : null}
            <Text accessibilityRole="header" style={s.title}>{reporting ? 'Report a problem' : 'Help & Support'}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={close}>
              <Ionicons name="close" size={24} color="#64748B" />
            </TouchableOpacity>
          </View>
          {reporting ? (
            <ReportForm report={report} />
          ) : (
            <>
              <View style={s.card}>
                {rows.map((row, index) => (
                  <TouchableOpacity
                    key={row.label}
                    accessibilityRole="button"
                    style={[s.row, index > 0 && s.rowDivider]}
                    onPress={row.onPress}
                  >
                    <Ionicons name={row.icon} size={20} color={PUBLIC_BRAND.colors.accentStrong} />
                    <Text style={s.rowText}>{row.label}</Text>
                    <Ionicons name="chevron-forward" size={18} color="#64748B" />
                  </TouchableOpacity>
                ))}
              </View>
              <Text selectable style={s.version}>
                {PUBLIC_BRAND.displayName}
                {'\n'}Version {versionLabel(appDetails())}
              </Text>
            </>
          )}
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
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 },
  rowDivider: { borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  rowText: { flex: 1, fontSize: 15, fontWeight: '700', color: '#0F172A' },
  version: { marginTop: 14, textAlign: 'center', fontSize: 12, lineHeight: 19, color: '#64748B' },
});
