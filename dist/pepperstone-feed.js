'use strict';

const pepperstoneMarkets = {
  'PEPPERSTONE:XAUUSD':'XAUUSD', 'PEPPERSTONE:JPN225':'JPN225', 'PEPPERSTONE:NAS100':'NAS100'
};

function isPepperstoneMarket(market=symbol) {
  return Object.hasOwn(pepperstoneMarkets,market) || isAccountSymbol(market);
}

function providerSymbol(code) {
  return pepperstoneMarkets[code] ?? 'symbol:'+code.slice(ctraderPrefix.length);
}
addTimeframe('4m');
const pepperstonePeriods = ['1m','2m','3m','4m','5m','10m','15m','30m','1h','4h','12h','1D','1W','1M'];
let pepperstoneFeed = null;
let lastCtraderProfile = null;
const pepperstoneCache = new Map();
// Keep recent observed Bid ranges at one-second resolution, scoped to this market and session.
const pepperstoneBids = new Map();
const bidWindowSeconds = 15 * 60;
const pepperstoneCacheLimit = 24;

function collectBidRange(ranges,time,bar) {
  const range=ranges.get(time);
  if (range) {
    range.high=Math.max(range.high,bar.high);
    range.low=Math.min(range.low,bar.low);
    range.close=bar.close;
  } else ranges.set(time,{...bar,time});
}

function rememberBid(feed,seconds,price) {
  let recent=pepperstoneBids.get(feed.market);
  if (!recent) pepperstoneBids.set(feed.market,recent=new Map());
  const bar={open:price,high:price,low:price,close:price,volume:null};
  collectBidRange(recent,seconds,bar);
  collectBidRange(feed.bidRanges,periodStart(seconds,feed.period),bar);
  for (const time of recent.keys()) {
    if (time>seconds-bidWindowSeconds) break;
    recent.delete(time);
  }
  if (feed.bidRanges.size>bidWindowSeconds) feed.bidRanges.delete(feed.bidRanges.keys().next().value);
}

function includeBidRange(bar,observed) {
  if (!observed) return bar;
  return {...bar,high:Math.max(bar.high,observed.high),low:Math.min(bar.low,observed.low)};
}

function recentBidRanges(market,period) {
  const ranges=new Map();
  for (const [time,bar] of pepperstoneBids.get(market) ?? []) {
    if (time*1000>=Date.now()-bidWindowSeconds*1000) collectBidRange(ranges,periodStart(time,period),bar);
  }
  return ranges;
}
const pepperstoneCacheLifetime = 15 * 60 * 1000;
const pepperstoneMaxBars = 30000;
const pepperstoneOlderEdge = 30;

function pepperstoneCacheKey(market,period) {
  return market+'|'+period;
}

function rememberPepperstoneBars(feed) {
  if (!feed.historyReceived || !feed.bars.length) return;
  const key=pepperstoneCacheKey(feed.market,feed.period);
  pepperstoneCache.delete(key);
  pepperstoneCache.set(key,{market:feed.market,period:feed.period,bars:feed.bars.slice(feed.seconds?-600:-1000), digits:assets[feed.market].digits, savedAt:Math.max(feed.lastUpdate,feed.historyAt)});
  if (pepperstoneCache.size>pepperstoneCacheLimit) {
    pepperstoneCache.delete(pepperstoneCache.keys().next().value);
  }
}

function cachedPepperstoneBars(market,period) {
  const key=pepperstoneCacheKey(market,period);
  const cached=pepperstoneCache.get(key);
  if (cached && Date.now()-cached.savedAt < pepperstoneCacheLifetime) return cached;
  pepperstoneCache.delete(key);
  return null;
}

const tabSnapshotKey='ctrader-last-candles-v1';

function saveTabSnapshot() {
  const feed=pepperstoneFeed;
  const scope=directoryState.cacheScope;
  if (!scope || !feed?.historyReceived || !feed.bars.length || feed.profile!==directoryState.profile) return;
  const snapshot={scope,market:feed.market,tf:feed.tf,period:feed.period,
    savedAt:Math.max(feed.historyAt,feed.lastUpdate),digits:assets[feed.market].digits,bars:feed.bars.slice(-300)};
  try { sessionStorage.setItem(tabSnapshotKey,JSON.stringify(snapshot)); } catch {}
}

function forgetTabSnapshot(feed) {
  try {
    const row=JSON.parse(sessionStorage.getItem(tabSnapshotKey));
    if (row?.scope===directoryState.cacheScope && row.market===feed.market && row.period===feed.period) {
      sessionStorage.removeItem(tabSnapshotKey);
    }
  } catch {}
}

