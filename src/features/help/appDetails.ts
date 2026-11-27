import { Platform } from 'react-native';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import type { AppDetails } from './problemReport';

/** Read from the installed app: app.json does not hold the build number EAS assigns. */
export function appDetails(): AppDetails {
  return {
    version: Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? 'Unknown',
    build: Application.nativeBuildVersion,
    device: Device.modelName,
    system: `${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${Device.osVersion ?? Platform.Version}`,
  };
}
