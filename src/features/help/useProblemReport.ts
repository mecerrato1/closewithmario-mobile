import { useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { API_BASE_URL } from '../../lib/apiBaseUrl';
import { authenticatedFetch } from '../../lib/authenticatedFetch';
import { appDetails } from './appDetails';
import { MAX_SCREENSHOT_BASE64, MIN_MESSAGE_LENGTH, reportErrorMessage, reportPayload } from './problemReport';

const MAX_SCREENSHOT_WIDTH = 1100;

/** Holds the draft, so closing the panel does not lose what was typed. */
export function useProblemReport() {
  const [message, setMessage] = useState('');
  const [screenshot, setScreenshot] = useState<{ uri: string; base64: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addScreenshot = async () => {
    setError(null);
    try {
      // The system photo picker shares only the picture chosen, so no library permission is asked.
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      const asset = picked.canceled ? null : picked.assets[0];
      if (!asset) return;
      const resized = await ImageManipulator.manipulateAsync(
        asset.uri,
        asset.width > MAX_SCREENSHOT_WIDTH ? [{ resize: { width: MAX_SCREENSHOT_WIDTH } }] : [],
        { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );
      if (!resized.base64 || resized.base64.length > MAX_SCREENSHOT_BASE64) {
        setError('That picture is too large. Try a screenshot instead.');
        return;
      }
      setScreenshot({ uri: resized.uri, base64: resized.base64 });
    } catch {
      setError('Could not add that picture.');
    }
  };

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      const response = await authenticatedFetch(`${API_BASE_URL}/api/account/problem-report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reportPayload(message, appDetails(), screenshot?.base64 ?? null)),
      });
      if (!response.ok) {
        setError(reportErrorMessage(await response.json().catch(() => null)));
        return;
      }
      setMessage('');
      setScreenshot(null);
      setSent(true);
    } catch {
      setError(reportErrorMessage(null));
    } finally {
      setSending(false);
    }
  };

  return {
    message,
    setMessage,
    screenshot,
    addScreenshot,
    removeScreenshot: () => setScreenshot(null),
    send,
    sending,
    sent,
    error,
    canSend: !sending && message.trim().length >= MIN_MESSAGE_LENGTH,
    clearOutcome: () => {
      setSent(false);
      setError(null);
    },
  };
}
