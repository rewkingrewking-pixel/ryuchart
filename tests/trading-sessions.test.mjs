import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const code=readFileSync(new URL('../dist/market-sessions.js',import.meta.url),'utf8');
const { sessionsOnDay,sessionBarEdge }=runInNewContext(code+'\n;({sessionsOnDay,sessionBarEdge})');
function hours(date) {
  const day=Date.parse(date+'T00:00:00Z')/1000;
  return Array.from(sessionsOnDay(day),s=>[(s.start-day)/3600,(s.end-day)/3600]);
}
test('trading session boundaries follow local DST, including weeks when New York and London differ',()=>{
  assert.deepEqual(hours('2026-01-05'),[[0,9],[8,17],[13,22]]);
  assert.deepEqual(hours('2026-03-16'),[[0,9],[8,17],[12,21]]);
  assert.deepEqual(hours('2026-06-01'),[[0,9],[7,16],[12,21]]);
  assert.deepEqual(hours('2026-12-05'),[]);
});
test('session boundaries use fractions of a candle and collapse closed-market gaps',()=>{
  const bars=[{time:0},{time:3600},{time:72000}];
  assert.equal(sessionBarEdge(0,bars,3600),-.5);
  assert.equal(sessionBarEdge(1800,bars,3600),0);
  assert.equal(sessionBarEdge(10800,bars,3600),1.5);
  assert.equal(sessionBarEdge(57600,bars,3600),1.5);
  assert.equal(sessionBarEdge(72000,bars,3600),1.5);
});
