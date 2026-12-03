'use strict';

const derivMarket = 'DERIV:XAUUSD';
const derivInstrument = 'frxXAUUSD';
const derivWsUrl = 'wss://api.derivws.com/trading/v1/options/ws/public';
const derivPeriods = [86400,28800,14400,7200,3600,1800,900,600,300,180,120,60];
const derivSecondHistorySize = 2000;
let derivFeed = null;

function isLiveMarket() {
  return symbol===binanceMarket || symbol===derivMarket || isPepperstoneMarket();
}

function marketHasVolume() {
  return symbol!==derivMarket;
}

function derivPeriod(tf) {
  const {unit,seconds} = intervals[tf];
  if (unit==='s') return seconds;
  if (['D','W','M'].includes(unit)) return 86400;
  return derivPeriods.find(period=>seconds%period===0);
}

function derivBar(row,period) {
  const epoch=Number(row.open_time ?? row.epoch);
  const [open,high,low,close]=['open','high','low','close'].map(key=>Number(row[key]));
  if (!Number.isInteger(epoch) || epoch<=0 || ![open,high,low,close].every(Number.isFinite) ||
      low<=0 || low>Math.min(open,close) || high<Math.max(open,close)) return null;
  return {time:Math.floor(epoch/period)*period,open,high,low,close,volume:null};
}

function derivHistory(rows,period) {
  if (!Array.isArray(rows)) return [];
  const byTime=new Map();
  rows.forEach((row,index)=>{
    // The first candle can begin at the requested lookback boundary, partway through its interval.
    if (!row || (index===0 && rows.length>1 && Number(row.epoch)%period!==0)) return;
    const bar=derivBar(row,period);
    if (bar) byTime.set(bar.time,bar);
  });
  return [...byTime.values()].sort((a,b)=>a.time-b.time);
}

function derivTickBar(time,price) {
  return {time,open:price,high:price,low:price,close:price,volume:null};
}

function derivSecondHistory(history,tf) {
  const {times,prices}=history ?? {};
  if (!Array.isArray(times) || !Array.isArray(prices) || times.length!==prices.length || !times.length) return [];
  const ticks=[];
  for (let index=0;index<times.length;index++) {
    const time=Number(times[index]), price=Number(prices[index]);
    if (!Number.isSafeInteger(time) || time<=0 || time<(ticks.at(-1)?.time ?? 0) || !Number.isFinite(price) || price<=0) return [];
    ticks.push(derivTickBar(time,price));
  }
  const bars=aggregateCandles(ticks,tf);
  // A capped response can start inside a bucket. Keep complete bars at the left edge.
  if (times.length>=derivSecondHistorySize && bars.length>1 && ticks[0].time!==bars[0].time) bars.shift();
  return bars;
}

function derivStatus(feed=derivFeed) {
  if (!feed || feed!==derivFeed) return;
  const state=replayMode==='active' ? 'replay' : feed.status;
  const message={
    loading:'กำลังโหลดแท่งย้อนหลัง…',idle:'รอราคาใหม่',live:'LIVE',replay:'Bar Replay',
    retry:feed.bars.length?'กำลังเชื่อมต่อใหม่ · แสดงข้อมูลล่าสุด':'โหลดข้อมูลไม่ได้ · กำลังลองใหม่'
  }[state];
  setChartLoading(state==='loading');
  renderMarketFeedStatus('Deriv · XAU/USD',state,message,feed.lastUpdate);
}

function startDerivFeed() {
  if (derivFeed?.period===derivPeriod(interval) && derivFeed.seconds===(intervals[interval].unit==='s')) {
    derivFeed.tf=interval;
    if (!derivFeed.bars.length) { derivStatus(); return; }
    showMarketBars(derivChartBars(derivFeed));
    derivStatus(derivFeed);
    return;
  }
  stopDerivFeed();
  showMarketBars([]);
  derivFeed={tf:interval,period:derivPeriod(interval),seconds:intervals[interval].unit==='s',
    bars:[],status:'loading',lastUpdate:0,attempts:0,companion:new Map()};
  derivStatus();
  connectDerivFeed(derivFeed);
}

function derivChartBars(feed) {
  return feed.seconds ? feed.bars.slice() : aggregateCandles(feed.bars,feed.tf);
}

function clearDerivSocketTimers(feed) {
  clearTimeout(feed.connectTimer);
  clearTimeout(feed.quoteTimer);
  clearInterval(feed.heartbeat);
}

function stopDerivFeed() {
  const feed=derivFeed;
  derivFeed=null;
  if (!feed) return;
  clearTimeout(feed.retryTimer);
  clearDerivSocketTimers(feed);
  feed.socket?.close();
}

function retryDerivFeed(feed) {
  if (feed!==derivFeed) return;
  clearDerivSocketTimers(feed);
  feed.socket=null;
  feed.lastLivePrice=null;
  feed.companion.clear();
  feed.status='retry';
  derivStatus(feed);
  const wait=Math.min(60000,3000*2**Math.min(feed.attempts++,5));
  feed.retryTimer=setTimeout(()=>connectDerivFeed(feed),wait);
}

function derivHistoryRequest(period,reqId,count) {
  return {ticks_history:derivInstrument,end:'latest',style:'candles',granularity:period,count,req_id:reqId};
}

function derivSecondHistoryRequest() {
  return {ticks_history:derivInstrument,end:'latest',start:Math.floor(Date.now()/1000)-7*86400,
    style:'ticks',count:derivSecondHistorySize,req_id:1};
}

