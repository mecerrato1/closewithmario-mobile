import test from 'node:test';
import assert from 'node:assert/strict';
import { slopFor } from './touchSlop';

test('a button at least 44 points each way gets no extra touch area', () => {
  assert.equal(slopFor(44, 44), undefined);
  assert.equal(slopFor(300, 50), undefined);
});

test('a small button is padded out to 44 points', () => {
  assert.deepEqual(slopFor(24, 24), { top: 10, bottom: 10, left: 10, right: 10 });
  assert.deepEqual(slopFor(200, 30), { top: 7, bottom: 7, left: 0, right: 0 });
});

test('no side gets more than 12 points', () => {
  assert.deepEqual(slopFor(10, 10), { top: 12, bottom: 12, left: 12, right: 12 });
});