function readTabSnapshot(market,tf,period) {
  if (!directoryState.cacheScope) return null;
  try {
    const row=JSON.parse(sessionStorage.getItem(tabSnapshotKey));
    if (!row || row.scope!==directoryState.cacheScope || row.market!==market || row.tf!==tf || row.period!==period ||
        !Number.isSafeInteger(row.savedAt) || row.savedAt>Date.now()+1000 || Date.now()-row.savedAt>300000 ||
        !Number.isInteger(row.digits) || row.digits<0 || row.digits>10 || !Array.isArray(row.bars) || !row.bars.length || row.bars.length>300) return null;
    if (!row.bars.every((b,i)=>b && Number.isSafeInteger(b.time) && (!i || row.bars[i-1].time<b.time) &&
        [b.open,b.high,b.low,b.close].every(Number.isFinite) && b.low<=Math.min(b.open,b.close) && b.high>=Math.max(b.open,b.close))) return null;
    return {...row,preview:true,fromTab:true};
  } catch { return null; }
}

function resamplePreview(rows,sourcePeriod,period,digits,savedAt) {
  const from=intervals[sourcePeriod].seconds, to=intervals[period].seconds;
  if (to>=86400 || to<=from || to%from || !rows.length || Date.now()-savedAt>=pepperstoneCacheLifetime) return null;
  const source=rows.slice(-1000);
  const bars=aggregateCandles(source,period);
  // A truncated leading bucket can have a misleading open or range.
  if (bars[0].time!==source[0].time) bars.shift();
  return bars.length ? {bars,digits,savedAt,preview:true} : null;
}

function previewFromRecentPeriods(market,period) {
  if (intervals[period].unit==='s' || intervals[period].seconds>=86400) return null;
  // Prefer the most recently confirmed source; never split a large candle into smaller ones.
  const sources=[...pepperstoneCache.values()].filter(entry=>entry.market===market && intervals[entry.period].unit!=='s')
    .sort((a,b)=>b.savedAt-a.savedAt);
  for (const source of sources) {
    const preview=resamplePreview(source.bars,source.period,period,source.digits,source.savedAt);
    if (preview) return preview;
  }
  return null;
}

function pepperstonePeriod(tf) {
  const {unit,seconds}=intervals[tf];
  if (unit==='s' || pepperstonePeriods.includes(tf)) return tf;
  if (unit==='M') return '1M';
  if (unit==='W') return '1W';
  if (unit==='D') return '1D';
  return pepperstonePeriods.slice(0,-3).reverse().find(code=>seconds%intervals[code].seconds===0);
}

function pepperstoneStatus(feed=pepperstoneFeed) {
  if (!feed || feed!==pepperstoneFeed) return;
  const state=replayMode==='active' ? 'replay' : feed.status;
  let message={
    loading:feed.cached?.fromTab?'แสดงแท่งที่บันทึกไว้ · กำลังอัปเดต…':feed.cached?.preview?'รวมแท่งจาก TF เดิม · กำลังโหลดข้อมูลยืนยัน…':feed.cached?'แสดงข้อมูลล่าสุด · กำลังอัปเดต…':'กำลังโหลดแท่งย้อนหลัง…', idle:'รอราคาใหม่', live:feed.seconds?'LIVE · Bid ticks':'LIVE · Tick Volume',
    missing:'สินทรัพย์นี้ไม่พร้อมใช้งานในบัญชี cTrader', replay:'Bar Replay', disconnected:'กรุณาเชื่อมต่อบัญชี cTrader', unavailable:'การเชื่อมต่อยังไม่พร้อม',
    retry:feed.bars.length || feed.cached?'กำลังเชื่อมต่อใหม่ · แสดงข้อมูลล่าสุด':'โหลดข้อมูลไม่ได้ · กำลังลองใหม่'
  }[state];
  if (feed.older?.loading && (state==='idle' || state==='live')) message+=' · กำลังโหลดประวัติเพิ่ม…';
  if (feed.seconds && (state==='idle' || state==='live')) {
    const historyNote={
      loading:'กำลังเติมแท่งย้อนหลัง', empty:'ไม่มี tick ย้อนหลังในช่วงที่ขอ',
      unavailable:'โหลด tick ย้อนหลังไม่ได้'
    }[feed.historyState];
    if (historyNote) message+=' · '+historyNote;
  }
  const loading=['loading','idle','live'].includes(state) &&
    (feed.older.loading || feed.historyState==='loading');
  setChartLoading(loading);
  if (feed.cached?.fromTab && loading && state!=='replay') {
    message='แสดงแท่งที่บันทึกไว้ · กำลังอัปเดต…';
  }
  renderMarketFeedStatus((feed.accountLabel || 'cTrader')+' · '+assets[feed.market].ticker,state,message,feed.lastUpdate);
}

