import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeTicks } from '../worker/ctrader.mjs';

const timestamp = 1795699460000;

test('cTrader index tick deltas reconstruct full Bid prices before resampling seconds', () => {
  const tickData = [
    { timestamp, tick: 5791810000 },
    { timestamp: -450, tick: 40000 },
    { timestamp: -300, tick: -250000 },
    { timestamp: 0, tick: 0 },
    { timestamp: -350, tick: 100000 }
  ];
  const ticks = decodeTicks(tickData, 1);

  assert.deepEqual(ticks, [
    { time: timestamp, price: 57918.1 },
    { time: timestamp - 450, price: 57918.5 },
    { time: timestamp - 750, price: 57916 },
    { time: timestamp - 750, price: 57916 },
    { time: timestamp - 1100, price: 57917 }
  ]);
  const prices = ticks.map(row => row.price);
  assert.ok(Math.min(...prices) > 57900);
  assert.ok(Math.max(...prices) < 57950);
});

test('each history page starts from its own absolute Bid and preserves gold decimals', () => {
  const recent = decodeTicks([
    { timestamp: String(timestamp), tick: '356810000' },
    { timestamp: '-320', tick: '-3000' }
  ], 2);
  const older = decodeTicks([
    { timestamp: timestamp - 400, tick: 356811000 },
    { timestamp: -20, tick: -2000 }
  ], 2);
  assert.deepEqual([...older, ...recent].map(row => row.price), [3568.11, 3568.09, 3568.1, 3568.07]);
});

test('malformed deltas break the chain instead of emitting standalone prices', () => {
  const ticks = decodeTicks([
    { timestamp, tick: 2622600000 },
    { timestamp: -200, tick: null },
    { timestamp: -100, tick: 70000 }
  ], 1);
  assert.deepEqual(ticks, [{ time: timestamp, price: 26226 }]);
});
