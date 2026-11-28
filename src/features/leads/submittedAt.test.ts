import assert from 'node:assert/strict';
import test from 'node:test';

import { submittedAtLabel } from './submittedAt';

const zone = 'America/New_York';
const plain = (value: string | null) => value?.replace(/\s/g, ' ');

test('shows the date and time the lead was submitted, not when it was saved', () => {
  assert.equal(
    plain(submittedAtLabel({ created_time: '2026-11-27T21:12:00Z', created_at: '2026-11-28T15:00:00Z' }, zone)),
    'Nov 27, 2026 at 4:12 PM'
  );
});

test('falls back to the saved time when there is no usable submission time', () => {
  for (const created_time of [undefined, null, '', 'not a date']) {
    assert.equal(
      plain(submittedAtLabel({ created_time, created_at: '2026-11-27T21:12:00Z' }, zone)),
      'Nov 27, 2026 at 4:12 PM'
    );
  }
});

test('shows nothing without any date', () => {
  assert.equal(submittedAtLabel({}), null);
});
