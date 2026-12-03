import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHistoryEnd } from '../worker/ctrader.mjs';

const now = 1795699460000;

test('history end defaults to the current time when the client does not page back', () => {
  assert.equal(parseHistoryEnd(null, now), now);
});

test('history end accepts a past millisecond timestamp used to page back', () => {
  assert.equal(parseHistoryEnd(String(now - 3600000), now), now - 3600000);
});

test('history end rejects values that are not plain positive timestamps', () => {
  for (const value of ['', '0', '-5', '12.5', '1e12', 'abc', '9'.repeat(16), String(now + 3600000)]) {
    assert.equal(parseHistoryEnd(value, now), null, value);
  }
});
