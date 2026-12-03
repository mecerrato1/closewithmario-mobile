import { test } from 'node:test';
import assert from 'node:assert/strict';

import { nurtureReasonProblem, nurtureRequestBody, readNurtureReply, saveLeadNurture } from './leadNurture';

const ID = '00000000-0000-4000-8000-000000000001';
const okBody = {
  leadId: ID,
  leadSource: 'organic',
  oldStatus: 'gathering_docs',
  changedAt: '2026-12-03T17:00:00Z',
  lead: {
    status: 'nurturing',
    is_tracked: false,
    tracking_reason: null,
    status_updated_at: '2026-12-03T17:00:00Z',
    last_touched_at: '2026-12-03T17:00:00Z',
  },
};

test('reason length rules match the server', () => {
  assert.ok(nurtureReasonProblem('  ab  '));
  assert.equal(nurtureReasonProblem('Lease ends in six months.'), null);
  assert.ok(nurtureReasonProblem('x'.repeat(1001)));
});

test('request body has only the fields the server accepts, reason trimmed', () => {
  assert.deepEqual(nurtureRequestBody(ID, 'meta', '  Waiting on tax refund  '), {
    action: 'nurture',
    leadId: ID,
    source: 'meta',
    reason: 'Waiting on tax refund',
  });
});

test('a confirmed reply returns the saved fields', () => {
  const reply = readNurtureReply(true, okBody, ID, 'organic');
  assert.ok('lead' in reply);
  assert.equal(reply.lead.status, 'nurturing');
});

test('a reply for another lead or source is not trusted', () => {
  assert.ok('error' in readNurtureReply(true, { ...okBody, leadId: 'other' }, ID, 'organic'));
  assert.ok('error' in readNurtureReply(true, okBody, ID, 'meta'));
  assert.ok('error' in readNurtureReply(true, { ...okBody, lead: { ...okBody.lead, status: 'gathering_docs' } }, ID, 'organic'));
  assert.ok('error' in readNurtureReply(true, null, ID, 'organic'));
});

test("a server refusal shows the server's message", () => {
  const reply = readNurtureReply(false, { error: 'Lead status changed. Refresh and try again.' }, ID, 'organic');
  assert.deepEqual(reply, { error: 'Lead status changed. Refresh and try again.' });
  assert.ok('error' in readNurtureReply(false, null, ID, 'organic'));
});

test('a network failure becomes a readable error', async () => {
  const reply = await saveLeadNurture(async () => { throw new Error('offline'); }, 'https://x', ID, 'organic', 'reason');
  assert.ok('error' in reply);
});

test('posts to the update endpoint with the nurture action', async () => {
  let seen: { url: string; body: string } | null = null;
  const reply = await saveLeadNurture(
    async (url, init) => {
      seen = { url, body: init.body };
      return { ok: true, json: async () => okBody };
    },
    'https://www.example.com',
    ID,
    'organic',
    'Lease ends in six months.'
  );
  assert.ok('lead' in reply);
  assert.equal(seen!.url, 'https://www.example.com/api/leads/update');
  assert.equal(JSON.parse(seen!.body).action, 'nurture');
});
