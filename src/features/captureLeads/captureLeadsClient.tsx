import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { authenticatedFetch } from '../../lib/authenticatedFetch';
import { CRM_API_BASE_URL } from '../leads/crmLeadApi';
import { TEXT_MAX_SCALE } from '../../brand/layout';
import { CaptureLeadsError, createCaptureLeadsApi, type CaptureFetch, type CaptureLeadsApi } from './captureLeadsApi';
import { cs } from './captureLeadsStyles';

type Fixtures = typeof import('./captureLeadsFixtures');

let api: CaptureLeadsApi | null = null;
let fixtures: Fixtures | null | undefined;
let fixtureApi: ReturnType<Fixtures['createFixtureCaptureLeadsApi']> | null = null;

/**
 * The sample data, only in a development build started with EXPO_PUBLIC_CAPTURE_LEADS_FIXTURES=1.
 * It is required inside the __DEV__ branch so release builds leave the module out entirely.
 */
export function captureFixtures(): Fixtures | null {
  if (__DEV__) {
    if (fixtures === undefined) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      fixtures = process.env.EXPO_PUBLIC_CAPTURE_LEADS_FIXTURES === '1' ? (require('./captureLeadsFixtures') as Fixtures) : null;
    }
    return fixtures;
  }
  return null;
}

/** The in-memory sample API. Only called when captureFixtures() returned the module. */
export function fixtureCaptureApi() {
  const module = captureFixtures();
  if (!module) throw new Error('Capture Leads sample data is off.');
  if (!fixtureApi) fixtureApi = module.createFixtureCaptureLeadsApi();
  return fixtureApi;
}

/** The real API with the signed-in user's token, or sample data in a development build that asks for it. */
export function captureLeadsApi(): CaptureLeadsApi {
  if (captureFixtures()) return fixtureCaptureApi();
  if (!api) api = createCaptureLeadsApi(authenticatedFetch as unknown as CaptureFetch, CRM_API_BASE_URL);
  return api;
}

export function asCaptureError(error: unknown): CaptureLeadsError {
  if (error instanceof CaptureLeadsError) return error;
  return new CaptureLeadsError((error as Error)?.message || 'Something went wrong. Try again.', 'rejected', null);
}

/** The server's message as-is, with Retry for temporary failures and Sign in again for an expired session. */
export function CaptureErrorBox({
  error,
  onRetry,
  onSignIn,
  retrying = false,
}: {
  error: CaptureLeadsError;
  onRetry?: () => void;
  onSignIn?: () => void;
  retrying?: boolean;
}) {
  return (
    <View style={cs.errorBox} accessibilityRole="alert">
      <Text style={cs.errorText} maxFontSizeMultiplier={TEXT_MAX_SCALE}>{error.message}</Text>
      {error.retryable && onRetry ? (
        <TouchableOpacity
          accessibilityRole="button"
          style={[cs.button, cs.secondary, retrying && cs.disabled]}
          onPress={onRetry}
          disabled={retrying}
        >
          {retrying ? <ActivityIndicator color="#334155" /> : <Text style={cs.secondaryText}>Retry</Text>}
        </TouchableOpacity>
      ) : null}
      {error.kind === 'signin' && onSignIn ? (
        <TouchableOpacity accessibilityRole="button" style={[cs.button, cs.secondary]} onPress={onSignIn}>
          <Text style={cs.secondaryText}>Sign in again</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
