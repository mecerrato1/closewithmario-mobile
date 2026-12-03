import { test } from 'node:test';
import assert from 'node:assert/strict';

import { aiConsentKey, hasAiConsent, recordAiConsent, type ConsentStore } from './aiConsent';

function memoryStore(): ConsentStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    async getItem(key) {
      return data.get(key) ?? null;
    },
    async setItem(key, value) {
      data.set(key, value);
    },
  };
}

test('no consent until it is recorded', async () => {
  const store = memoryStore();
  assert.equal(await hasAiConsent(store, 'user-a'), false);
  await recordAiConsent(store, 'user-a');
  assert.equal(await hasAiConsent(store, 'user-a'), true);
});

test('consent belongs to one account only', async () => {
  const store = memoryStore();
  await recordAiConsent(store, 'user-a');
  assert.equal(await hasAiConsent(store, 'user-b'), false);
});

test('no account means no consent and nothing stored', async () => {
  const store = memoryStore();
  await recordAiConsent(store, undefined);
  assert.equal(store.data.size, 0);
  assert.equal(await hasAiConsent(store, undefined), false);
});

test('a storage failure is treated as no consent', async () => {
  const failing: ConsentStore = {
    getItem: async () => {
      throw new Error('storage unavailable');
    },
    setItem: async () => {
      throw new Error('storage unavailable');
    },
  };
  await assert.doesNotReject(recordAiConsent(failing, 'user-a'));
  assert.equal(await hasAiConsent(failing, 'user-a'), false);
});

test('only the exact granted value counts', async () => {
  const store = memoryStore();
  store.data.set(aiConsentKey('user-a'), 'denied');
  assert.equal(await hasAiConsent(store, 'user-a'), false);
});
