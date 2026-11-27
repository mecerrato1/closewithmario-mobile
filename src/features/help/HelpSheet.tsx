import React from 'react';
import { Alert, Linking, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { PUBLIC_BRAND } from '../../brand/brands';
import { sheetBottom } from '../../lib/screenTop';
import { appDetails } from './appDetails';
import { PRIVACY_URL, SUPPORT_EMAIL, SUPPORT_URL, problemReportUrl, versionLabel } from './problemReport';

function openPage(url: string) {
  Linking.openURL(url).catch(() => Alert.alert('Could not open the page', url));
}

function reportProblem() {
  Linking.openURL(problemReportUrl(appDetails())).catch(() => {
    // No email app is set up on this phone.
    Alert.alert('No email app found', `Send your report to ${SUPPORT_EMAIL}.`, [
      { text: 'Close', style: 'cancel' },
      { text: 'Copy address', onPress: () => void Clipboard.setStringAsync(SUPPORT_EMAIL) },
    ]);
  });
}

const ROWS: { label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void }[] = [
  { label: 'Report a problem', icon: 'bug-outline', onPress: reportProblem },
  { label: 'Help center', icon: 'help-circle-outline', onPress: () => openPage(SUPPORT_URL) },
  { label: 'Privacy Policy', icon: 'shield-outline', onPress: () => openPage(PRIVACY_URL) },
];

export default function HelpSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.overlay}>
        <Pressable style={s.backdrop} accessibilityLabel="Close Help & Support" onPress={onClose} />
        <View style={s.sheet}>
          <View style={s.header}>
            <Text accessibilityRole="header" style={s.title}>Help & Support</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={onClose}>
              <Ionicons name="close" size={24} color="#64748B" />
            </TouchableOpacity>
          </View>
          <View style={s.card}>
            {ROWS.map((row, index) => (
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
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  backdrop: { flex: 1 },
  sheet: { backgroundColor: '#F8FAFC', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: sheetBottom(34, 20) },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  title: { fontSize: 20, fontWeight: '800', color: '#0F172A' },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 },
  rowDivider: { borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  rowText: { flex: 1, fontSize: 15, fontWeight: '700', color: '#0F172A' },
  version: { marginTop: 14, textAlign: 'center', fontSize: 12, lineHeight: 19, color: '#64748B' },
});
