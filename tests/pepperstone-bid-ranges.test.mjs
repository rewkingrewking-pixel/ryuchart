import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

function marketData() {
  const sources=['chart-periods','pepperstone-feed'].map(name=>
    readFileSync(new URL('../dist/'+name+'.js',import.meta.url),'utf8'));
  return runInNewContext(sources.join('\n')+
    '\n({rememberBid,recentBidRanges,setPepperstoneBar,periodStart})');
}

test('observed Bid extremes survive overlapping history and resampling without crossing bucket or symbol boundaries',()=>{
  const {rememberBid,recentBidRanges,setPepperstoneBar,periodStart}=marketData();
  const t=periodStart(Math.floor(Date.now()/1000),'5m')-60;
  const source={market:'gold',period:'1m',bidRanges:new Map()};
  for (const [offset,price] of [[1,4410],[2,4399],[3,4405],[61,4414]]) {
    rememberBid(source,t+offset,price);
  }
  for (const period of ['1m','5m','15m']) {
    const feed={period,bidRanges:recentBidRanges('gold',period),bars:[]};
    const snapshot={time:periodStart(t,period),open:4403,high:4407,low:4401,close:4404,volume:75};
    setPepperstoneBar(feed,snapshot);
    setPepperstoneBar(feed,snapshot);
    assert.equal(feed.bars.length,1);
    const [bar]=feed.bars;
    assert.equal(bar.high,periodStart(t+61,period)===snapshot.time?4414:4410);
    assert.equal(bar.low,4399);
    assert.equal(bar.volume,75);
    assert.equal(bar.close,4404);
    assert.equal(bar.open,4403);
  }
  assert.equal(recentBidRanges('index','1m').size,0);
});

test('intraday preview only resamples recently received bars for the same market and drops a partial first bucket',()=>{
  const files=['chart-periods','pepperstone-feed'].map(name=>readFileSync(new URL('../dist/'+name+'.js',import.meta.url),'utf8'));
  const {remember,preview}=runInNewContext(files.join('\n')+'\n;({remember:rememberPepperstoneBars,preview:previewFromRecentPeriods})',
    {assets:{gold:{digits:2}}});
  const row=(t,p)=>({time:t,open:p,high:p+2,low:p-1,close:p+1,volume:2});
  const feed={market:'gold',profile:'demo-1',period:'1m',historyReceived:true,lastUpdate:0,historyAt:Date.now(),
    bars:Array.from({length:9},(_,i)=>row(60*(1+i),10+i))};
  remember(feed);
  const result=preview('gold','5m');
  assert.deepEqual({...result.bars[0]},{time:300,open:14,high:20,low:13,close:19,volume:10});
  assert.equal(result.bars.length,1);
  assert.equal(preview('silver','5m'),null);
  assert.equal(preview('gold','1m'),null);
  assert.equal(preview('gold','1D'),null);
  remember({...feed,period:'1h'});
  assert.equal(preview('gold','5m').bars.length,1);
  remember({...feed,historyAt:1});
  assert.equal(preview('gold','5m'),null);
});

test('a refresh preview only reads recent candles for the confirmed account, instrument and timeframe',()=>{
  const files=['chart-periods','pepperstone-feed'].map(name=>readFileSync(new URL('../dist/'+name+'.js',import.meta.url),'utf8'));
  const row={scope:'account-a',market:'gold',tf:'1h',period:'1h',savedAt:Date.now(),digits:2,
    bars:[{time:3600,open:10,high:12,low:9,close:11,volume:7}]};
  let stored=JSON.stringify(row);
  const sessionStorage={getItem:()=>stored,removeItem:()=>{stored=null;}};
  const directoryState={cacheScope:'account-a'};
  const {readTabSnapshot,forgetTabSnapshot}=runInNewContext(files.join('\n')+'\n;({readTabSnapshot,forgetTabSnapshot})',{sessionStorage,directoryState});
  const read=()=>readTabSnapshot('gold','1h','1h');
  assert.equal(read().fromTab,true);
  assert.equal(readTabSnapshot('silver','1h','1h'),null);
  assert.equal(readTabSnapshot('gold','2h','1h'),null);
  directoryState.cacheScope='account-b';
  assert.equal(read(),null);
  directoryState.cacheScope='account-a';
  for (const invalid of [{savedAt:Date.now()-301000},{bars:[]},{bars:[row.bars[0],row.bars[0]]},{digits:80}]) {
    stored=JSON.stringify({...row,...invalid});
    assert.equal(read(),null);
  }
  stored=JSON.stringify(row);
  forgetTabSnapshot({market:'gold',period:'1h'});
  assert.equal(read(),null);
});
