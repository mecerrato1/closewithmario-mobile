import { Alert, Linking } from 'react-native';
import { PRIVACY_URL } from './problemReport';

export function openPrivacyPolicy() {
  Linking.openURL(PRIVACY_URL).catch(() => Alert.alert('Could not open the page', PRIVACY_URL));
}
