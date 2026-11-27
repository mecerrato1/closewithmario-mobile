import test from 'node:test';
import assert from 'node:assert/strict';

import { attentionDetail, attentionSections, attentionSummary, parseAdminAttention, type AdminAttentionItem } from './adminAttention';

const counts = { missed_response: 0, unconfirmed: 0, unassigned: 0, delivery_failed: 0 };
const item = (extra: Partial<AdminAttentionItem>): AdminAttentionItem => ({
  kind: 'unconfirmed', leadId: '1', name: 'A', officerName: 'Jane Doe', at: '2026-11-26T19:00:00Z', textTracked: false, ...extra,
});

test('an older or failed answer is not an empty list', () => {
  assert.equal(parseAdminAttention(null), null);
  assert.equal(parseAdminAttention({ items: [], hasMore: false }), null);
  assert.equal(parseAdminAttention({ error: 'Invalid view' }), null);
  assert.ok(parseAdminAttention({ counts, items: [] }));
});

test('never says nothing to do after a failed check', () => {
  assert.equal(attentionSummary({ data: null, loading: false, failed: true }), 'Could not be checked.');
  assert.doesNotMatch(attentionSummary({ data: { counts, items: [] }, loading: false, failed: true }), /No urgent/);
  assert.match(attentionSummary({ data: { counts, items: [] }, loading: false, failed: false }), /^No urgent/);
});

test('lists only the kinds that have something, and says when more exist', () => {
  const sections = attentionSections({ counts: { ...counts, unconfirmed: 12, missed_response: 1 }, items: [item({})] });
  assert.deepEqual(sections.map((section) => section.heading), [
    'First call is past due · newest 0 of 1',
    'Make sure the loan officer knows · newest 1 of 12',
  ]);
});

test('says what happened to the assignment text', () => {
  assert.match(attentionDetail(item({})), /^→ Jane Doe · No tracked text · Nov 26/);
  assert.match(attentionDetail(item({ textTracked: true })), /Text not confirmed delivered/);
  assert.doesNotMatch(attentionDetail(item({ kind: 'unassigned', officerName: null })), /text|→/i);
});
