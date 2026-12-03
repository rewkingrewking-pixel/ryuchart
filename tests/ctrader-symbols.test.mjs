import test from 'node:test';
import assert from 'node:assert/strict';
import { listMarkets, history } from '../worker/ctrader.mjs';

test('instrument directory is scoped to an authorized account and only the opened symbol requests bars',async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch', async ()=>{
    const socket=new EventTarget();
    socket.accept=socket.close=()=>{};
    socket.send=text=>{
      const {payloadType:type,clientMsgId,payload}=JSON.parse(text);
      requests.push({type,payload});
      const live=payload.ctidTraderAccountId===219;
      const symbol=type===2114 ? [
        {symbolId:1,symbolName:'XAUUSD.raw'},
        {symbolId:2,symbolName:live?'US STOCK.B':'EUR/USD',description:'Broker symbol'},
        {symbolId:3,symbolName:'hidden',enabled:false}
      ] : [{symbolId:2,digits:5}];
      const data={payloadType:type+1,clientMsgId,payload:type===2137 ? {trendbar:[]} : {symbol}};
      queueMicrotask(()=>socket.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(data)})));
    };
    return {status:101,webSocket:socket};
  });
  const demo={environment:'demo',accountId:218,clientId:'stub',clientSecret:'stub',accessToken:'stub'};
  const live={...demo,environment:'live',accountId:219};
  const symbols=await listMarkets(demo);
  assert.deepEqual(symbols.map(r=>r.ticker),['XAUUSD.raw','EUR/USD']);
  assert.equal(symbols[0].alias,'XAUUSD');
  assert.deepEqual(requests.map(r=>r.type),[2100,2102,2114]);
  await history(demo,'symbol:EUR/USD',1);
  assert.equal(requests.filter(r=>r.type===2114).length,1);
  assert.equal(requests.find(r=>r.type===2137).payload.symbolId,2);
  assert.equal(requests.filter(r=>r.type===2127).length,0);
  assert.equal((await listMarkets(live))[1].ticker,'US STOCK.B');
  await assert.rejects(history(live,'symbol:EUR/USD',1),{code:'symbol'});
  await assert.rejects(history(demo,'symbol:hidden',1),{code:'symbol'});
});
