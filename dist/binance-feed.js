'use strict';

const binanceMarket = 'PAXGUSDT';
const binancePollInterval = 8000;
const binanceNativePeriods = [
  ['12h',43200],['8h',28800],['6h',21600],['4h',14400],['2h',7200],['1h',3600],
  ['30m',1800],['15m',900],['5m',300],['3m',180],['1m',60]
];
let binanceFeed = null;

function binancePeriod(tf) {
  const {unit,seconds} = intervals[tf];
  if (unit==='M') return '1M';
  if (unit==='W') return '1w';
  if (unit==='D') return '1d';
  return binanceNativePeriods.find(([,span])=>seconds%span===0)[0];
}

function binanceBar(time,open,high,low,close,volume,end) {
  const bar = {time:Number(time)/1000,open:Number(open),high:Number(high),low:Number(low),close:Number(close),volume:Number(volume),end:Number(end)};
  if (!Number.isInteger(bar.time) || bar.time<=0 || !Object.values(bar).every(Number.isFinite) ||
    bar.end<time || bar.low<=0 || bar.high<Math.max(bar.open,bar.close) || bar.low>Math.min(bar.open,bar.close) || bar.volume<0) return null;
  return bar;
}

async function fetchBinanceBars(period,signal,limit=1000) {
  const url = new URL('https://data-api.binance.vision/api/v3/klines');
  url.search = new URLSearchParams({symbol:binanceMarket,interval:period,limit});
  const response = await fetch(url,{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
  if (!response.ok) {
    const error = new Error('Binance HTTP '+response.status);
    error.retryDelay = response.status===429 || response.status===418
      ? Math.max(60000,(Number(response.headers.get('Retry-After')) || 0)*1000)
      : 0;
    throw error;
  }
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Invalid Binance history');
  const bars = rows.filter(Array.isArray).map(row=>binanceBar(...row.slice(0,7))).filter(Boolean);
  if (!bars.length) throw new Error('Empty Binance history');
  return bars;
}

function mergeBinanceBars(before,after) {
  const byTime = new Map(before.map(bar=>[bar.time,bar]));
  for (const bar of after) byTime.set(bar.time,bar);
  return [...byTime.values()].sort((a,b)=>a.time-b.time);
}

function stopBinanceFeed() {
  const feed = binanceFeed;
  binanceFeed = null;
  if (!feed) return;
  feed.abort.abort();
  clearTimeout(feed.retryTimer);
  clearTimeout(feed.pollTimer);
  clearTimeout(feed.watchdog);
  feed.socket?.close();
}

function binanceStatus(feed=binanceFeed) {
  if (!feed || feed!==binanceFeed) return;
  const state = replayMode==='active' ? 'replay' : feed.status;
  const message = {
    loading:'กำลังโหลดแท่งย้อนหลัง…',
    connecting:'กำลังเชื่อมสตรีม…',
    live:'LIVE',
    polling:'อัปเดตผ่าน REST ทุก '+binancePollInterval/1000+' วินาที',
    replay:'Bar Replay',
    retry:feed.bars.length?'กำลังเชื่อมต่อใหม่ · แสดงข้อมูลล่าสุดที่ได้รับ':'โหลดข้อมูลไม่ได้ · กำลังลองใหม่'
  }[state];
  setChartLoading(state==='loading');
  renderMarketFeedStatus('Binance Spot',state,message,feed.lastUpdate);
}

function renderMarketFeedStatus(source,state,message,lastUpdate) {
  const badge = $('market-data-source');
  const receivedAt = lastUpdate && new Date(lastUpdate+chartZone().offset*3600000).toISOString().slice(11,19);
  badge.textContent = source+' · '+message+(receivedAt && state!=='replay' ? ' · '+receivedAt+' '+chartZone().short : '');
  badge.dataset.state = state;
  badge.title = lastUpdate
    ? 'รับข้อมูลล่าสุด '+formatChartTime(lastUpdate/1000)+' ('+chartZone().short+')' : '';
}

function startBinanceFeed() {
  if (binanceFeed?.period===binancePeriod(interval)) {
    binanceFeed.tf=interval;
    if (!binanceFeed.bars.length) { binanceStatus(); return; }
    showMarketBars(binanceChartBars(binanceFeed));
    binanceStatus(binanceFeed);
    return;
  }
  stopBinanceFeed();
  showMarketBars([]);
  const feed = {
    tf:interval,period:binancePeriod(interval),bars:[],abort:new AbortController(),
    status:'loading',socket:null,attempts:0,lastUpdate:0,lastKline:0,
    lastTrade:null,tradeOverlay:null,lastStreamBar:null,companion:new Map()
  };
  binanceFeed=feed;
  binanceStatus(feed);
  refreshBinanceHistory(feed);
}

function retryBinanceFeed(feed,delay=0) {
  if (feed!==binanceFeed) return;
  feed.lastTrade=null;
  if (feed.status!=='polling') feed.status='retry';
  binanceStatus(feed);
  const wait = Math.max(delay,Math.min(60000,3000*2**Math.min(feed.attempts++,5)));
  feed.retryTimer=setTimeout(()=>{
    if (feed.bars.length) connectBinanceFeed(feed);
    else refreshBinanceHistory(feed);
  },wait);
}

async function refreshBinanceHistory(feed) {
  feed.status='loading';
  binanceStatus(feed);
  try {
    const history = await fetchBinanceBars(feed.period,feed.abort.signal);
    if (feed!==binanceFeed) return;
    feed.bars=history;
    showMarketBars(binanceChartBars(feed));
    feed.status='connecting';
    binanceStatus(feed);
    feed.pollTimer=setTimeout(()=>pollBinanceBars(feed),binancePollInterval);
    connectBinanceFeed(feed);
  } catch (error) {
    retryBinanceFeed(feed,error.retryDelay);
  }
}

async function pollBinanceBars(feed) {
  if (feed!==binanceFeed) return;
  let delay=binancePollInterval;
  const streamHealthy=Date.now()-feed.lastKline<binancePollInterval;
  if (!streamHealthy || feed.gapBefore) {
    if (!streamHealthy && feed.status!=='polling') {
      feed.status='retry';
      binanceStatus(feed);
    }
    const started=Date.now();
    const latest=feed.bars.at(-1);
    const gapBefore=feed.gapBefore;
    const lastStreamBar=feed.lastStreamBar;
    const limit=gapBefore || started-latest.end>(latest.end-latest.time*1000)*20 ? 1000 : 20;
    try {
      const recent=await fetchBinanceBars(feed.period,feed.abort.signal,limit);
      if (feed!==binanceFeed) return;
      const previous=feed.bars;
      // A slower REST reply must not replace streaming OHLCV for a candle it overlaps.
      const last=recent.at(-1);
      const liveBar=feed.lastStreamBar;
      if (last.end>=started-binancePollInterval || last.time>=latest.time) {
        feed.bars=mergeBinanceBars(previous,recent);
        if (liveBar && (liveBar!==lastStreamBar || Date.now()-feed.lastKline<binancePollInterval)) {
          feed.bars=mergeBinanceBars(feed.bars,[liveBar]);
        }
        const trade=feed.tradeOverlay;
        if (trade && last.time>=trade.barTime && trade.time<started-2000) feed.tradeOverlay=null;
        if (feed.gapBefore===gapBefore) feed.gapBefore=null;
        if (Date.now()-feed.lastKline>=binancePollInterval && last.end>=started-binancePollInterval*2) {
          feed.status='polling';
          feed.lastUpdate=Date.now();
        } else if (Date.now()-feed.lastKline>=binancePollInterval) {
          feed.status='retry';
        }
        if (replayMode!=='active') applyMarketBars(binanceChartBars(feed));
      }
      binanceStatus(feed);
    } catch (error) {
      delay=Math.max(delay,error.retryDelay || 0);
      if (feed===binanceFeed && Date.now()-feed.lastKline>=binancePollInterval) {
        feed.status='retry';
        binanceStatus(feed);
      }
    }
  }
  if (feed===binanceFeed) feed.pollTimer=setTimeout(()=>pollBinanceBars(feed),delay);
}

function connectBinanceFeed(feed) {
  if (feed!==binanceFeed) return;
  try {
    const pair = binanceMarket.toLowerCase();
    const socket = new WebSocket('wss://data-stream.binance.vision/stream?streams='+pair+'@kline_'+feed.period+'/'+pair+'@aggTrade');
    feed.socket=socket;
    function watch() {
      clearTimeout(feed.watchdog);
      feed.watchdog=setTimeout(()=>socket.close(),25000);
    }
    watch();
    socket.onmessage=event=>{
      if (feed!==binanceFeed || feed.socket!==socket) return;
      let update;
      try {update=JSON.parse(event.data).data;} catch {return;}
      if (update?.s!==binanceMarket) return;
      if (ingestBinanceUpdate(feed,update)) watch();
    };
    socket.onerror=()=>socket.close();
    socket.onclose=()=>{
      if (feed!==binanceFeed || feed.socket!==socket) return;
      clearTimeout(feed.watchdog);
      feed.socket=null;
      feed.lastKline=0;
      retryBinanceFeed(feed);
    };
  } catch (error) {
    if (feed===binanceFeed) retryBinanceFeed(feed,error.retryDelay);
  }
}

function ingestBinanceUpdate(feed,update) {
  const eventTime=Number(update.E);
  if (!Number.isFinite(eventTime) || Math.abs(Date.now()-eventTime)>30000) return false;
  if (update.e==='aggTrade') {
    const price=Number(update.p), time=Number(update.T), id=Number(update.l);
    if (!Number.isFinite(price) || price<=0 || !Number.isFinite(time) || !Number.isSafeInteger(id) || id<0 ||
        id<=(feed.lastTrade?.id ?? -1)) return false;
    if (feed.lastTrade && replayMode==='off') checkLivePriceAlerts(feed.lastTrade.price,price,Math.floor(time/1000));
    feed.lastTrade={price,time,id};
    const latest=feed.bars.at(-1);
    if (time<latest.time*1000 || time>latest.end || id<=(latest.lastTradeId ?? -1)) return false;
    const overlay=feed.tradeOverlay?.barTime===latest.time ? feed.tradeOverlay : null;
    feed.tradeOverlay={...feed.lastTrade,barTime:latest.time,
      high:Math.max(price,overlay?.high ?? price),low:Math.min(price,overlay?.low ?? price)};
    if (replayMode!=='active' && (price!==latest.close || overlay)) scheduleBinanceChart(feed);
    return false;
  }
  if (update.e!=='kline' || update.k?.i!==feed.period) return false;
  const {t,o,h,l,c,v,T,L,x} = update.k;
  const bar = binanceBar(t,o,h,l,c,v,T);
  const previous=feed.bars.at(-1);
  if (!bar || !Number.isSafeInteger(Number(L)) || bar.time<previous.time || eventTime<(feed.lastStreamBar?.eventTime ?? 0)) return false;
  bar.lastTradeId=Number(L);
  bar.eventTime=eventTime;
  if (bar.time*1000>previous.end+1) feed.gapBefore=bar.time;
  if (previous.time===bar.time) feed.bars[feed.bars.length-1]=bar;
  else feed.bars.push(bar);
  feed.lastStreamBar=bar;
  if (feed.tradeOverlay && (feed.tradeOverlay.barTime<bar.time || x || feed.tradeOverlay.id<=bar.lastTradeId)) feed.tradeOverlay=null;
  feed.status='live';
  feed.attempts=0;
  feed.lastKline=Date.now();
  feed.lastUpdate=Math.max(feed.lastUpdate,eventTime);
  binanceStatus(feed);
  if (replayMode!=='active') scheduleBinanceChart(feed);
  return true;
}

function binanceChartBars(feed) {
  const latest=feed.bars.at(-1);
  const trade=feed.tradeOverlay;
  if (trade?.barTime!==latest.time) return aggregateCandles(feed.bars,feed.tf);
  // Keep exchange-reported volume and open. Recent trades supply only the provisional price range and close.
  const tail={...latest,close:trade.price,high:Math.max(latest.high,trade.high),low:Math.min(latest.low,trade.low)};
  return aggregateCandles([...feed.bars.slice(0,-1),tail],feed.tf);
}

function scheduleBinanceChart(feed) {
  if (feed.chartQueued) return;
  feed.chartQueued=true;
  requestAnimationFrame(()=>{
    feed.chartQueued=false;
    if (feed===binanceFeed && replayMode!=='active') applyMarketBars(binanceChartBars(feed),true);
  });
}

function applyMarketBars(rows,incremental=false) {
  const last = rows.at(-1);
  const previous = data.at(-1);
  const sameSeries = incremental && previous && rows[0].time===data[0].time &&
    (last.time===previous.time && rows.length===data.length || rows.length===data.length+1 && rows.at(-2).time===previous.time);
  const tailOnly = sameSeries && rows.length===data.length;
  // A closing correction and the first tick of the next candle can arrive in one frame.
  if (sameSeries && !tailOnly) updateMainChartBar(rows.at(-2),rows.at(-3));
  fullData=rows;
  data=fullData;
  if (sameSeries) updateMainChartBar(last,data.at(-2));
  else refreshCandleData();
  updateLastPriceLine();
  refreshIndicators(false,tailOnly);
  updateOhlc(last);
  sessionChartCache.clear();
  footprintCache.clear();
  schedule();
}

function binanceCompanionBars(tf) {
  const feed = binanceFeed;
  if (!feed) return [];
  if (!feed.companion.has(tf)) {
    feed.companion.set(tf,[]);
    fetchBinanceBars(binancePeriod(tf),feed.abort.signal).then(bars=>{
      if (feed!==binanceFeed) return;
      feed.companion.set(tf,bars);
      syncCompanion();
    },()=>{});
  }
  return feed.companion.get(tf);
}
