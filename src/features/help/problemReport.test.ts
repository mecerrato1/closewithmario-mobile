import test from 'node:test';
import assert from 'node:assert/strict';
import { problemReportUrl, versionLabel } from './problemReport';

const details = { version: '1.4.0', build: '155', device: 'iPhone 16 Pro', system: 'iOS 26.1' };

test('version label includes the build when there is one', () => {
  assert.equal(versionLabel(details), '1.4.0 (155)');
  assert.equal(versionLabel({ version: '1.4.0', build: null }), '1.4.0');
});

test('problem report is addressed to support and carries the app and phone details', () => {
  const url = problemReportUrl(details);
  assert.ok(url.startsWith('mailto:info@agentloconnect.com?subject=App%20problem%20report&body='));
  const body = decodeURIComponent(url.split('&body=')[1]);
  assert.match(body, /App: 1\.4\.0 \(155\)\r\nDevice: iPhone 16 Pro\r\nSystem: iOS 26\.1$/);
  // Mail apps show "+" literally, so spaces must be percent-encoded.
  assert.ok(!url.includes('+'));
});

test('problem report still works when the phone model is unavailable', () => {
  const body = decodeURIComponent(problemReportUrl({ ...details, device: null }));
  assert.match(body, /Device: Unknown/);
});
