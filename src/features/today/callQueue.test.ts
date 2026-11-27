import test from 'node:test';
import assert from 'node:assert/strict';

import { availableBucket, callbackWhen, callListRequest, callQueuePath, ownerLabel, callReason, callSection, parseCallQueuePage, type CallQueueItem } from './callQueue';

const item = (extra: Partial<CallQueueItem>): CallQueueItem => ({
  leadId: '1', leadSource: 'organic', name: 'A', phone: '3050000000', status: 'new',
  reason: 'Callback overdue', priority: 1, bucket: 'overdue', nextFollowUpAt: null, ...extra,
});

test('asks the website endpoint with the same parameters', () => {
  assert.equal(
    callQueuePath({ scope: 'mine', bucket: 'all', timeZone: 'America/New_York', limit: 3, offset: 0 }),
    '/api/crm/call-queue?scope=mine&bucket=all&timeZone=America%2FNew_York&checkIns=separate&limit=3&offset=0'
  );
  assert.match(
    callQueuePath({ scope: 'all', bucket: 'overdue', timeZone: 'UTC', limit: 50, offset: 50, loanOfficerId: 'abc' }),
    /scope=all&bucket=overdue.*offset=50&loId=abc/
  );
});

test('rejects anything that is not a call list', () => {
  assert.equal(parseCallQueuePage(null), null);
  assert.equal(parseCallQueuePage({ error: 'mfa_required' }), null);
  assert.deepEqual(parseCallQueuePage({ items: [], total: 0 })?.counts.follow_up, 0);
});

test('groups like the website', () => {
  assert.equal(callSection(item({})), 'Missed callbacks');
  assert.equal(callSection(item({ priority: 5 })), 'Older missed callbacks');
  assert.equal(callSection(item({ bucket: 'reply_needed' })), 'Waiting for a reply');
  assert.equal(callSection(item({ callWindowUntil: '2026-11-25T22:00:00Z' })), 'Call window open');
});

test('words the reason, preferring an open call window', () => {
  const window = { callWindowUntil: '2026-11-25T22:00:00Z', callWindowTimeZone: 'America/New_York' };
  assert.match(callReason(item({ ...window, reason: 'Call window open' })), /^Call window open until 5:00/);
  assert.equal(callReason(item({ ...window, reason: 'Program follow-up due' })), 'Program follow-up due');
  assert.equal(callReason(item({ ...window, callWindowOpen: false })), 'Callback overdue');
});

test('shows the scheduled callback time only when there is one', () => {
  assert.equal(callbackWhen(item({})), null);
  assert.match(callbackWhen(item({ nextFollowUpAt: '2026-11-03T19:00:00Z' })) ?? '', /^Callback Nov 3/);
});

test('always asks for check-ins to be kept separate', () => {
  for (const bucket of ['all', 'overdue', 'check_in'] as const) {
    assert.match(callQueuePath({ scope: 'mine', bucket, timeZone: 'UTC', limit: 3, offset: 0 }), /checkIns=separate/);
  }
});

test('keeps the check-in count only when the server sends one', () => {
  assert.equal(parseCallQueuePage({ items: [], total: 0, counts: { check_in: 4 } })?.counts.check_in, 4);
  assert.equal(parseCallQueuePage({ items: [], total: 0, counts: { check_in: 0 } })?.counts.check_in, 0);
  const older = parseCallQueuePage({ items: [], total: 0, counts: {} });
  assert.equal(older && 'check_in' in older.counts, false);
  assert.equal(availableBucket('check_in', undefined), 'all');
  assert.equal(availableBucket('check_in', 0), 'check_in');
  assert.equal(availableBucket('overdue', undefined), 'overdue');
});

test('words check-ins with the server reason', () => {
  const quiet = item({ bucket: 'check_in', reason: 'No contact in 30 days', callWindowUntil: '2026-11-25T22:00:00Z', callWindowTimeZone: 'UTC' });
  assert.equal(callSection(quiet), 'Worth checking in');
  assert.equal(callReason(quiet), 'No contact in 30 days');
});

test('names the loan officer only when the server says who', () => {
  assert.equal(ownerLabel(item({ ownerName: 'Jane Doe' })), 'Loan officer: Jane Doe');
  assert.equal(ownerLabel(item({ ownerName: null })), 'Unassigned');
  assert.equal(ownerLabel(item({})), null);
});

test('a super admin sees their own calls unless a loan officer is picked', () => {
  const admin = { superAdmin: true, pickedLoanOfficer: null, assisting: false, hasOwnSwitch: false, assistedLoanOfficerId: null };
  const own = { hasProfile: true, assists: false };
  assert.deepEqual(callListRequest({ ...admin, ownPipeline: own }), { state: 'list', scope: 'mine', loanOfficerId: null });
  assert.deepEqual(callListRequest({ ...admin, ownPipeline: { hasProfile: true, assists: true } }), { state: 'list', scope: 'own', loanOfficerId: null });
  assert.deepEqual(callListRequest({ ...admin, ownPipeline: { hasProfile: false, assists: false } }), { state: 'none' });
  assert.deepEqual(callListRequest({ ...admin, ownPipeline: null }), { state: 'checking' });
  assert.deepEqual(callListRequest({ ...admin, ownPipeline: null, pickedLoanOfficer: 'abc' }), { state: 'list', scope: 'all', loanOfficerId: 'abc' });
  assert.deepEqual(callListRequest({ ...admin, ownPipeline: own, pickedLoanOfficer: 'unassigned' }), { state: 'list', scope: 'mine', loanOfficerId: null });
});

test('everyone else follows the My leads / Assisting switch', () => {
  const base = { superAdmin: false, pickedLoanOfficer: null, ownPipeline: null, assisting: false, hasOwnSwitch: false, assistedLoanOfficerId: null };
  assert.deepEqual(callListRequest(base), { state: 'list', scope: 'mine', loanOfficerId: null });
  assert.deepEqual(callListRequest({ ...base, hasOwnSwitch: true }), { state: 'list', scope: 'own', loanOfficerId: null });
  assert.deepEqual(callListRequest({ ...base, assisting: true, assistedLoanOfficerId: 'jane' }), { state: 'list', scope: 'assisting', loanOfficerId: 'jane' });
});
