import test from 'node:test';
import assert from 'node:assert/strict';
import { openingTab } from './openingTab';

test('leads not reached yet open on Info, others on Activity', () => {
  for (const status of [null, undefined, '', 'new', 'attempting_contact']) assert.equal(openingTab(status), 'info');
  for (const status of ['contacted', 'qualified', 'pre_approved', 'in_process', 'closed', 'unqualified']) {
    assert.equal(openingTab(status), 'activity');
  }
});