function stopPepperstoneFeed() {
  const feed=pepperstoneFeed;
  pepperstoneFeed=null;
  if (!feed) return;
  rememberPepperstoneBars(feed);
  feed.stream?.close();
  feed.abort.abort();
  clearTimeout(feed.quoteTimer);
  clearTimeout(feed.retryTimer);
}

function startPepperstoneFeed() {
  const period=pepperstonePeriod(interval);
  const current=pepperstoneFeed;
  if (current?.market===symbol && current.period===period) {
    current.tf=interval;
    showMarketBars(pepperstoneBars(current));
    pepperstoneStatus(current);
    return;
  }

  stopPepperstoneFeed();
  const cached=cachedPepperstoneBars(symbol,period) ?? previewFromRecentPeriods(symbol,period) ?? readTabSnapshot(symbol,interval,period);
  if (cached) assets[symbol].digits=cached.digits;
  const feed={
    market:symbol, tf:interval, period, seconds:intervals[interval].unit==='s',
    bars:[], cached, bidRanges:recentBidRanges(symbol,period), companion:new Map(), abort:new AbortController(),
    status:'loading', historyState:'loading', lastUpdate:0, attempts:0, lastPrice:null,
    current:null, streamReady:false, historyReceived:false,
    older:{loading:false,done:false,retryAt:0}
  };
  if (cached) feed.cached={...cached,bars:cached.bars.map(bar=>includeBidRange(bar,feed.bidRanges.get(bar.time)))};
  pepperstoneFeed=feed;
  connectPepperstoneFeed(feed);
  showMarketBars(pepperstoneBars(feed));
}

function connectPepperstoneFeed(feed) {
  feed.status='loading';
  feed.historyState='loading';
  pepperstoneStatus(feed);
  try {
    const query=new URLSearchParams({symbol:providerSymbol(feed.market),tf:feed.period});
    if (directoryState.profile) query.set('profile',directoryState.profile);
    const stream=new EventSource('/api/pepperstone/stream?'+query);
    feed.stream=stream;
    const isCurrent=()=>feed===pepperstoneFeed && feed.stream===stream;
    stream.addEventListener('account',event=>{
      if (!isCurrent()) return;
      const {profile,label}=JSON.parse(event.data);
      if (directoryState.profile!==profile || (lastCtraderProfile && lastCtraderProfile!==profile)) { location.reload(); return; }
      lastCtraderProfile=profile;
      feed.profile=profile;
      feed.accountLabel=label;
      pepperstoneStatus(feed);
    });
    stream.addEventListener('ready',event=>{
      if (!isCurrent()) return;
      assets[feed.market].digits=JSON.parse(event.data).digits;
      feed.attempts=0;
      feed.streamReady=true;
      feed.status='idle';
      feed.historyState='loading';
      pepperstoneStatus(feed);
    });
    stream.addEventListener('history-status',event=>{
      if (!isCurrent()) return;
      feed.historyState=JSON.parse(event.data).state;
      if (feed.cached && feed.historyState!=='ready') refreshPepperstoneChart(feed);
      pepperstoneStatus(feed);
    });
    stream.addEventListener('history',event=>{
      if (!isCurrent()) return;
      const {bars,digits}=JSON.parse(event.data);
      assets[feed.market].digits=digits;
      if (!feed.seconds) feed.historyState=bars.length ? 'ready' : 'empty';
      for (const bar of bars) setPepperstoneBar(feed,bar);
      // Include observed buckets which the snapshot has not reported yet.
      const newest=feed.bars.at(-1)?.time ?? -Infinity;
      for (const [time,bar] of feed.bidRanges) {
        if (time>newest) setPepperstoneBar(feed,bar);
      }
      if (!bars.length && feed.cached?.preview) {
        forgetTabSnapshot(feed);
        feed.cached=null;
        showMarketBars([]);
      }
      if (bars.length) {
        const oldest=feed.bars[0].time;
        if (!feed.cached?.preview && feed.cached?.bars.at(-1).time>=oldest) {
          feed.bars=[...feed.cached.bars.filter(bar=>bar.time<oldest),...feed.bars];
        }
        feed.cached=null;
        feed.historyReceived=true;
        feed.historyAt=Date.now();
        saveTabSnapshot();
      }
      if (feed.current && feed.current.time<feed.bars.at(-1)?.time) feed.current=null;
      feed.attempts=0;
      feed.streamReady=true;
      if (feed.status!=='live') feed.status='idle';
      pepperstoneStatus(feed);
      refreshPepperstoneChart(feed);
    });
    stream.addEventListener('update',event=>{
      if (isCurrent()) updatePepperstoneFeed(feed,JSON.parse(event.data));
    });
    stream.addEventListener('feed-error',event=>{
      if (!isCurrent()) return;
      const {code}=JSON.parse(event.data);
      retryPepperstoneFeed(feed,code);
    });
    stream.onerror=()=>{if (isCurrent()) retryPepperstoneFeed(feed);};
  } catch {
    if (feed===pepperstoneFeed) retryPepperstoneFeed(feed);
  }
}

