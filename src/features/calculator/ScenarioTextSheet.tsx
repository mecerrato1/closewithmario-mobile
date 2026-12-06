// Review and send a comparison picture to the borrower through the website's
// texting line. Nothing is sent until Send is tapped.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from 'react-native';
import { hapticError, hapticSuccess } from '../../lib/haptics';
import { Text, TextInput } from '../../components/AppText';
import {
  MAX_CAPTION_LENGTH, ScenarioTextError, newRequestId, previewScenarioText, scenarioTextStatus, sendScenarioText,
  statusMessage, stillSending, type ScenarioTextDelivery, type ScenarioTextPreview, type ScenarioTextTarget,
} from './scenarioText';
import { INK, LINE, MUTED, PrimaryButton, Sheet } from './ui';

type Api = {
  preview: typeof previewScenarioText;
  send: typeof sendScenarioText;
  status: typeof scenarioTextStatus;
};
const WEBSITE: Api = { preview: previewScenarioText, send: sendScenarioText, status: scenarioTextStatus };

export function ScenarioTextSheet({ target, imageBase64, onClose, api = WEBSITE }: {
  target: ScenarioTextTarget;
  imageBase64: string;
  onClose: () => void;
  /** Replaced in testing so no real text goes out. */
  api?: Api;
}) {
  const [preview, setPreview] = useState<ScenarioTextPreview | null>(null);
  const [caption, setCaption] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [delivery, setDelivery] = useState<ScenarioTextDelivery | null>(null);
  // One id for this sheet, so tapping Send again after a dropped connection cannot text twice.
  const requestId = useRef(newRequestId()).current;
  const open = useRef(true);

  useEffect(() => {
    open.current = true;
    api.preview(target)
      .then((next) => {
        if (!open.current) return;
        setPreview(next);
        setCaption(next.defaultCaption);
      })
      .catch((error) => open.current && setProblem(error?.message || 'The text could not be prepared.'));
    return () => {
      open.current = false;
    };
    // The target does not change while the sheet is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const follow = async (first: ScenarioTextDelivery) => {
    let latest = first;
    for (let attempt = 0; attempt < 10 && open.current && stillSending(latest.deliveryStatus); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      if (!open.current) return;
      try {
        latest = await api.status({ leadId: target.leadId, leadSource: target.leadSource, requestId });
        if (open.current) setDelivery(latest);
      } catch {
        return;
      }
    }
  };

  const send = async () => {
    if (sending) return;
    setSending(true);
    setProblem(null);
    try {
      const result = await api.send({ ...target, requestId, caption, imageBase64 });
      if (!open.current) return;
      setDelivery(result);
      hapticSuccess();
      void follow(result);
    } catch (error) {
      if (!open.current) return;
      hapticError();
      const unsure = error instanceof ScenarioTextError && error.mayHaveSent;
      setProblem(
        `${(error as Error)?.message || 'The text was not sent.'}${unsure ? ' It may still have gone out. Tap Send to check: the same text is never sent twice.' : ''}`,
      );
    } finally {
      if (open.current) setSending(false);
    }
  };

  const sent = delivery != null && delivery.deliveryStatus !== 'failed';
  return (
    <Sheet title="Text to borrower" action={sent ? 'Done' : 'Cancel'} onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled">
        {preview ? (
          <>
            <Text style={styles.line}>
              To <Text style={styles.strong}>{preview.recipient.name || 'the borrower'}</Text> at {preview.recipient.phone}
            </Text>
            <Text style={styles.line}>
              From {preview.loanOfficer.name}'s texting line{preview.loanOfficer.phone ? ` (${preview.loanOfficer.phone})` : ''}
            </Text>
          </>
        ) : problem ? null : (
          <View style={styles.loading}><ActivityIndicator /><Text style={styles.line}>Checking who this goes to…</Text></View>
        )}
        <Image
          source={{ uri: `data:image/png;base64,${imageBase64}` }}
          style={styles.image}
          resizeMode="contain"
          accessibilityLabel="The comparison picture that will be texted"
        />
        {preview && !sent ? (
          <>
            <TextInput
              style={styles.caption}
              value={caption}
              onChangeText={setCaption}
              multiline
              maxLength={MAX_CAPTION_LENGTH}
              editable={!sending}
              placeholder="Message"
              placeholderTextColor={MUTED}
              accessibilityLabel="Message to send with the picture"
            />
            <Text style={styles.count}>{caption.length} of {MAX_CAPTION_LENGTH}</Text>
          </>
        ) : null}
        {delivery ? <Text style={[styles.status, delivery.deliveryStatus === 'failed' && styles.bad]} accessibilityRole="alert">{statusMessage(delivery)}</Text> : null}
        {problem ? <Text style={[styles.status, styles.bad]} accessibilityRole="alert">{problem}</Text> : null}
        {preview && !sent ? (
          <View style={styles.button}>
            <PrimaryButton label={sending ? 'Sending…' : 'Send'} onPress={send} disabled={sending || !caption.trim()} flex={0} />
          </View>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: { fontSize: 14, lineHeight: 20, color: MUTED },
  strong: { fontWeight: '700', color: INK },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  image: { height: 190, marginVertical: 10, borderWidth: 1, borderColor: LINE, borderRadius: 10, backgroundColor: '#F8FAFC' },
  caption: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, padding: 12, minHeight: 84, maxHeight: 150, fontSize: 16, color: INK, textAlignVertical: 'top' },
  count: { fontSize: 12, color: MUTED, textAlign: 'right', marginTop: 3 },
  status: { fontSize: 14, lineHeight: 20, color: '#047857', marginTop: 8 },
  bad: { color: '#B91C1C' },
  button: { marginTop: 12 },
});
