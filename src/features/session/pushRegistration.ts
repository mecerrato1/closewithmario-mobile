import type { AuthChangeEvent } from '@supabase/supabase-js';

/**
 * Whether an auth change should save this device's push token.
 *
 * SIGNED_IN covers accounts without an authenticator. For accounts with one,
 * the database refuses the save until the session is verified with a code, so
 * the token is saved again on MFA_CHALLENGE_VERIFIED. Token refreshes and the
 * initial event must not re-register the device. Saving twice is harmless: the
 * token is upserted on (user_id, push_token).
 */
export function shouldRegisterPushOnAuthEvent(event: AuthChangeEvent): boolean {
  return event === 'SIGNED_IN' || event === 'MFA_CHALLENGE_VERIFIED';
}