function refreshPepperstoneChart(feed,incremental=false) {
  if (replayMode==='active') return;
  const rows=pepperstoneBars(feed);
  if (!rows.length) return;
  if (!data.length || (data.length<3 && rows.length>data.length+10)) {
    showMarketBars(rows);
    return;
  }
  const range=timeScale.getVisibleLogicalRange();
  const earlier=data[0].time;
  const offset=rows[0].time===earlier ? 0 : rows.findIndex(row=>row.time===earlier);
  applyMarketBars(rows,incremental);
  if (range && offset>0) timeScale.setVisibleLogicalRange({from:range.from+offset,to:range.to+offset});
}

function retryPepperstoneFeed(feed,code) {
  if (code==='account-changed') { location.reload(); return; }
  feed.stream?.close();
  feed.stream=null;
  feed.lastPrice=null;
  feed.current=null;
  clearTimeout(feed.quoteTimer);
  clearTimeout(feed.retryTimer);
  const disconnected=code==='disconnected' || code==='sign-in' || code==='configuration' || code==='credentials' || code==='token';
  if (disconnected || code==='symbol') {
    forgetTabSnapshot(feed);
    pepperstoneCache.clear();
    pepperstoneBids.clear();
    feed.bidRanges.clear();
    feed.cached=null;
    feed.bars=[];
    feed.current=null;
    feed.historyReceived=false;
    showMarketBars([]);
  }
  feed.status=(code==='disconnected' || code==='token') ? 'disconnected' : disconnected || code==='period' ? 'unavailable' : code==='symbol' ? 'missing' : 'retry';
  pepperstoneStatus(feed);
  if (feed.status==='retry') {
    const delay=Math.min(60000,3000*2**Math.min(feed.attempts++,5));
    feed.retryTimer=setTimeout(()=>connectPepperstoneFeed(feed),delay);
  }
}

function setPepperstoneBar(feed,bar) {
  const bucket=periodStart(bar.time,feed.period);
  const observed=feed.bidRanges.get(bucket);
  const row=includeBidRange({...bar,time:bucket},observed);
  const last=feed.bars.at(-1);
  if (!last || bucket>last.time) feed.bars.push(row);
  else if (bucket===last.time) feed.bars[feed.bars.length-1]=row;
  else {
    let index=0, end=feed.bars.length-1;
    while (index<end) {
      const middle=Math.floor((index+end)/2);
      if (feed.bars[middle].time<bucket) index=middle+1;
      else end=middle;
    }
    if (feed.bars[index].time===bucket) feed.bars[index]=row;
    else feed.bars.splice(index,0,row);
  }
}

function pepperstoneBars(feed) {
  const cached=feed.cached?.bars ?? [];
  let rows;
  if (feed.cached && feed.historyState==='loading') {
    rows=cached.slice();
  } else {
    const oldest=feed.bars[0]?.time ?? Infinity;
    rows=cached.length ? cached.filter(bar=>bar.time<oldest).concat(feed.bars) : feed.bars.slice();
    const current=feed.current;
    const last=rows.at(-1);
    if (current && (!last || current.time>last.time)) {
      rows.push({...current});
    } else if (current && current.time===last.time) {
      rows[rows.length-1]={...last,close:current.close,
        high:Math.max(last.high,current.high),low:Math.min(last.low,current.low)};
    }
  }
  return feed.tf===feed.period ? rows : aggregateCandles(rows,feed.tf);
}