function connectDerivFeed(feed) {
  if (feed!==derivFeed) return;
  if (!feed.bars.length) { feed.status='loading'; derivStatus(feed); }
  let socket;
  try { socket=new WebSocket(derivWsUrl); }
  catch { retryDerivFeed(feed); return; }
  feed.socket=socket;
  feed.connectTimer=setTimeout(()=>socket.close(),15000);
  let lastResponse=Date.now();
  const isCurrent=()=>feed===derivFeed && feed.socket===socket;
  socket.onopen=()=>{
    if (!isCurrent()) return;
    const history=feed.seconds ? derivSecondHistoryRequest() : derivHistoryRequest(feed.period,1,1000);
    socket.send(JSON.stringify({...history,subscribe:1}));
    feed.heartbeat=setInterval(()=>{
      if (!isCurrent() || socket.readyState!==WebSocket.OPEN) return;
      if (Date.now()-lastResponse>40000) socket.close();
      else socket.send(JSON.stringify({ping:1}));
    },20000);
  };
  socket.onmessage=event=>{
    if (!isCurrent()) return;
    let message;
    try { message=JSON.parse(event.data); } catch { return; }
    if (!message || typeof message!=='object') return;
    lastResponse=Date.now();
    if (message.req_id===2) {
      const tf=companionTimeframe();
      const bars=derivHistory(message.candles,derivPeriod(tf));
      if (bars.length) {
        feed.companion.set(tf,aggregateCandles(bars,tf));
        syncCompanion();
      }
    } else if (message.req_id===1 && message.error) socket.close();
    else if (message.req_id===1 && message.msg_type===(feed.seconds?'history':'candles')) {
      const bars=feed.seconds ? derivSecondHistory(message.history,feed.tf) : derivHistory(message.candles,feed.period);
      if (!bars.length) { socket.close(); return; }
      clearTimeout(feed.connectTimer);
      const initial=!feed.bars.length;
      const oldest=bars[0].time;
      const newest=bars.at(-1).time;
      const lastTick=feed.seconds ? Number(message.history.times.at(-1))*1000 : null;
      if (newest>=(feed.bars.at(-1)?.time ?? 0) && (lastTick===null || lastTick>=feed.lastUpdate)) {
        feed.bars=[...feed.bars.filter(bar=>bar.time<oldest),...bars];
        if (lastTick!==null) feed.lastUpdate=lastTick;
      }
      feed.status='idle';
      feed.attempts=0;
      derivStatus(feed);
      const chartBars=derivChartBars(feed);
      if (initial) showMarketBars(chartBars);
      else if (replayMode!=='active') { applyMarketBars(chartBars); syncCompanion(); }
    } else if (feed.seconds && message.msg_type==='tick') ingestDerivSecondTick(feed,message.tick);
    else if (!feed.seconds && message.msg_type==='ohlc') ingestDerivQuote(feed,message.ohlc);
  };
  socket.onerror=()=>socket.close();
  socket.onclose=()=>{if (isCurrent()) retryDerivFeed(feed);};
}

function ingestDerivQuote(feed,quote) {
  if (quote?.symbol!==derivInstrument || Number(quote.granularity)!==feed.period || !feed.bars.length) return;
  const time=Number(quote.epoch);
  const updatedAt=time*1000;
  if (!Number.isInteger(time) || Math.abs(Date.now()-updatedAt)>30000 || updatedAt<feed.lastUpdate) return;
  const bar=derivBar(quote,feed.period);
  const previous=feed.bars.at(-1);
  if (!bar || bar.time>time || time>=bar.time+feed.period || bar.time<previous.time) return;
  applyDerivQuote(feed,bar,time);
}

function ingestDerivSecondTick(feed,tick) {
  if (tick?.symbol!==derivInstrument || !feed.bars.length) return;
  const time=Number(tick.epoch), price=Number(tick.quote);
  if (!Number.isSafeInteger(time) || !Number.isFinite(price) || price<=0 ||
      Math.abs(Date.now()-time*1000)>30000 || time*1000<feed.lastUpdate) return;
  const bucket=periodStart(time,feed.tf);
  const previous=feed.bars.at(-1);
  if (bucket<previous.time) return;
  const bar=bucket===previous.time
    ? {...previous,close:price,high:Math.max(previous.high,price),low:Math.min(previous.low,price)}
    : derivTickBar(bucket,price);
  applyDerivQuote(feed,bar,time);
}

function applyDerivQuote(feed,bar,time) {
  const previous=feed.bars.at(-1);
  if (feed.lastLivePrice!=null && replayMode==='off') checkLivePriceAlerts(feed.lastLivePrice,bar.close,time);
  feed.lastLivePrice=bar.close;
  feed.lastUpdate=time*1000;
  if (bar.time===previous.time) feed.bars[feed.bars.length-1]=bar;
  else feed.bars.push(bar);

  feed.status='live';
  derivStatus(feed);
  clearTimeout(feed.quoteTimer);
  feed.quoteTimer=setTimeout(()=>{
    if (feed!==derivFeed) return;
    feed.status='idle';
    feed.lastLivePrice=null;
    derivStatus(feed);
  },15000);
  if (replayMode==='active' || feed.chartQueued) return;
  feed.chartQueued=true;
  requestAnimationFrame(()=>{
    feed.chartQueued=false;
    if (feed===derivFeed && replayMode!=='active') applyMarketBars(derivChartBars(feed),true);
  });
}

function derivCompanionBars(tf) {
  const feed=derivFeed;
  if (!feed) return [];
  if (!feed.companion.has(tf) && feed.socket?.readyState===WebSocket.OPEN) {
    feed.companion.set(tf,[]);
    feed.socket.send(JSON.stringify(derivHistoryRequest(derivPeriod(tf),2,500)));
  }
  return feed.companion.get(tf) ?? [];
}
