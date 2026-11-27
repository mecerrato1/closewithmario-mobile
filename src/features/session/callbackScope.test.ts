import test from 'node:test';
import assert from 'node:assert/strict';
import { callbacksForWorkspace } from './callbackScope';
import type { Workspace } from './workspace';

const base: Workspace = {
  userId: 'u', assistantId: 'a', hasOwn: true, mode: 'own', loId: 'all',
  assisted: [
    { id: 'jane', name: 'Jane', canCreateLeads: true },
    { id: 'john', name: 'John', canCreateLeads: true },
  ],
};
const callbacks = [
  { id: 'mine', lead_id: '1' },
  { id: 'janes', lead_id: '2' },
  { id: 'johns', meta_ad_id: '3' },
  { id: 'note' },
  { id: 'unknown', lead_id: '9' },
];
const owners = { 'lead:1': 'me', 'lead:2': 'jane', 'meta:3': 'john' };
const ids = (workspace: Workspace) => callbacksForWorkspace(callbacks, owners, workspace).map((c) => c.id);

test('people who assist nobody see every callback', () => {
  assert.equal(ids({ ...base, assisted: [] }).length, callbacks.length);
});

test('My leads hides callbacks on assisted loan officers’ leads', () => {
  assert.deepEqual(ids(base), ['mine', 'note', 'unknown']);
});

test('Assisting shows their callbacks, narrowing to the picked officer', () => {
  assert.deepEqual(ids({ ...base, mode: 'assisting' }), ['janes', 'johns', 'unknown']);
  assert.deepEqual(ids({ ...base, mode: 'assisting', loId: 'john' }), ['johns', 'unknown']);
});

test('an assistant with no leads of their own keeps lead-less reminders', () => {
  assert.deepEqual(ids({ ...base, hasOwn: false, mode: 'assisting' }), ['janes', 'johns', 'note', 'unknown']);
});