// Called when the visible range gets close to the oldest loaded bar: fetch one more page of older bars.
function requestOlderBars() {
  if (!isPepperstoneMarket() || !pepperstoneFeed) return;
  const feed=pepperstoneFeed;
  const older=feed.older;
  if (feed.seconds || !feed.historyReceived || replayMode==='active') return;
  if (older.loading || older.done || Date.now()<older.retryAt || feed.bars.length>=pepperstoneMaxBars) return;
  const oldest=feed.bars[0]?.time;
  if (!oldest) return;
  older.loading=true;
  pepperstoneStatus(feed);
  const query=new URLSearchParams({symbol:providerSymbol(feed.market),tf:feed.period,to:String(oldest*1000-1)});
  if (feed.profile) query.set('profile',feed.profile);
  fetch('/api/pepperstone/history?'+query,{signal:feed.abort.signal})
    .then(res=>{if (!res.ok) throw new Error('history'); return res.json();})
    .then(({bars})=>{
      if (feed!==pepperstoneFeed) return;
      const earlier=feed.bars[0]?.time ?? oldest;
      const fresh=(bars ?? []).filter(bar=>bar.time<earlier);
      if (!fresh.length) {older.done=true; return;}
      feed.bars=[...fresh,...feed.bars];
      refreshPepperstoneChart(feed);
    })
    .catch(()=>{if (feed===pepperstoneFeed) older.retryAt=Date.now()+5000;})
    .finally(()=>{
      if (feed!==pepperstoneFeed) return;
      older.loading=false;
      pepperstoneStatus(feed);
    });
}

function updatePepperstoneFeed(feed,update) {
  for (const bar of update.bars) {
    setPepperstoneBar(feed,bar);
    if (feed.current && feed.current.time<=periodStart(bar.time,feed.period)) feed.current=null;
    if (data.length && periodStart(bar.time,feed.tf)<data.at(-1).time) feed.historyChanged=true;
  }
  const quote=update.quote;
  if (quote) {
    const time=Math.floor(quote.time/1000);
    const bucket=periodStart(time,feed.period);
    if (quote.time>=feed.lastUpdate && bucket>=(feed.bars.at(-1)?.time ?? 0)) {
      if (feed.lastPrice!=null && replayMode==='off') checkLivePriceAlerts(feed.lastPrice,quote.price,time);
      feed.lastPrice=quote.price;
      feed.lastUpdate=quote.time;
      rememberBid(feed,time,quote.price);
      if (!feed.seconds) {
        const last=feed.bars.at(-1);
        const current=last?.time===bucket ? {...last,close:quote.price} : feed.bidRanges.get(bucket);
        setPepperstoneBar(feed,current);
        feed.current=feed.bidRanges.get(bucket);
      }
      feed.status='live';
      pepperstoneStatus(feed);
      clearTimeout(feed.quoteTimer);
      feed.quoteTimer=setTimeout(()=>{
        feed.status='idle';
        feed.lastPrice=null;
        pepperstoneStatus(feed);
      },15000);
    }
  }
  if (!feed.streamReady || feed.chartQueued || replayMode==='active') return;
  feed.chartQueued=true;
  // Coalesce quote bursts into one update on the next display frame.
  requestAnimationFrame(()=>{
    if (feed!==pepperstoneFeed || replayMode==='active') {feed.chartQueued=false; return;}
    feed.chartQueued=false;
    // Before the first history page arrives a lone live bar would set a wrong zoom level, so wait for it.
    const waiting=!feed.seconds && !feed.historyReceived && !feed.cached && feed.historyState==='loading';
    if (!waiting && (!feed.cached || feed.historyState!=='loading')) {
      refreshPepperstoneChart(feed,!feed.historyChanged);
      feed.historyChanged=false;
    }
  });
}

function pepperstoneCompanionBars(tf) {
  const feed=pepperstoneFeed;
  if (!feed?.streamReady) return [];
  if (!feed.companion.has(tf)) {
    feed.companion.set(tf,[]);
    const query=new URLSearchParams({symbol:providerSymbol(feed.market),tf:pepperstonePeriod(tf)});
    if (feed.profile) query.set('profile',feed.profile);
    fetch('/api/pepperstone/history?'+query,{signal:feed.abort.signal})
      .then(res=>res.ok ? res.json() : null)
      .then(result=>{
        if (feed!==pepperstoneFeed || !result) return;
        feed.companion.set(tf,aggregateCandles(result.bars,tf));
        syncCompanion();
      }).catch(()=>{});
  }
  return feed.companion.get(tf);
}
