import test from 'node:test';
import assert from 'node:assert/strict';
import type { AuthChangeEvent } from '@supabase/supabase-js';
import { shouldRegisterPushOnAuthEvent } from './pushRegistration';

test('saves the token after a password sign-in (accounts without an authenticator)', () => {
  assert.equal(shouldRegisterPushOnAuthEvent('SIGNED_IN'), true);
});

test('saves the token again once the two-step code is verified', () => {
  // Before the code the session is not verified and the database refuses the save.
  assert.equal(shouldRegisterPushOnAuthEvent('MFA_CHALLENGE_VERIFIED'), true);
});

test('a sign-in with a code ends with a save after the code, not only before it', () => {
  // The order supabase-js reports for a password sign-in followed by an authenticator code.
  const events: AuthChangeEvent[] = [
    'INITIAL_SESSION',
    'SIGNED_IN',
    'MFA_CHALLENGE_VERIFIED',
    'TOKEN_REFRESHED',
  ];
  const saves = events.filter(shouldRegisterPushOnAuthEvent);
  assert.deepEqual(saves, ['SIGNED_IN', 'MFA_CHALLENGE_VERIFIED']);
  assert.equal(saves.at(-1), 'MFA_CHALLENGE_VERIFIED');
});

test('token refreshes, the initial event, profile changes and sign-out never save', () => {
  const ignored: AuthChangeEvent[] = [
    'INITIAL_SESSION',
    'TOKEN_REFRESHED',
    'USER_UPDATED',
    'PASSWORD_RECOVERY',
    'SIGNED_OUT',
  ];
  for (const event of ignored) {
    assert.equal(shouldRegisterPushOnAuthEvent(event), false, event);
  }
});
