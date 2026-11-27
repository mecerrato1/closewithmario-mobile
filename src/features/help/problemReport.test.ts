import test from 'node:test';
import assert from 'node:assert/strict';
import { reportErrorMessage, reportPayload, versionLabel } from './problemReport';

const details = { version: '1.4.0', build: '155', device: 'iPhone 16 Pro', system: 'iOS 26.1' };

test('version label includes the build when there is one', () => {
  assert.equal(versionLabel(details), '1.4.0 (155)');
  assert.equal(versionLabel({ version: '1.4.0', build: null }), '1.4.0');
});

test('report carries the trimmed message, app details and optional screenshot', () => {
  assert.deepEqual(reportPayload('  The list is blank \n', details, null), { message: 'The list is blank', app: details });
  assert.equal(reportPayload('The list is blank', details, 'abc=').screenshot, 'abc=');
});

test('missing phone details are sent as empty text, which the server accepts', () => {
  const { app } = reportPayload('The list is blank', { ...details, build: null, device: null }, null);
  assert.deepEqual([app.build, app.device], ['', '']);
});

test('shows the server reason, or the support address when there is none', () => {
  assert.equal(reportErrorMessage({ error: 'Too many reports.' }), 'Too many reports.');
  assert.match(reportErrorMessage(null), /info@agentloconnect\.com/);
});
