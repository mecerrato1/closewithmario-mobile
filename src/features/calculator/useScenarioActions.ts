// What the refinance and 2nd lien screens do the same way: today's rates, saving to
// the lead, and copying or texting the summary.
import { useEffect, useState } from 'react';
import { Alert, Clipboard, Linking, Platform } from 'react-native';
import { hapticError, hapticSuccess } from '../../lib/haptics';
import { fetchRates, type RateData } from '../../utils/rateService';

export function useRates() {
  const [rates, setRates] = useState<RateData | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    fetchRates()
      .then((data) => active && setRates(data))
      .catch((error) => console.error('Failed to fetch rates:', error))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);
  return { rates, loading };
}

/** Runs a save once at a time, closing on success and saying why on failure. */
export function useSave(save: () => Promise<void>, onSaved: () => void) {
  const [saving, setSaving] = useState(false);
  const run = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await save();
      hapticSuccess();
      onSaved();
    } catch (error: any) {
      hapticError();
      Alert.alert('Not saved', error?.message || 'The scenario could not be saved. Try again.');
    } finally {
      setSaving(false);
    }
  };
  return { saving, run };
}

export function copyMessage(message: string) {
  Clipboard.setString(message);
  Alert.alert('Copied', 'Results copied to the clipboard.');
}

/** Opens the phone's own messaging app with the summary written. Nothing is sent from here. */
export async function textMessage(message: string) {
  const body = encodeURIComponent(message);
  try {
    await Linking.openURL(Platform.OS === 'ios' ? `sms:&body=${body}` : `sms:?body=${body}`);
  } catch (error) {
    console.log('Error opening SMS:', error);
    Alert.alert('Unable to send', 'Could not open the messaging app.');
  }
}
