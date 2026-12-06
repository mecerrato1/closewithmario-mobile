import React, { useCallback, useRef, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/AppText';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

import { PUBLIC_BRAND } from '../../brand/brands';
import { MIN_TOUCH_TARGET, TEXT_MAX_SCALE } from '../../brand/layout';
import { PRIVACY_URL } from '../help/problemReport';
import { hasAiConsent, recordAiConsent } from './aiConsent';

/**
 * `requestAiConsent()` resolves true when the person has agreed, now or
 * earlier on this device. Render `aiConsentModal` once in the screen.
 */
export function useAiConsent(userId: string | undefined) {
  const [visible, setVisible] = useState(false);
  const pending = useRef<((granted: boolean) => void) | null>(null);

  const requestAiConsent = useCallback(async () => {
    if (await hasAiConsent(AsyncStorage, userId)) return true;
    pending.current?.(false);
    return new Promise<boolean>((resolve) => {
      pending.current = resolve;
      setVisible(true);
    });
  }, [userId]);

  const finish = useCallback(
    (granted: boolean) => {
      setVisible(false);
      if (granted) void recordAiConsent(AsyncStorage, userId);
      pending.current?.(granted);
      pending.current = null;
    },
    [userId]
  );

  const aiConsentModal = (
    <AiConsentModal visible={visible} onAllow={() => finish(true)} onDecline={() => finish(false)} />
  );

  return { requestAiConsent, aiConsentModal };
}

function AiConsentModal({ visible, onAllow, onDecline }: { visible: boolean; onAllow: () => void; onDecline: () => void }) {
  const accent = PUBLIC_BRAND.colors.accentStrong;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDecline}>
      <View style={s.backdrop}>
        <View style={s.card} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={s.body}>
            <Ionicons name="sparkles-outline" size={28} color={accent} />
            <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={TEXT_MAX_SCALE}>
              Allow AI features?
            </Text>
            <Text style={s.text} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
              Gio and Scan to Fill use OpenAI, an outside AI service, to work.
            </Text>
            <Text style={s.text} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
              {'•'} When you ask Gio something, what you type is sent to OpenAI to write the answer.{'\n'}
              {'•'} When you use Scan to Fill, the photo you choose is sent to OpenAI to read the contact details.
            </Text>
            <Text style={s.text} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
              Nothing is sent unless you use one of these features. The rest of the app works without them.
            </Text>
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_URL)} hitSlop={8}>
              <Text style={[s.link, { color: accent }]} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
                Privacy policy
              </Text>
            </Pressable>
          </ScrollView>
          <View style={s.actions}>
            <Pressable accessibilityRole="button" onPress={onDecline} style={[s.button, s.secondary]}>
              <Text style={s.secondaryText} maxFontSizeMultiplier={TEXT_MAX_SCALE}>Not now</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onAllow} style={[s.button, { backgroundColor: accent }]}>
              <Text style={s.primaryText} maxFontSizeMultiplier={TEXT_MAX_SCALE}>Allow</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(11,18,32,0.55)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, maxHeight: '85%', overflow: 'hidden' },
  body: { padding: 20, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', color: '#0B1220' },
  text: { fontSize: 15, lineHeight: 21, color: '#334155' },
  link: { fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  actions: { flexDirection: 'row', gap: 12, padding: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E2E8F0' },
  button: { flex: 1, minHeight: MIN_TOUCH_TARGET, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  secondary: { backgroundColor: '#F1F5F9' },
  secondaryText: { fontSize: 16, fontWeight: '600', color: '#0B1220' },
  primaryText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
});
