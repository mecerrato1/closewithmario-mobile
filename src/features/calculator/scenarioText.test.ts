import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_IMAGE_BYTES, ScenarioTextError, base64Bytes, newRequestId, previewScenarioText, scenarioTextStatus,
  sendScenarioText, statusMessage, stillSending,
} from './scenarioText';

const target = { leadId: 'lead-1', leadSource: 'meta' as const, scenarioIds: ['s1', 's2'] };

function server(status: number, payload: unknown) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const request = async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(payload), { status });
  };
  return { calls, request };
}

test('the preview asks who gets the text and sends nothing', async () => {
  const { calls, request } = server(200, {
    recipient: { name: 'Sample Buyer', phone: '+15550100' },
    loanOfficer: { name: 'Sample Officer', phone: '+15550101' },
    scenarioNames: ['400k', '425k'],
    defaultCaption: 'Here are two options.',
  });
  const preview = await previewScenarioText(target, request);
  assert.match(calls[0].url, /\/api\/leads\/scenario-mms$/);
  assert.deepEqual(calls[0].body, { action: 'bootstrap', leadId: 'lead-1', leadSource: 'meta', scenarioIds: ['s1', 's2'] });
  assert.equal(preview.recipient.name, 'Sample Buyer');
  assert.equal(preview.defaultCaption, 'Here are two options.');
});

test('a send carries the request id, the caption and the bare picture', async () => {
  const { calls, request } = server(200, { success: true, deliveryStatus: 'image_queued' });
  const delivery = await sendScenarioText(
    { ...target, requestId: 'req-1', caption: '  Two options  ', imageBase64: 'data:image/png;base64,AAAA' },
    request,
  );
  assert.deepEqual(calls[0].body, {
    action: 'send', leadId: 'lead-1', leadSource: 'meta', scenarioIds: ['s1', 's2'],
    requestId: 'req-1', caption: 'Two options', imageBase64: 'AAAA',
  });
  assert.equal(delivery.deliveryStatus, 'image_queued');
  assert.ok(stillSending(delivery.deliveryStatus));
  assert.equal(statusMessage(delivery), 'Sending…');
});

test('nothing is requested for an empty caption or a picture over the limit', async () => {
  const { calls, request } = server(200, {});
  await assert.rejects(sendScenarioText({ ...target, requestId: 'r', caption: ' ', imageBase64: 'AAAA' }, request), /Write a message/);
  const big = 'A'.repeat(Math.ceil((MAX_IMAGE_BYTES + 10) / 3) * 4);
  await assert.rejects(sendScenarioText({ ...target, requestId: 'r', caption: 'Hi', imageBase64: big }, request), /too large/);
  assert.equal(calls.length, 0);
});

test('a refusal says nothing went out; a server failure does not', async () => {
  const refused = server(409, { error: 'The request does not match the earlier attempt.' });
  await assert.rejects(
    sendScenarioText({ ...target, requestId: 'r', caption: 'Hi', imageBase64: 'AAAA' }, refused.request),
    (error: ScenarioTextError) => error.status === 409 && error.mayHaveSent === false && /does not match/.test(error.message),
  );
  const setup = server(503, { error: 'Texting is not set up.', mayHaveSent: false });
  await assert.rejects(
    sendScenarioText({ ...target, requestId: 'r', caption: 'Hi', imageBase64: 'AAAA' }, setup.request),
    (error: ScenarioTextError) => error.mayHaveSent === false,
  );
  const crash = server(500, {});
  await assert.rejects(
    sendScenarioText({ ...target, requestId: 'r', caption: 'Hi', imageBase64: 'AAAA' }, crash.request),
    (error: ScenarioTextError) => error.mayHaveSent === true,
  );
});

test('status reads the delivery, and an unrecognized one is unknown', async () => {
  const { calls, request } = server(200, { deliveryStatus: 'delivered' });
  const delivery = await scenarioTextStatus({ leadId: 'lead-1', leadSource: 'meta', requestId: 'req-1' }, request);
  assert.deepEqual(calls[0].body, { action: 'status', leadId: 'lead-1', leadSource: 'meta', requestId: 'req-1' });
  assert.equal(statusMessage(delivery), 'Delivered.');
  const odd = await scenarioTextStatus({ leadId: 'l', leadSource: 'organic', requestId: 'r' }, server(200, { deliveryStatus: 'new' }).request);
  assert.equal(odd.deliveryStatus, 'unknown');
});

test('request ids are UUIDs and picture sizes are counted without decoding', () => {
  assert.match(newRequestId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(newRequestId(), newRequestId());
  assert.equal(base64Bytes('AAAA'), 3);
  assert.equal(base64Bytes('AAA='), 2);
  assert.equal(base64Bytes('AA=='), 1);
});
