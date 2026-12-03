import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../dist/position-labels.js', import.meta.url), 'utf8');
const {positionDefaults,positionMetrics} = runInNewContext(source + '\n({positionDefaults,positionMetrics})');

function position(side,prices,settings) {
  return positionMetrics(side,prices.map(price=>({price})),{...positionDefaults,...settings});
}

test('position amounts use risk-sized lots in both directions', () => {
  const long=position('long',[3739.61,3632.45,3868.21],{positionSizing:'lots',positionRiskPercent:25});
  const short=position('short',[3736.93,3806.59,3640.49],{positionSizing:'lots'});
  assert.equal(long.targetAmount.toFixed(2),'1300.02');
  assert.equal(long.stopAmount.toFixed(2),'750.00');
  assert.equal(short.targetAmount.toFixed(2),'1013.84');
  assert.equal(short.stopAmount.toFixed(2),'990.00');
});

test('leverage caps lot-based exposure and legacy quantity steps are retained', () => {
  const limited=position('long',[100,95,110],{
    positionSizing:'lots',positionLotSize:10,positionLeverage:1,positionRiskPercent:25
  });
  assert.equal(limited.quantity,1);
  assert.equal(limited.stopAmount,950);
  const legacy=position('long',[100,93,110],{positionQtyStep:.5});
  assert.equal(legacy.quantity,1);
  assert.equal(legacy.stopAmount,993);
});
