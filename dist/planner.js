'use strict';

const $ = id => document.getElementById(id);
const storeKey = 'trade-planner-preview-v1';
const assets = {
  XAUUSD: { broker:'OANDA', name:'Gold / U.S. Dollar', category:'Commodities', aliases:'ทอง ทองคำ gold spot xau usd', base:2670, amplitude:55, seed:17, digits:2, hiddenFromSearch:true },
  [derivMarket]: { broker:'Deriv', ticker:'XAUUSD', name:'Gold / U.S. Dollar · Live', category:'Commodities', aliases:'ทอง ทองคำ gold spot xau usd frxXAUUSD', digits:2, hiddenFromSearch:true },
  'PEPPERSTONE:XAUUSD': { broker:'cTrader', ticker:'XAUUSD', name:'Gold / U.S. Dollar', category:'Commodities', aliases:'ทอง ทองคำ gold spot xau usd ctrader', digits:2 },
  'PEPPERSTONE:JPN225': { broker:'cTrader', ticker:'JPN225', name:'Japan 225 Index', category:'Indices', aliases:'nikkei nikkei225 jp225 japan ญี่ปุ่น นิกเคอิ', digits:1 },
  'PEPPERSTONE:NAS100': { broker:'cTrader', ticker:'NAS100', name:'US Nasdaq 100 Index', category:'Indices', aliases:'ustec us100 nasdaq ndx แนสแด็ก', digits:1 },
  PAXGUSDT: { broker:'Binance', name:'PAX Gold / Tether', category:'Crypto', aliases:'paxg usdt gold ทองคำ', digits:2 },
  JPN225: { broker:'Pepperstone · Simulated', name:'Japan 225 Index', category:'Indices', aliases:'nikkei nikkei225 jp225 japan ญี่ปุ่น นิกเคอิ', base:38460, amplitude:700, seed:83, digits:1, hiddenFromSearch:true },
  NAS100: { broker:'Pepperstone · Simulated', name:'US Nasdaq 100 Index', category:'Indices', aliases:'ustec us100 nasdaq ndx แนสแด็ก', base:21740, amplitude:390, seed:31, digits:1 }
};
const groups = [
  ['Cursor','⌖',[['cursor','Cross','⌖',0]]],
  ['Lines','╱',[
    ['trend','Trendline','╱',2], ['horizontal','Horizontal line','─',1],
    ['ray','Horizontal ray','↦',1], ['vertical','Vertical line','│',1],
    ['channel','Parallel channel','⫽',3]
  ]],
  ['Fibonacci','≡',[['fib','Fib retracement','≡',2]]],
  ['Patterns','△',[['triangle','Triangle','△',3]]],
  ['Position & Volume','▤',[
    ['long','Long position','↗',2], ['short','Short position','↘',2],
    ['profile','Fixed range volume profile','▤',2], ['profileDelta','Volume PF & Delta','Δ',2]
  ]],
  ['Shapes','□',[['rectangle','Rectangle','□',2]]],
  ['Notes','T',[['note','Text','T',1]]],
  ['Measure','↔',[['measure','Date and price range','↔',2]]]
];
for (const group of groups) group[2].push(...(moreTools[group[0]] ?? []));
const menuOrder = {
  Lines:['trend','rayLine','infoLine','extendedLine','angle','horizontal','ray','vertical','crossLine','channel','regression','pitchfork','insideFork'],
  'Position & Volume':['long','short','forecast','barsPattern','ghostFeed','vwap','profile','profileDelta','anchoredProfile'],
  Shapes:['brush','highlighter','arrowMarker','arrow','arrowUp','arrowDown','arrowLeft','arrowRight','rectangle','rotatedRect','path','circle','ellipse','polyline','triangleShape','arc','curve','doubleCurve'],
  Measure:['priceRange','dateRange','measure']
};
for (const [name,,items] of groups) {
  const order=menuOrder[name];
  if (order) items.sort((a,b)=>order.indexOf(a[0])-order.indexOf(b[0]));
}
const shortcuts = {t:'trend',h:'horizontal',f:'fib',r:'rectangle',v:'profile'};
const tools = Object.fromEntries(groups.flatMap(([group,, items]) =>
  items.map(([id,label,icon,points]) => [id,{id,label,icon,points,group}])
));

let saved = {};
try { saved = JSON.parse(localStorage.getItem(storeKey)) || {}; } catch {}
let chartPrefs = saved.chartPrefs ?? {};
const assetDisplay = saved.assetDisplay ?? {};
let watchlist = Array.isArray(saved.watchlist)
  ? [...new Set(saved.watchlist.filter(code=>isAccountSymbol(code) || (Object.hasOwn(assets,code) && !assets[code].hiddenFromSearch)))] : [];
const standaloneWatchlist=watchlist;
const accountViews=saved.accountViews ?? {};
const priceAlerts = saved.priceAlerts ?? {};
let alertSound=saved.alertSound===true;
const drawings = saved.drawings ?? {};
let snapStrength = [saved.snapStrength,saved.snapMode].find(mode=>mode==='weak' || mode==='strong')
  ?? (saved.snap===true?'weak':'strong');
const recentTools = saved.recentTools ?? {};
const drawingSettings = saved.drawingSettings && typeof saved.drawingSettings==='object' && !Array.isArray(saved.drawingSettings)
  ? saved.drawingSettings : {};
let favorites = saved.favorites ?? ['trend','horizontal','fib','rectangle','profile'];
const requestedView = new URLSearchParams(window.location.search);
function knownValue(catalog,value,fallback) { return Object.hasOwn(catalog,value)?value:fallback; }
for (const code of [saved.symbol,requestedView.get('symbol')]) {
  if (isAccountSymbol(code)) registerAccountSymbol(code);
}
restoreTimeframes(saved,requestedView.get('tf'));
let symbol = knownValue(assets,requestedView.get('symbol'),knownValue(assets,saved.symbol,binanceMarket));
let interval = knownValue(intervals,requestedView.get('tf'),knownValue(intervals,saved.interval,'1h'));
if (!timeframeAvailable(interval)) interval='1m';
let tool = 'cursor';
let menu = null;
let selected = null;
let drag = null;
let pending = [];
let preview = null;
let cursorDot = null;
let hoverX = null;
let quickMeasure = false;
let measuredRange = null;
let stroke = null;
let frame = 0;
let data = [];
const history = {};
const cache = new Map();
const baseCache = new Map();
const formatter = new Intl.NumberFormat('en-US');
const stage = $('stage');
const canvas = $('overlay');
const ctx = canvas.getContext('2d');

function persist() {
  try {
    if (directoryState.profile && directoryState.codes?.has(symbol)) {
      accountViews[directoryState.profile]={symbol,watchlist};
    }
    localStorage.setItem(storeKey, JSON.stringify({drawingTemplates,drawingSettings,chartType,favoriteChartTypes,customTimeframes,favoriteTimeframes,symbol,interval,drawingsHidden,barMarksHidden,priceAlerts,alertSound,chartPrefs,assetDisplay,accountViews,watchlist:directoryState.profile ? standaloneWatchlist : watchlist,drawings,plans:saved.plans,favorites,snapStrength,recentTools,theme:workspaceTheme,indicators:activeIndicators,indicatorPreferences,mutedIndicators:[...mutedIndicators]}));
    return true;
  } catch { return false; }
}

const library = LightweightCharts;
const chart = library.createChart($('chart'), {
  layout: {background:{color:'#ffffff'},textColor:'#45556d',fontSize:12,fontFamily:'Inter, system-ui, sans-serif',attributionLogo:false},
  grid: {vertLines:{color:'#f1f4f9'},horzLines:{color:'#edf1f7'}},
  rightPriceScale:{borderColor:'#d9e2ef',scaleMargins:{top:.08,bottom:.18}},
  timeScale:{borderColor:'#d9e2ef',timeVisible:true,secondsVisible:false,rightOffset:9,shiftVisibleRangeOnNewBar:false},
  crosshair:{mode:library.CrosshairMode.Normal},
  kineticScroll:{mouse:false,touch:false},
  localization:{locale:'en-GB'}
});
const series = chart.addSeries(library.CandlestickSeries,{
  upColor:'#275bdd',downColor:'#172233',borderVisible:false,wickUpColor:'#275bdd',wickDownColor:'#172233'
});
const timeScale = chart.timeScale();
let olderCheck = 0;
timeScale.subscribeVisibleLogicalRangeChange(range => {
  schedule();
  if (!range || range.from>=30 || typeof requestOlderBars!=='function') return;
  // Re-check after a short pause so a viewport reset or a fast drag does not trigger extra requests.
  clearTimeout(olderCheck);
  olderCheck = setTimeout(() => {
    const now = timeScale.getVisibleLogicalRange();
    if (now && now.from<30) requestOlderBars();
  },120);
});
timeScale.subscribeSizeChange(schedule);
chart.subscribeCrosshairMove(event => {
  mirrorCrosshair(event);
  updateOhlc(event.seriesData.get(series) ?? data.at(-1));
  schedule();
});

function demo(symbol, interval) {
  const key = symbol + ':' + interval;
  if (cache.has(key)) return cache.get(key);
  if (cache.size>=32) cache.delete(cache.keys().next().value);
  const period=intervals[interval];
  if (['D','W','M'].includes(period.unit) && interval!=='1D') {
    const bars=aggregateCandles(demo(symbol,'1D'),interval);
    cache.set(key,bars);
    return bars;
  }
  const asset = assets[symbol];
  if (!baseCache.has(symbol)) {
    let seed = asset.seed;
    function random() {
      seed = (Math.imul(1664525,seed)+1013904223) >>> 0;
      return seed / 4294967296;
    }
    let close = asset.base;
    let noise = 0;
    const start = Date.UTC(2026,7,10)/1000;
    const rows = Array.from({length:60*1440},(_,i) => {
      const open = close;
      noise = noise*.993 + (random()-.49)*.028;
      const wave = .52*Math.sin(i/10500 + asset.seed) + .19*Math.sin(i/850) + .12*Math.sin(i/166) + noise + i/250000;
      close = asset.base + asset.amplitude*wave;
      const wick = asset.amplitude*.007;
      return {time:start+i*60,open,close,low:Math.min(open,close)-wick*random(),
        high:Math.max(open,close)+wick*random(),volume:Math.floor(12+random()*65)};
    });
    baseCache.set(symbol,rows);
  }
  const rows = baseCache.get(symbol);
  const result = interval==='1m' ? rows : aggregateCandles(rows,interval);
  if (interval==='1D') {
    let close=result[0].open;
    const history=[];
    // Extend the mock daily feed so multi-month and yearly charts have usable history.
    for (let day=1;day<=12*365;day++) {
      const open=close+asset.amplitude*(Math.sin(day*.21+asset.seed)*.055+Math.cos(day*.037)*.09);
      const wick=asset.amplitude*(.04+.04*Math.abs(Math.sin(day*.31)));
      const volume=Math.round(64000*(1.08+.25*Math.cos(day*.24)));
      history.push({time:result[0].time-day*86400,open,close,volume,
        high:Math.max(open,close)+wick,low:Math.min(open,close)-wick});
      close=open;
    }
    result.unshift(...history.reverse());
  }
  cache.set(key,result);
  return result;
}

function viewDrawings() { return drawings[symbol] ?? []; }
function record() {
  history[symbol] ??= {undo:[],redo:[]};
  const item = history[symbol];
  item.undo.push(structuredClone(viewDrawings()));
  if (item.undo.length > 40) item.undo.shift();
  item.redo.length = 0;
}
function restore(direction) {
  if (drag) return;
  const stack = history[symbol];
  if (!stack?.[direction].length) return;
  stack[direction === 'undo' ? 'redo' : 'undo'].push(structuredClone(viewDrawings()));
  drawings[symbol] = stack[direction].pop();
  selected = null;
  persist();
  syncControls();
  schedule();
}

let chartLoadId=0;
function setChartLoading(loading) {
  const badge=$('chart-loading');
  if (badge.hidden===!loading) return;
  badge.hidden=!loading;
  $('chart').setAttribute('aria-busy',String(loading));
}

function loadChart() {
  if (directoryState.mode!=='opening' && !marketAvailableForAccount(symbol)) return;
  const loadId=++chartLoadId;
  setChartLoading(true);
  measuredRange=null;
  hoverX=null;
  if (replayMode!=='off') clearReplay();
  applyAssetScale();
  applyAssetOrder();
  updateChartTime();
  syncAssetHeader();
  renderChartTypeButton();
  if (symbol!==derivMarket) stopDerivFeed();
  if (!isPepperstoneMarket()) stopPepperstoneFeed();
  if (symbol===binanceMarket) {
    startBinanceFeed();
    return;
  }
  stopBinanceFeed();
  if (isPepperstoneMarket()) {
    startPepperstoneFeed();
    return;
  }
  if (symbol===derivMarket) {
    if (!chartTypeAvailable(chartType)) changeChartType('candles');
    startDerivFeed();
    return;
  }
  const badge=$('market-data-source');
  badge.textContent='ข้อมูลจำลอง';
  badge.dataset.state='';
  badge.title='';
  // Paint the status before calculating the simulated candles on the main thread.
  requestAnimationFrame(()=>setTimeout(()=>{
    if (loadId!==chartLoadId) return;
    try { showMarketBars(demo(symbol,interval)); }
    finally { setChartLoading(false); }
  },0));
}
function showMarketBars(rows) {
  fullData = rows;
  data = fullData;
  baselinePrice = null;
  history[symbol] ??= {undo:[],redo:[]};
  if (isLiveMarket()) drawings[symbol] ??= [];
  if (!drawings[symbol]) {
    const hourly = demo(symbol,'1h');
    const point = (index,field='close') => ({time:hourly.at(index).time,price:hourly.at(index)[field]});
    drawings[symbol] = [{type:'profile',points:[point(-70),point(-30)]}];
    if (symbol === 'JPN225') {
      const recent = hourly.slice(-38,-10);
      const swing = recent.reduce((lowest,bar) => bar.low<lowest.low ? bar : lowest);
      drawings[symbol].push(
        {type:'trend',points:[point(-90,'high'),point(-54,'high')],settings:{color:'#5079cd'}},
        {type:'rectangle',points:[
          {time:hourly.at(-42).time,price:swing.low+8},
          {time:hourly.at(-4).time,price:swing.low-8}
        ],settings:{color:'#6f90ce',fill:'#7aa9f2',fillOpacity:18}}
      );
    }
  }
  drag = null;
  selected = null;
  cancelChartAlertDrag();
  selectChartAlert();
  pending = [];
  preview = null;
  refreshCandleData();
  if (data.length) {
    resetViewport();
    if (chartType==='baseline') {
      const first=Math.max(0,Math.floor(timeScale.getVisibleLogicalRange()?.from ?? 0));
      baselinePrice=data[first]?.open ?? null;
    }
    applyCandleSettings();
    refreshIndicators();
    updateOhlc(data.at(-1));
  } else {
    clearIndicatorSeries();
    indicatorData={};
    updateTreeBar(null,null);
    syncIndicatorLegend(true);
    $('ohlc').hidden=true;
  }
  $('replay').disabled=!data.length;
  $('go-date').disabled=!data.length;
  const ticker=assets[symbol].ticker ?? symbol;
  $('market-symbol').textContent = ticker;
  $('symbol-trigger').title = assets[symbol].broker.toUpperCase()+':'+ticker+' · Symbol Search (/)';
  syncCompanion();
  updateChartTypeNotice();
  renderTools();
  renderTabs();
  syncControls();
  schedule();
}

function resetViewport() {
  if (!data.length) return;
  chart.priceScale(assetScaleSide()).applyOptions({autoScale:true});
  const defaultBars = Math.max(58,Math.floor(stage.clientWidth/4.8));
  // A seconds feed can show its first live bar before the historical bars arrive.
  const visible = intervals[interval].unit==='s' ? defaultBars : Math.min(data.length,defaultBars);
  const padding = Math.ceil(120*(visible+8)/Math.max(stage.clientWidth,1));
  const future = Math.max(7,Math.min(Math.floor((visible+8)/3),padding));
  timeScale.setVisibleLogicalRange({from:data.length-visible+future-7,to:data.length+future});
}

function button(label, fn, className) {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = label;
  if (className) el.className = className;
  el.addEventListener('click',fn);
  return el;
}
function toolButton(def, fn, className) {
  const el = button(def.label,fn,className);
  const icon=plannerIcon(drawingIconFor(def));
  const title = document.createElement('span');
  title.className='group-title';
  title.textContent=def.label;
  el.replaceChildren(icon,title);
  const shortcut = Object.keys(shortcuts).find(key=>shortcuts[key] === def.id);
  if (shortcut) el.title = def.label+' ('+shortcut.toUpperCase()+')';
  return el;
}
function setTool(type) {
  quickMeasure=false;
  measuredRange=null;
  tool = type;
  menu = null;
  pending = [];
  preview = null;
  drawingPointer = null;
  drawingPress = null;
  syncSnap();
  if (!isCursor(tool)) selected = null;
  cursorDot = null;
  stage.classList.toggle('arrow-cursor',tool==='arrowCursor');
  chart.applyOptions({crosshair:{mode:tool==='arrowCursor'||tool==='dotCursor'||tool==='eraser'
    ? library.CrosshairMode.Hidden : library.CrosshairMode.Normal}});
  renderTools();
  syncControls();
  schedule();
}

function toolAvailable(id) {
  return marketHasVolume() || (!isProfile(id) && id!=='vwap');
}

function chooseTool(id,group=tools[id].group) {
  if (!toolAvailable(id)) { showChartMessage('ฟีด Deriv ไม่มีข้อมูล Volume สำหรับเครื่องมือนี้'); return; }
  if (replayMode==='pick') clearReplay();
  recentTools[group]=id;
  persist();
  setTool(id);
  stage.focus();
}

let renderedRailKey;
function renderTools() {
  const key=menu ? null : JSON.stringify([tool,marketHasVolume(),recentTools]);
  if (key && key===renderedRailKey) return;
  renderedRailKey=key;
  const railOrder=['Cursor','Lines','Fibonacci','Patterns','Position & Volume','Shapes','Notes','Measure','Favorites'];
  const defaults={Lines:'trend',Notes:'note',Fibonacci:'fib',Shapes:'rectangle','Position & Volume':'long',Measure:'measure',Cursor:'cursor',Patterns:'xabcd'};
  const rail=$('groups');
  const groupButtons=railOrder.map(name=>{
    const recent=recentTools[name];
    const id=tools[recent] && toolAvailable(recent) ? recent : defaults[name];
    function showGroup() {
      menu=menu===name?null:name;
      renderTools();
      if (menu) $('tool-menu').querySelector('.tool')?.focus({preventScroll:true});
    }
    const group=document.createElement('div');
    group.className='rail-group';
    const act=button('',id?()=>chooseTool(id,name):showGroup,'icon-button primary-tool');
    act.dataset.group=name;
    act.title=id?tools[id].label:name;
    act.setAttribute('aria-label',act.title);
    act.setAttribute('aria-pressed',!!id && (id===tool || (name==='Cursor' && isCursor(tool))));
    const selectedIcon=id && (name==='Cursor' || recentTools[name]) ? drawingIconFor(tools[id]) : railIcons[name];
    act.append(plannerIcon(selectedIcon));
    group.append(act);
    if (id) {
      const expand=button('',showGroup,'group-expand');
      expand.title=name+' tools';
      expand.setAttribute('aria-label',expand.title);
      expand.setAttribute('aria-controls','tool-menu');
      expand.setAttribute('aria-expanded',menu===name);
      group.append(expand);
    }
    return group;
  });
  rail.replaceChildren(...groupButtons);
  $('quick-profile-delta').setAttribute('aria-pressed',tool==='profileDelta');
  $('quick-profile-delta').disabled=!toolAvailable('profileDelta');
  $('quick-profile').setAttribute('aria-pressed',tool==='profile');
  $('quick-profile').disabled=!marketHasVolume();
  $('quick-profile').title=marketHasVolume()?'Fixed range volume profile (V)':'Deriv ไม่มีข้อมูล Volume';

  const panel = $('tool-menu');
  panel.hidden = !menu;
  if (menu) {
    const heading = document.createElement('h2');
    heading.textContent = ({Notes:'Text',Shapes:'Shapes & ranges','Position & Volume':'Positions & volume'})[menu] ?? menu;
    const trigger=rail.querySelector('[data-group="'+menu+'"]');
    const maxTop=Math.max(4,stage.clientHeight-308);
    const top=Math.max(4,Math.min(maxTop,trigger.getBoundingClientRect().top-stage.getBoundingClientRect().top));
    panel.style.top=top+'px';
    panel.style.maxHeight=Math.max(72,Math.min(stage.clientHeight*.72,stage.clientHeight-top-5))+'px';
    const group = groups.find(([name]) => name === menu);
    const subgroups = {
      channel:'Channels',pitchfork:'Pitchforks',gannBox:'Gann',elliottImpulse:'Elliott waves',
      cyclicLines:'Cycles',vwap:'Volume-based',arrowMarker:'Arrows',rectangle:'Shapes',...(menu==='Shapes'?{priceRange:'Ranges'}:{})
    };
    const listed=menu==='Favorites'?favorites.filter(id=>tools[id]).map(id=>[id])
      :menu==='Shapes'?[['rectangle'],['priceRange'],['profile'],['profileDelta'],...group[2].filter(([id])=>id!=='rectangle')]:group[2];
    const items = listed.flatMap(([id]) => {
      const row = document.createElement('div');
      row.className = 'tool-row';
      const starred = favorites.includes(id);
      const star = button(starred ? '★' : '☆',() => {
        favorites = starred ? favorites.filter(item=>item !== id) : [...favorites,id];
        persist();
        renderTools();
        panel.querySelector('[data-star="'+id+'"]')?.focus();
      },'star');
      star.dataset.star = id;
      star.setAttribute('aria-label','Favorite '+tools[id].label);
      star.setAttribute('aria-pressed',starred);
      const pick=toolButton(tools[id],() => chooseTool(id,group?.[0] ?? tools[id].group),'tool');
      pick.setAttribute('aria-pressed',tool===id);
      pick.disabled=!toolAvailable(id);
      if (pick.disabled) pick.title='Deriv ไม่มีข้อมูล Volume';
      row.append(pick, star);
      if (!subgroups[id]) return [row];
      const title = document.createElement('h3');
      title.className = 'tool-subgroup';
      title.textContent = subgroups[id];
      return [title,row];
    });
    if (!items.length) {
      const empty=document.createElement('p');
      empty.className='tool-empty';
      empty.textContent='กดดาวข้างเครื่องมือเพื่อเพิ่มรายการโปรด';
      items.push(empty);
    }
    panel.replaceChildren(heading,...items);
  }

}

function syncControls() {
  $('drawing-message').hidden=isCursor(tool) && replayMode!=='pick' && !(selectedObject() && isProfile(selectedObject().type));
  $('hint').hidden=isCursor(tool) && replayMode!=='pick';
  $('clear-drawings').disabled=!viewDrawings()?.length;
  $('undo').disabled = !history[symbol]?.undo.length;
  $('redo').disabled = !history[symbol]?.redo.length;
  const item=selectedObject();
  syncObjectToolbar(item && displayDrawing(item) ? item : null);
  syncObjectTree();
  if (replayMode==='pick') {
    $('hint').textContent='คลิกแท่งที่ต้องการเริ่ม Bar Replay';
  } else if (tool === 'eraser') {
    $('hint').textContent = 'Eraser · คลิกวัตถุเพื่อลบ';
  } else if (isCursor(tool)) {
    $('hint').textContent = 'คลิกขวาพื้นที่ว่างเพื่อตั้งค่ากราฟ · ดับเบิลคลิกวัตถุเพื่อตั้งค่า';
  } else {
    const instruction = tool==='highlighter' ? 'คลิกซ้ายครั้งเดียวเพื่อวางจุด หรือลากเพื่อไฮไลต์'
      : freehandTools.has(tool) ? 'กดค้างแล้วลากเพื่อวาด'
      : multiTools.has(tool) && pending.length>=tools[tool].points ? 'เพิ่มจุดต่อ หรือกด Enter เพื่อจบ'
      : 'คลิกจุดที่ '+(pending.length+1);
    const keys = tool==='rectangle' ? ' · กด Ctrl/⌘ ค้างเพื่อดูดแท่ง · Shift วาดจัตุรัส'
      : angleDrawingTools.has(tool) ? ' · กด Ctrl/⌘ ค้างเพื่อดูดแท่ง · Shift ล็อกมุม' : '';
    $('hint').textContent = tools[tool].label + ' · ' + instruction + keys;
  }
}

function removeSelected(allowLocked=false) {
  if (selected === null || drag || (selectedObject()?.locked && !allowLocked)) return;
  record();
  viewDrawings().splice(selected,1);
  selected = null;
  persist();
  syncControls();
  schedule();
}
$('remove').addEventListener('click',()=>{removeSelected(true);stage.focus({preventScroll:true});});
$('undo').addEventListener('click',() => restore('undo'));
$('redo').addEventListener('click',() => restore('redo'));

function schedule() {
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; renderChart(); });
}
function pane() { return chart.paneSize(); }
function placementPoint(point,y,mode='off') {
  if (mode==='off') return point;
  const time = nearestBar(point.time);
  const index = timeLogical(time);
  const bar = data[index];
  const x = timeScale.logicalToCoordinate(index);
  if (Math.abs(x-coord(point).x)>(mode==='strong'?48:16)) return point;
  let nearest = point.price;
  let distance = mode==='strong'?Infinity:15;
  for (const price of [bar.open,bar.high,bar.low,bar.close]) {
    const pixels = Math.abs(y-series.priceToCoordinate(price));
    if (pixels < distance) {
      nearest = price;
      distance = pixels;
    }
  }
  return {time,price:nearest};
}
function logicalX(index) {
  const whole = Math.floor(index);
  const left = timeScale.logicalToCoordinate(whole);
  if (left===null || index===whole) return left;
  return left+(index-whole)*(timeScale.logicalToCoordinate(whole+1)-left);
}
function pointAt(x,y) {
  if (!data.length) return null;
  const nearest = timeScale.coordinateToLogical(x);
  const price = series.coordinateToPrice(y);
  if (nearest === null || price === null) return null;
  const left = logicalX(nearest);
  const spacing = logicalX(nearest+1)-left;
  const index = nearest+(spacing ? (x-left)/spacing : 0);
  return {time:logicalTime(index),price};
}
function coord(point) {
  const index = timeLogical(point.time);
  return {x:logicalX(index),y:series.priceToCoordinate(point.price)};
}
function drawingCoords(item) {
  if (item.type==='anchoredText' && item.anchor) {
    const {width,height}=pane();
    return [{x:item.anchor.x*width,y:item.anchor.y*height}];
  }
  if (isPositionTool(item.type) && item.points.length===2) {
    return [...item.points,positionTarget(item.points)].map(coord);
  }
  return item.type==='channel' ? channelCoords(item.points) : item.points.map(coord);
}
function formatBarVolume(value) {
  return value==null ? '—' : formatter.format(value);
}
const decimalFormats=new Map();
function formatDecimal(value,digits) {
  if (!decimalFormats.has(digits)) {
    decimalFormats.set(digits,new Intl.NumberFormat('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits}));
  }
  return decimalFormats.get(digits).format(value);
}
function priceText(value) {
  return formatDecimal(value,chartDigits());
}
function line(a,b) {
  ctx.beginPath();
  ctx.moveTo(a.x,a.y);
  ctx.lineTo(b.x,b.y);
  ctx.stroke();
}
function alphaColor(hex,opacity) {
  return hex+Math.round(opacity*255).toString(16).padStart(2,'0');
}
function objectColor(opts,key,opacity=1) {
  return alphaColor(opts[key],opacity*((opts.colorOpacity?.[key] ?? 100)/100));
}
function label(text,x,y,foreground='#203e73',background='#f4f8ff') {
  ctx.font = '12px system-ui';
  const width = ctx.measureText(text).width+12;
  const size = pane();
  x = Math.max(2,Math.min(x,size.width-width-2));
  y = Math.max(2,Math.min(y,size.height-22));
  ctx.fillStyle = background;
  ctx.fillRect(x,y,width,20);
  ctx.fillStyle = foreground;
  ctx.fillText(text,x+6,y+14);
}

function profileShape(item) {
  const indexes = item.points.map(point => Math.floor(timeLogical(point.time)));
  const left = Math.max(0,Math.min(...indexes));
  const right = item.type==='anchoredProfile' ? data.length-1 : Math.min(data.length-1,Math.max(...indexes));
  if (left > right) return null;
  const bars = data.slice(left,right+1);
  let low = Infinity;
  let high = -Infinity;
  for (const bar of bars) {
    low = Math.min(low,bar.low);
    high = Math.max(high,bar.high);
  }
  const top = series.priceToCoordinate(high);
  const bottom = series.priceToCoordinate(low);
  const spread = timeScale.options().barSpacing;
  const x1 = timeScale.logicalToCoordinate(left) - (left === right ? spread*.5 : 0);
  const x2 = timeScale.logicalToCoordinate(right) + (left === right ? spread*.5 : 0);
  return {bars,low,high,top,bottom,x1,x2};
}
function volumeRows(bars, low, high, opts, tickSize, neutralDoji=false) {
  const priceRange = high-low;
  const step = opts.rowMode === 'ticks'
    ? Math.max(priceRange/1000,opts.ticksPerRow*tickSize) : (priceRange/opts.rowCount || tickSize);
  const count = neutralDoji && priceRange===0 ? 1 : opts.rowMode === 'ticks' ? Math.max(1,Math.min(1000,Math.ceil(priceRange/step))) : opts.rowCount;
  const rows = Array.from({length:count},()=>({up:0,down:0,neutral:0}));
  let total = 0;
  for (const bar of bars) {
    if (!Number.isFinite(bar.volume) || bar.volume<=0) continue;
    total += bar.volume;
    const first = Math.min(count-1,Math.max(0,Math.floor((bar.low-low)/step)));
    const last = Math.min(count-1,Math.max(0,Math.floor((bar.high-low)/step)));
    const direction = neutralDoji && bar.close===bar.open ? 'neutral' : bar.close>=bar.open ? 'up' : 'down';
    if (first === last) {
      rows[first][direction] += bar.volume;
      continue;
    }
    const concentration = bar.volume/(bar.high-bar.low);
    for (let index=first; index<=last; index++) {
      const min = low+index*step;
      const overlap = Math.min(min+step,bar.high)-Math.max(min,bar.low);
      rows[index][direction] += Math.max(0,overlap)*concentration;
    }
  }
  const sums = rows.map(row=>row.up+row.down+row.neutral);
  const peak = sums.indexOf(Math.max(...sums));
  let min = peak;
  let max = peak;
  let covered = sums[peak];
  while (covered+1e-8 < total*opts.valueArea/100 && (min>0 || max<count-1)) {
    if ((sums[min-1] ?? -1) >= (sums[max+1] ?? -1)) covered+=sums[--min];
    else covered+=sums[++max];
  }
  return {rows,step,total,peak,min,max};
}
function drawProfile(item,opts) {
  const shape = profileShape(item);
  if (!shape) return '';
  const {bars,low,high,top,bottom,x1,x2} = shape;
  const dual = item.type==='profileDelta';
  const profile = volumeRows(bars,low,high,opts,10**-assets[symbol].digits,dual);
  const {rows,step,total,peak,min,max} = profile;
  const limit = (x2-x1)*opts.profileWidth/100;
  const right = opts.placement === 'right';
  const magnitudes = rows.map(row=>opts.volumeMode === 'delta' ? Math.abs(row.up-row.down) : row.up+row.down);
  const largest = Math.max(...magnitudes) || 1;
  const yAt = index => series.priceToCoordinate(Math.min(high,low+index*step));
  ctx.fillStyle = objectColor(opts,'fill',opts.fillOpacity/100);
  ctx.fillRect(x1,top,x2-x1,bottom-top);
  if (dual && total===0) {
    ctx.strokeRect(x1,top,x2-x1,bottom-top);
    return 'Volume PF & Delta · ยังไม่มี Volume ในช่วงที่เลือก';
  }
  if (dual) {
    paintDeltaRows(shape,profile,opts);
  } else if (opts.showBars) rows.forEach((row,index) => {
    const y = yAt(index+1);
    const height = Math.max(.35,yAt(index)-y-.35);
    const width = magnitudes[index]/largest*limit;
    const inside = index>=min && index<=max;
    const up = inside ? 'areaUp' : 'upColor';
    const down = inside ? 'areaDown' : 'downColor';
    let edge = right ? x2 : x1;
    function segment(size,color) {
      ctx.fillStyle = objectColor(opts,color,inside ? .55 : .32);
      ctx.fillRect(right ? edge-size : edge,y,size,height);
      edge += right ? -size : size;
    }
    if (opts.volumeMode === 'split') {
      const upWidth = row.up/largest*limit;
      segment(upWidth,up);
      segment(width-upWidth,down);
    } else {
      segment(width,opts.volumeMode === 'delta' && row.down>row.up ? down : up);
    }
    if (opts.values && height>=13 && width>=34) {
      const value = opts.volumeMode==='delta' ? row.up-row.down : row.up+row.down;
      ctx.fillStyle='#172744';
      ctx.font='11px system-ui';
      ctx.textAlign=right?'right':'left';
      ctx.fillText(formatter.format(Math.round(value)),right?x2-4:x1+4,y+11,width-8);
      ctx.textAlign='left';
    }
  });
  ctx.strokeRect(x1,top,x2-x1,bottom-top);
  const peakPrice = (Math.min(high,low+(peak+1)*step)+low+peak*step)/2;
  for (const [show,y,color] of [
    [opts.showPoc,series.priceToCoordinate(peakPrice),'pocColor'],
    [opts.showVah,yAt(max+1),'valueColor'],
    [opts.showVal,yAt(min),'valueColor']
  ]) {
    if (!show) continue;
    ctx.strokeStyle = objectColor(opts,color);
    ctx.setLineDash([5,3]);
    line({x:x1,y},{x:x2,y});
  }
  let summary = 'ช่วง '+bars.length+' แท่ง · Volume '+formatter.format(total);
  if (dual) summary += ' · Δ โดยประมาณ '+signedDelta(rows.reduce((sum,row)=>sum+row.up-row.down,0));
  return summary+(opts.showPoc?' · POC '+priceText(peakPrice):'');
}

function signedDelta(value) {
  return (value>0?'+':'')+formatter.format(value);
}

// Both histograms share a price grid and volume scale. Their baseline is the first bar.
function paintDeltaRows(shape,profile,opts) {
  const {low,high,x1,x2}=shape;
  const {rows,step,peak,min,max}=profile;
  const largest=rows[peak].up+rows[peak].down+rows[peak].neutral;
  const scale=(x2-x1)*opts.profileWidth/100/largest;
  ctx.font='11px system-ui';
  rows.forEach((row,index)=>{
    const upper=series.priceToCoordinate(Math.min(high,low+(index+1)*step));
    const lower=series.priceToCoordinate(low+index*step);
    const height=Math.max(1,lower-upper-.3);
    const volume=row.up+row.down+row.neutral;
    const delta=row.up-row.down;
    function bar(start,width,color,value,align) {
      if (width<=0) return;
      ctx.fillStyle=objectColor(opts,color,.85);
      ctx.fillRect(start,upper,width,height);
      if (opts.values && height>=13) {
        const text=align==='right' ? signedDelta(value) : formatter.format(value);
        if (width<ctx.measureText(text).width+8) return;
        ctx.textAlign=align;
        ctx.fillStyle=workspaceTheme==='dark'?'#ffffff':'#101820';
        ctx.fillText(text,align==='left'?start+3:start+width-3,upper+11);
      }
    }
    if (opts.showBars) bar(x1,volume*scale,index>=min && index<=max?'areaUp':'upColor',volume,'left');
    if (opts.showDelta) {
      const width=Math.abs(delta)*scale;
      bar(x1-width,width,delta>0?'deltaPositive':'deltaNegative',delta,'right');
    }
  });
  ctx.textAlign='left';
}

function handlesFor(item) {
  if (item.type==='rectangle') return rectangleHandles(drawingCoords(item));
  if (item.type==='channel') return channelHandles(drawingCoords(item));
  if (isPositionTool(item.type)) {
    const [entry,stop,target]=drawingCoords(item);
    return [entry,{x:entry.x,y:stop.y},{x:entry.x,y:target.y},{x:stop.x,y:entry.y}];
  }
  if (!isProfile(item.type)) return drawingCoords(item);
  const shape = profileShape(item);
  if (!shape) return [];
  const y = (shape.top+shape.bottom)/2;
  const x1 = {x:shape.x1,y};
  if (item.type==='anchoredProfile') return [x1];
  const x2 = {x:shape.x2,y};
  return item.points[0].time <= item.points[1].time ? [x1,x2] : [x2,x1];
}

function drawQuickMeasure(points) {
  const [a,b]=points.map(coord);
  const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  const change=points[1].price-points[0].price;
  const color=change<0?'#cb3d55':'#2264ba';
  ctx.save();
  ctx.fillStyle=alphaColor(color,.14);
  ctx.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);
  ctx.strokeStyle=color;
  ctx.lineWidth=1.4;
  line({x:a.x,y:mid.y},{x:b.x,y:mid.y});
  line({x:mid.x,y:a.y},{x:mid.x,y:b.y});
  for (const side of [-1,1]) {
    if (Math.abs(b.x-a.x)>12) line({x:b.x,y:mid.y},{x:b.x-6*Math.sign(b.x-a.x),y:mid.y+side*5});
    if (Math.abs(b.y-a.y)>12) line({x:mid.x,y:b.y},{x:mid.x+side*5,y:b.y-6*Math.sign(b.y-a.y)});
  }
  const bars=Math.abs(Math.round(timeLogical(points[1].time))-Math.round(timeLogical(points[0].time)));
  const seconds=Math.round(Math.abs(points[1].time-points[0].time));
  const duration=[[86400,'d'],[3600,'h'],[60,'m'],[1,'s']].map(([unit,name],i,units)=>{
    const value=Math.floor((i?seconds%units[i-1][0]:seconds)/unit);
    return value?value+name:'';
  }).filter(Boolean).join(' ') || '0s';
  const percent=points[0].price ? ' ('+(100*change/points[0].price).toFixed(2)+'%)' : '';
  const ticks=formatter.format(Math.round(change*10**assets[symbol].digits));
  const rows=[priceText(change)+percent+' · '+ticks+' ticks',bars+' bars · '+duration];
  ctx.font='12px system-ui';
  const width=Math.max(...rows.map(row=>ctx.measureText(row).width))+16;
  const x=Math.max(0,Math.min(mid.x-width/2,pane().width-width));
  const y=Math.max(0,Math.min(Math.max(a.y,b.y)+6,pane().height-40));
  ctx.fillStyle=color;
  ctx.fillRect(x,y,width,40);
  ctx.fillStyle='#fff';
  ctx.textAlign='center';
  rows.forEach((row,i)=>ctx.fillText(row,x+width/2,y+15+i*17));
  ctx.restore();
}

function drawFutureHoverTime(stageHeight) {
  if (hoverX===null) return;
  const index=timeScale.coordinateToLogical(hoverX);
  if (index===null || index<data.length) return;
  const text=formatChartTime(nextBarTime(data.at(-1).time,interval,index-data.length+1));
  const height=timeScale.height?.() || 26;
  ctx.font='12px system-ui';
  const width=Math.ceil(ctx.measureText(text).width)+14;
  const x=Math.max(0,Math.min(logicalX(index)-width/2,pane().width-width));
  ctx.fillStyle='#354459';
  ctx.fillRect(x,stageHeight-height,width,height);
  ctx.fillStyle='#fff';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillText(text,x+width/2,stageHeight-height/2);
}

function drawObject(item, showHandles) {
  const {type,points} = item;
  const coords=drawingCoords(item);
  const [a,b,c] = coords;
  const {width,height} = pane();
  const opts = optionsFor(item);
  const textLayout = drawingTextLayout(item,coords,{width,height},opts);
  ctx.save();
  ctx.globalAlpha *= opts.opacity/100;
  ctx.strokeStyle = objectColor(opts,'color');
  ctx.lineWidth = opts.weight;
  ctx.setLineDash(drawingDash(opts.dash));
  let stats = '';
  if (isProfile(type)) {
    stats = drawProfile(item,opts);
  } else if (type==='circle') {
    ctx.beginPath();
    ctx.arc(a.x,a.y,Math.hypot(b.x-a.x,b.y-a.y),0,Math.PI*2);
    if (opts.circleBackground) {
      ctx.fillStyle=objectColor(opts,'fill',opts.fillOpacity/100);
      ctx.fill();
    }
    ctx.stroke();
  } else if (type==='rectangle') {
    paintStyledRectangle(a,b,{width,height},opts);
  } else if (type==='channel') {
    paintChannel(coords,{width,height},opts);
  } else if (annotatedDrawings.has(type)) {
    const segment=annotationSegment(type,a,b,{width,height},opts.extend);
    if (segment) {
      paintAnnotationLine(segment,textLayout,opts.weight);
      if (type==='trend') trendlineDecorations(item,coords,segment,opts,showHandles,{width,height});
    }
    if ((type==='horizontal' || type==='ray') && opts.label) {
      const textAbove=item.text?.trim() && annotationOptions(item,opts).vertical==='top';
      label(priceText(points[0].price),width-83,a.y+(textAbove?5:-21));
    }
  } else if (type==='triangle') {
    line(a,b);
    if (c) {line(b,c);line(c,a);}
  } else if (type === 'fib') {
    drawFibRetracement(item,a,b,opts,{width,height});
  } else if (type === 'measure') {
    ctx.fillStyle = objectColor(opts,'fill',opts.fillOpacity/100);
    ctx.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);
    ctx.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y);
    if (opts.label) {
      const change = points[1].price-points[0].price;
      const bars = Math.round(Math.abs(timeLogical(points[1].time)-timeLogical(points[0].time)));
      label(priceText(change)+' ('+(change/points[0].price*100).toFixed(2)+'%) · '+bars+' แท่ง',Math.min(a.x,b.x),Math.min(a.y,b.y)-22);
    }
  } else if (type === 'long' || type === 'short') {
    const target = c;
    ctx.fillStyle = objectColor(opts,'rewardColor',opts.fillOpacity/100);
    ctx.fillRect(a.x,a.y,b.x-a.x,target.y-a.y);
    ctx.fillStyle = objectColor(opts,'riskColor',opts.fillOpacity/100);
    ctx.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);
    line(a,{x:b.x,y:a.y});
    for (const [point,key] of [[b,'riskColor'],[target,'rewardColor']]) {
      ctx.strokeStyle=objectColor(opts,key,.6);
      line({x:a.x,y:point.y},{x:b.x,y:point.y});
    }
    if (opts.label && showHandles) paintPositionLabels(item,{entry:a,stop:b,target},opts,{width,height});
  } else if (type === 'note') {
    paintTextNote(item,a,opts,{width,height});
  } else {
    drawExtra(item,coords,opts,{width,height});
  }
  ctx.restore();
  paintDrawingText(textLayout);
  if (!item.locked && showHandles) {
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.setLineDash([]);
    ctx.strokeStyle = '#205ce2';
    const dots = handlesFor(item);
    const handles=freehandTools.has(type) && dots.length>2 ? [dots[0],dots.at(-1)] : dots;
    for (const [index,dot] of handles.entries()) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      if (type==='vertical' || (isPositionTool(type) && index>0) || (['rectangle','channel'].includes(type) && index>=4)) ctx.roundRect(dot.x-4.5,dot.y-4.5,9,9,2);
      else ctx.arc(dot.x,dot.y,isProfile(type)?5.5:4.5,0,Math.PI*2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
  return stats;
}

function renderChart() {
  positionTextEntry();
  renderCandleCountdown();
  paintChartBackdrop();
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w*ratio) || canvas.height !== Math.round(h*ratio)) {
    canvas.width = Math.round(w*ratio);
    canvas.height = Math.round(h*ratio);
  }
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,w,h);
  if (!data.length) {
    renderChartAlertTag(null);
    $('volume-scale-labels').hidden=true;
    return;
  }
  ctx.save();
  const left=plotLeft();
  ctx.translate(left,0);
  stage.style.setProperty('--plot-left',left+'px');
  ctx.beginPath();
  ctx.rect(0,0,pane().width,pane().height);
  ctx.clip();
  drawMarketSessions();
  if (!assetInFront()) renderAlternateChart();
  renderVolumeScaleLabels();
  let stats = '';
  const trendPrices=[];
  const verticalLines=[];
  let activePosition=null;
  viewDrawings().forEach((item,index) => {
    const renderedItem = editor?.original === item ? editor.draft : item;
    if (!displayDrawing(renderedItem)) return;
    const active=selected===index;
    const summary = drawObject(renderedItem,active);
    if (active && isPositionTool(renderedItem.type)) activePosition=renderedItem;
    if (renderedItem.type==='vertical') verticalLines.push(renderedItem);
    if (renderedItem.type==='trend') {
      const opts=optionsFor(renderedItem);
      if (opts.trendPriceLabels && annotationSegment('trend',...drawingCoords(renderedItem),pane(),opts.extend)) {
        trendPrices.push(...trendlinePriceLabels(renderedItem,opts));
      }
    }
    if (summary && (!stats || selected === index)) stats = summary;
  });
  if (assetInFront()) renderAlternateChart();
  renderChartAlerts();
  if (measuredRange) drawQuickMeasure(measuredRange.points);
  if (stroke && (stroke.points.length>1 || stroke.type==='highlighter')) drawObject(stroke,false);
  if (pending.length && preview) {
    ctx.save();
    ctx.globalAlpha = .65;
    if (quickMeasure) drawQuickMeasure([pending[0],preview]);
    else drawObject({type:tool,points:[...pending,preview],settings:newDrawingSettings(tool)},false);
    ctx.restore();
  }
  if (preview && drawingPointer && effectiveSnap(drawingPointer)!=='off' && !isProfile(tool)) {
    const point=coord(preview);
    ctx.strokeStyle='#4088fa';
    ctx.lineWidth=1.6;
    ctx.beginPath();
    ctx.arc(point.x,point.y,4,0,Math.PI*2);
    ctx.stroke();
  }
  if (cursorDot && tool==='dotCursor') {
    ctx.beginPath();
    ctx.fillStyle='#1b3860';
    ctx.arc(cursorDot.x,cursorDot.y,3,0,Math.PI*2);
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.translate(left,0);
  drawFutureTimeLabels(pane(),h);
  for (const item of verticalLines) paintVerticalLineAxis(item,pane(),h);
  drawFutureHoverTime(h);
  ctx.restore();
  if (activePosition) paintPositionPrices(activePosition,left,pane(),w);
  paintTrendlinePrices(trendPrices,left,pane(),w);
  $('profile-stats').textContent = stats;
}

function distanceToSegment(x,y,a,b) {
  const dx = b.x-a.x;
  const dy = b.y-a.y;
  const t = Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy || 1)));
  return Math.hypot(x-(a.x+t*dx),y-(a.y+t*dy));
}

function hitDrawing(x,y) {
  const items = viewDrawings();
  for (let index = items.length-1; index >= 0; index--) {
    const item = items[index];
    if (!displayDrawing(item)) continue;
    const points = handlesFor(item);
    if (!points.length) continue;
    const hasResizeHandles=['rectangle','channel'].includes(item.type);
    const handle = hasResizeHandles ? nearestDrawingHandle(points,x,y) : points.findIndex((p,i)=>(!freehandTools.has(item.type)||i===0||i===points.length-1) && Math.hypot(x-p.x,y-p.y)<11);
    if (handle >= 0 && (!(isProfile(item.type) || isPositionTool(item.type) || hasResizeHandles) || selected===index)) return {index,handle};
    const coords=drawingCoords(item);
    const [a,b,c] = coords;
    const opts=optionsFor(item);
    const size=pane();
    const near = (start,end) => distanceToSegment(x,y,start,end) < 7;
    const inX = b && x >= Math.min(a.x,b.x) && x<=Math.max(a.x,b.x);
    const inY = (start,end) => y>=Math.min(start,end) && y<=Math.max(start,end);
    let hit = false;
    switch (item.type) {
      case 'horizontal':
      case 'ray':
      case 'vertical':
      case 'trend':
      case 'rayLine':
      case 'extendedLine': {
        const segment=annotationSegment(item.type,a,b,size,opts.extend);
        hit=segment && near(...segment);
        break;
      }
      case 'circle': {
        const radius=Math.hypot(b.x-a.x,b.y-a.y);
        const distance=Math.hypot(x-a.x,y-a.y);
        hit=Math.abs(distance-radius)<=6+opts.weight/2 || (opts.circleBackground && distance<radius);
        break;
      }
      case 'rectangle': {
        const {left,right,top,bottom}=rectangleBounds(a,b,size,opts.extend);
        hit=x>=left && x<=right && inY(top,bottom);
        break;
      }
      case 'measure': hit = inX && inY(a.y,b.y); break;
      case 'fib':
        hit = inX && inY(a.y,b.y) || opts.fibTrend && near(a,b) || hitFibRetracement(item,a,b,opts,x,y,size.width);
        break;
      case 'long':
      case 'short': hit = inX && inY(b.y,c.y); break;
      case 'profile':
      case 'profileDelta':
      case 'anchoredProfile': {
        const shape = profileShape(item);
        hit = shape && inY(shape.top,shape.bottom) && x>=shape.x1-5 && x<=shape.x2+5;
        if (!hit && item.type==='profileDelta' && shape && opts.showDelta && inY(shape.top-1,shape.bottom+1)) {
          const limit=(shape.x2-shape.x1)*opts.profileWidth/100;
          if (x<shape.x1 && x>=shape.x1-limit) {
            const profile=volumeRows(shape.bars,shape.low,shape.high,opts,10**-assets[symbol].digits,true);
            const price=series.coordinateToPrice(y);
            const index=Math.max(0,Math.min(profile.rows.length-1,Math.floor((price-shape.low)/profile.step)));
            const row=profile.rows[index], peak=profile.rows[profile.peak];
            const scale=limit/(peak.up+peak.down+peak.neutral || 1);
            hit=shape.x1-x<=Math.abs(row.up-row.down)*scale;
          }
        }
        break;
      }
      case 'note': {
        const box=noteBox(item,a,opts,size);
        hit=x>=box.x && x<=box.x+box.width && y>=box.y && y<=box.y+box.height;
        break;
      }
      case 'triangle': hit = near(a,b) || near(b,c) || near(c,a); break;
      case 'channel': hit = hitChannel(coords,size,opts,x,y); break;
      default: hit = hitExtra(item,coords,x,y,pane());
    }
    if (hit || hitDrawingText(item,coords,size,opts,x,y)) return {index,handle:-1};
  }
  return null;
}

function eventPoint(event) {
  const bounds = stage.getBoundingClientRect();
  return {x:event.clientX-bounds.left-plotLeft(),y:event.clientY-bounds.top};
}
function inPane(x,y) {
  const size = pane();
  return x>=0 && y>=0 && x<size.width && y<size.height;
}
function block(event) {
  event.preventDefault();
  event.stopPropagation();
}
function nearestBar(time) {
  const index = Math.round(timeLogical(time));
  return data[Math.max(0,Math.min(data.length-1,index))].time;
}

function place(point) {
  if (tool==='vertical') point.time=verticalBarTime(Math.round(timeLogical(point.time)));
  if (isProfile(tool)) point.time = nearestBar(point.time);
  pending.push(point);
  preview = point;
  if ((multiTools.has(tool) && pending.length<250) || pending.length<tools[tool].points) {
    syncControls();
    schedule();
    return;
  }
  finishDrawing();
}
function finishDrawing() {
  if (pending.length<tools[tool].points) return;
  const item = {type:tool,points:pending,settings:structuredClone(newDrawingSettings(tool))};
  if (quickMeasure) {
    setTool('cursor');
    measuredRange=item;
    schedule();
    return;
  }
  if (tool==='note') {placeTextNote(item);return;}
  if (noteTools.has(tool)) {
    const text = window.prompt(tool==='table'?'ข้อความในตาราง ใช้ | คั่นคอลัมน์ และ ; คั่นแถว':'ข้อความที่จะแสดงบนกราฟ');
    if (!text?.trim()) {setTool('cursor'); return;}
    item.text = text.trim().slice(0,75);
  }
  if (tool==='anchoredText') {
    const {width,height}=pane();
    const {x,y}=coord(item.points[0]);
    item.anchor={x:x/width,y:y/height};
  }
  if (tool === 'long' || tool === 'short') {
    const [entry,stop] = pending;
    const minRisk = 10**-assets[symbol].digits;
    const risk = Math.max(minRisk,Math.abs(entry.price-stop.price));
    const direction = tool === 'long' ? 1 : -1;
    stop.price = entry.price-risk*direction;
    item.points.push({time:stop.time,price:entry.price+2*risk*direction});
  }
  if (tool==='channel') setChannelOffset(item.points,channelPriceOffset(item.points));
  commitDrawing(item);
}
function commitDrawing(item) {
  record();
  const index=viewDrawings().push(item)-1;
  selected=isProfile(item.type) || isPositionTool(item.type) ? null : index;
  drawingsHidden = false;
  persist();
  setTool('cursor');
}

let drawingTap=null;
stage.addEventListener('pointerdown',event => {
  drawingTap=null;
  suppressDrawingContextMenu=false;
  if (!data.length || event.button !== 0 || drag || stroke || chartAlertPress || event.target.closest('#chart-alert-labels')) return;
  if (event.target.closest('#tool-menu, #selection-tools, .chart-widget')) {
    selectChartAlert();
    return;
  }
  const {x,y} = eventPoint(event);
  if (!inPane(x,y)) {
    selectChartAlert();
    if (tool==='highlighter' || selectedObject()?.type==='highlighter') {
      selected=null;
      setTool('cursor');
    }
    return;
  }
  if (replayMode==='pick') {
    selectChartAlert();
    block(event);
    pickReplay(x);
    return;
  }
  const startRuler=event.shiftKey && isCursor(tool) && tool!=='eraser';
  if (!startRuler && beginChartAlertDrag(event,x,y)) {
    selected=null;
    stage.focus({preventScroll:true});
    syncControls();
    schedule();
    return;
  }
  const hit = isCursor(tool) ? hitDrawing(x,y) : null;
  if (!startRuler && event.ctrlKey && isCursor(tool) && !hit) return;
  if (startRuler && (!hit || hit.index!==selected)) {
    setTool('measure');
    quickMeasure=true;
  }
  if (menu) {
    menu = null;
    renderTools();
  }
  if (!isCursor(tool)) {
    const point = freehandTools.has(tool) ? pointAt(x,y) : drawingPointAt(x,y,event,tool,pending[0]);
    if (!point) return;
    drawingPointer=drawingPointerState(event,x,y);
    suppressDrawingContextMenu=event.ctrlKey;
    syncSnap(drawingPointer);
    block(event);
    stage.focus({preventScroll:true});
    if (freehandTools.has(tool)) {
      stroke = {type:tool,id:event.pointerId,points:[point],settings:structuredClone(newDrawingSettings(tool))};
      stage.setPointerCapture(event.pointerId);
      schedule();
    } else {
      if (multiTools.has(tool) && event.detail>1) return;
      if (!pending.length && (quickMeasure || ['trend','rectangle','channel','circle'].includes(tool))) {
        drawingPress={x,y,id:event.pointerId};
        stage.setPointerCapture(event.pointerId);
      }
      place(point);
    }
    return;
  }
  if (hit === null) {
    measuredRange=null;
    selected = null;
    syncControls();
    schedule();
    return;
  }
  const item=viewDrawings()[hit.index];
  if (tool!=='eraser' && (item.locked || (!event.altKey && selected!==hit.index))) {
    // Pass the whole drag to the chart. Select only if the pointer ends as a tap.
    drawingTap={id:event.pointerId,x:event.clientX,y:event.clientY,item};
    return;
  }
  selected=hit.index;
  suppressDrawingContextMenu=event.ctrlKey;
  block(event);
  stage.focus({preventScroll:true});
  if (tool==='eraser') {
    removeSelected();
    syncControls();
    schedule();
    return;
  }
  drag = {...hit,handle:event.altKey ? -1 : hit.handle,id:event.pointerId,x,y,start:pointAt(x,y),
    original:structuredClone(viewDrawings()[selected]), snapshot:structuredClone(viewDrawings()), moved:false};
  drawingPointer=drawingPointerState(event,x,y);
  syncSnap(drag.handle>=0 ? drawingPointer : null);
  stage.setPointerCapture(event.pointerId);
  syncControls();
  schedule();
},true);

stage.addEventListener('dblclick',event => {
  if (multiTools.has(tool)) {block(event);finishDrawing();return;}
  if (!isCursor(tool) || tool==='eraser' || event.target.closest('#tool-menu, #selection-tools, .chart-widget')) return;
  const {x,y} = eventPoint(event);
  if (!inPane(x,y)) return;
  const hit = hitDrawing(x,y);
  if (hit) {
    block(event);
    openEditor(hit.index);
  }
},true);

stage.addEventListener('pointermove',event => {
  if (drawingTap?.id===event.pointerId && Math.hypot(event.clientX-drawingTap.x,event.clientY-drawingTap.y)>5) drawingTap=null;
  if (!data.length) return;
  const {x,y} = eventPoint(event);
  const aboveTimeAxis=y>=0 && y<stage.clientHeight-(timeScale.height?.() || 26);
  hoverX=x>=0 && x<pane().width && aboveTimeAxis && !event.target.closest('.chart-widget, #tool-menu, #selection-tools') ? x : null;
  schedule();
  if (event.buttons && x>=pane().width) schedule();
  if (moveChartAlertDrag(event,y)) return;
  if (stroke?.id === event.pointerId) {
    block(event);
    const next = pointAt(x,y);
    const last = coord(stroke.points.at(-1));
    const threshold=stroke.type==='highlighter' && stroke.points.length===1 ? 6 : 3;
    if (next && stroke.points.length<700 && Math.hypot(x-last.x,y-last.y)>threshold) stroke.points.push(next);
    schedule();
    return;
  }
  const active = drag?.id === event.pointerId;
  if (!active && (event.target.closest('#tool-menu, #selection-tools, .chart-widget') || !inPane(x,y))) return;
  if (active) block(event);
  drawingPointer=drawingPointerState(event,x,y);
  updateDrawingPointer(drawingPointer);
},true);

function updateDrawingPointer(pointer) {
  const {x,y} = pointer;
  if (drag?.id===pointer.id) {
    const item = viewDrawings()[drag.index];
    const handle = drag.handle;
    let dx=x-drag.x;
    let dy=y-drag.y;
    if (handle<0 && pointer.shiftKey) {
      if (Math.abs(dx)>=Math.abs(dy)) dy=0;
      else dx=0;
    }
    syncSnap(handle>=0 ? pointer : null);
    if (!drag.moved && !dx && !dy) return;
    let points = drag.original.points.map(point => ({...point}));
    if (isPositionTool(item.type) && points.length===2) points.push(positionTarget(points));
    if (item.type==='anchoredText' && drag.original.anchor) {
      const {width,height}=pane();
      const clamp=value=>Math.max(0,Math.min(1,value));
      item.anchor={
        x:clamp(drag.original.anchor.x+dx/width),
        y:clamp(drag.original.anchor.y+dy/height)
      };
      drag.moved = true;
      schedule();
      return;
    }
    if (isProfile(item.type)) {
      const next = pointAt(x,y);
      if (!next || !drag.start) return;
      if (handle < 0) {
        const shift=Math.round(timeLogical(next.time)-timeLogical(drag.start.time));
        const indexes=points.map(point=>Math.round(timeLogical(nearestBar(point.time))));
        const bounded=Math.max(-Math.min(...indexes),Math.min(data.length-1-Math.max(...indexes),shift));
        points.forEach((point,i)=>{point.time=data[indexes[i]+bounded].time;});
      } else {
        points[handle].time = nearestBar(logicalTime(timeLogical(points[handle].time)+timeLogical(next.time)-timeLogical(drag.start.time)));
      }
    } else if (handle < 0 || (item.type==='circle' && handle===0)) {
      if (item.type==='channel') {
        const offset=channelPriceOffset(points);
        points=points.slice(0,2).map(point=>movePoint(point,dx,dy));
        setChannelOffset(points,offset);
      } else points=points.map(point=>movePoint(point,dx,dy));
    } else if (item.type==='channel') {
      resizeChannel(points,handle,dx,dy,pointer);
    } else if (item.type==='rectangle') {
      resizeRectangle(points,handle,dx,dy,pointer);
    } else {
      const origin = isPositionTool(item.type) ? handlesFor(drag.original)[handle] : coord(points[handle]);
      const anchor = handle===0 ? points[1] : points[0];
      const moved = drawingPointAt(origin.x+dx,origin.y+dy,pointer,item.type,anchor);
      if (!moved) return;
      if (isPositionTool(item.type)) {
        const [entry,stop,target]=points;
        const sign=item.type==='long'?1:-1;
        const min=10**-assets[symbol].digits;
        if (handle===0) {
          entry.time=moved.time;
          if (dy) entry.price=sign*Math.max(sign*stop.price+min,Math.min(sign*target.price-min,sign*moved.price));
        } else if (handle===1 && dy) {
          stop.price=sign*Math.min(sign*moved.price,sign*entry.price-min);
        } else if (handle===2 && dy) {
          target.price=sign*Math.max(sign*moved.price,sign*entry.price+min);
        } else if (handle===3) {
          stop.time=target.time=moved.time;
        }
      } else points[handle]=moved;
    }
    if (item.type==='vertical' && dx) points[0].time=verticalBarTime(Math.round(timeLogical(points[0].time)));
    if (item.points.every((point,index) => point.price===points[index].price && point.time===points[index].time)) return;
    item.points = points;
    drag.moved = true;
  } else if (!isCursor(tool) && !freehandTools.has(tool)) {
    syncSnap(pointer);
    preview = drawingPointAt(x,y,pointer,tool,pending[0]);
    stage.style.cursor = 'crosshair';
  } else if (isCursor(tool)) {
    const hit = hitDrawing(x,y);
    if (tool==='dotCursor') cursorDot={x,y};
    const editable=hit && !viewDrawings()[hit.index].locked && (pointer.altKey || selected===hit.index);
    stage.style.cursor = tool==='eraser'?'crosshair':!editable?'':isProfile(viewDrawings()[hit.index].type)&&hit.handle>=0?'ew-resize':'move';
  }
  schedule();
}

stage.addEventListener('pointercancel',()=>{drawingTap=null;});
stage.addEventListener('pointerup',event=>{
  if (drawingTap?.id===event.pointerId) {
    const tap=drawingTap;
    drawingTap=null;
    const index=viewDrawings().indexOf(tap.item);
    if (index>=0 && Math.hypot(event.clientX-tap.x,event.clientY-tap.y)<=5) {
      selected=index;
      syncControls();
      schedule();
    }
  }
  if (stroke?.type==='highlighter' && stroke.id===event.pointerId) {
    endDrag(event);
    return;
  }
  if (finishChartAlertDrag(event)) return;
  if (drawingPress?.id!==event.pointerId) return;
  const {x,y}=eventPoint(event);
  const start=drawingPress;
  drawingPress=null;
  if (Math.hypot(x-start.x,y-start.y)<6 || pending.length!==1) return;
  const point=drawingPointAt(x,y,event,tool,pending[0]);
  if (point) place(point);
},true);

function endDrag(event) {
  if (finishChartAlertDrag(event,true)) return;
  if (drawingPress?.id===event.pointerId) drawingPress=null;
  if (stroke?.id===event.pointerId) {
    const {type,points,settings}=stroke;
    stroke=null;
    const completed=type==='highlighter' ? event.type==='pointerup'
      : event.type!=='pointercancel' && points.length>1;
    if (completed) commitDrawing({type,points,settings});
    else if (type==='highlighter') setTool('cursor');
    else schedule();
    return;
  }
  if (drag?.id !== event.pointerId) return;
  if (drag.moved) {
    const stack = history[symbol];
    stack.undo.push(drag.snapshot);
    if (stack.undo.length > 40) stack.undo.shift();
    stack.redo.length = 0;
    persist();
  }
  drag = null;
  drawingPointer=null;
  syncSnap();
  syncControls();
  schedule();
}
stage.addEventListener('lostpointercapture',endDrag);
stage.addEventListener('pointercancel',endDrag);
stage.addEventListener('pointerleave',() => {
  hoverX=null;
  schedule();
  if (!drag && !drawingPress) {
    preview=null;
    cursorDot=null;
    drawingPointer=null;
    syncSnap();
    schedule();
  }
});
stage.addEventListener('wheel',schedule,{passive:true});
function syncSnap(modifiers) {
  const control=$('snap');
  const active=effectiveSnap(modifiers)!=='off';
  const strength=snapStrength==='strong'?'แรง':'อ่อน';
  const title='แม่เหล็ก'+strength+' · '+(active?'กำลังดูดจุด':'กด Ctrl/⌘ ค้างเพื่อดูดจุด')+' · M ปรับแรงดูด';
  if (control.title===title) return;
  control.setAttribute('aria-pressed',active);
  control.title=title;
  control.setAttribute('aria-label',title);
}
function toggleSnapStrength() {
  snapStrength=snapStrength==='strong'?'weak':'strong';
  syncSnap(drag || !isCursor(tool) ? drawingPointer : null);
  persist();
  showChartMessage('แม่เหล็ก'+(snapStrength==='strong'?'แรง':'อ่อน')+' · กด Ctrl/⌘ ค้างเพื่อดูดจุด');
}
syncSnap();
$('snap').addEventListener('click',toggleSnapStrength);
$('reset-view').addEventListener('click',() => { resetViewport(); schedule(); });
document.addEventListener('keyup',refreshDrawingModifier);
window.addEventListener('blur',()=>{
  cancelChartAlertDrag();
  drawingPointer=null;
  syncSnap();
});
document.addEventListener('keydown',event => {
  if ($('indicator-settings').open || $('chart-table').open || $('symbol-dialog').open || $('alert-dialog').open || editor || $('chart-settings').open || $('chart-context').matches(':popover-open') || $('indicator-dialog').open || $('date-dialog').open
    || event.target.closest('input, textarea, select, .color-popover, .toolbar-dropdown')) return;
  if (refreshDrawingModifier(event) || handleDrawingClipboard(event)) return;
  if (event.altKey && !event.ctrlKey && !event.metaKey) {
    const command={a:'alert-open',s:'capture',g:'go-date'}[event.key.toLowerCase()];
    if (command) {event.preventDefault();$(command).click();return;}
  }
  if (event.key==='/' && !event.ctrlKey && !event.metaKey && !event.altKey && !drag && !stroke) {
    event.preventDefault();
    openSymbolSearch();
    return;
  }
  if (event.key === 'Escape') {
    measuredRange=null;
    schedule();
    cancelChartAlertDrag();
    selectChartAlert();
    if (menu) {
      const group=menu;
      menu=null;
      renderTools();
      $('groups').querySelector('[data-group="'+group+'"]')?.focus({preventScroll:true});
      return;
    }
    if (replayMode==='pick') clearReplay();
    selected=null;
    setTool('cursor');
  } else if (replayMode==='active' && ['ArrowLeft','ArrowRight'].includes(event.key)) {
    event.preventDefault();
    advanceReplay(event.key==='ArrowLeft'?-1:1,event.shiftKey?5:1);
  } else if (event.key==='Enter' && multiTools.has(tool) && pending.length>=tools[tool].points) {
    event.preventDefault();
    finishDrawing();
  } else if (event.key === 'Delete' && selected !== null) {
    event.preventDefault();
    removeSelected();
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    restore(event.shiftKey ? 'redo' : 'undo');
  } else if (!event.ctrlKey && !event.metaKey && !event.altKey && !drag) {
    const key = event.key.toLowerCase();
    if (key === 'm') toggleSnapStrength();
    else if (shortcuts[key]) chooseTool(shortcuts[key]);
  }
});

const drawDefaults = {
  color:'#315fc8', weight:1, dash:'solid', opacity:100, fill:'#638bf3', fillOpacity:13,
  rewardColor:'#26865b', riskColor:'#b84562', label:true,
  extend:'none',showBorder:true,showFill:true,showMidline:false,midColor:'#638bf3',midWeight:1,midDash:'dash',
  fibLevels:[0,.236,.382,.5,.618,.786,1],
  rowMode:'count', rowCount:32, ticksPerRow:20, volumeMode:'total', valueArea:70,
  showBars:true, values:false, profileWidth:67, placement:'left',
  upColor:'#528bf5', downColor:'#b85b7f', areaUp:'#356ee0', areaDown:'#ac3162',
  showPoc:true, pocColor:'#a66900', showVah:false, showVal:false, valueColor:'#bf7700'
};
const deltaProfileDefaults = {
  rowCount:96,profileWidth:25,showDelta:true,fillOpacity:0,color:'#8b8633',
  upColor:'#debd45',areaUp:'#d46b32',deltaPositive:'#52b65e',deltaNegative:'#a35cce',
  pocColor:'#cc5092',showVah:true,showVal:true,valueColor:'#819394'
};
const objectDialog = $('object-settings');
const objectForm = $('object-form');
let editor = null;

function optionsFor(item) {
  const toolDefaults = item.type==='profileDelta' ? deltaProfileDefaults : isPositionTool(item.type) ? positionDefaults : {};
  const defaults=item.type==='trend' ? trendlineDefaults : item.type==='channel' ? channelDefaults : null;
  const opts = {...drawDefaults,...toolDefaults,...defaults,...item.settings};
  if (item.type==='note') {
    opts.noteBackground ??= true;
    opts.noteBorder ??= false;
    opts.noteBorderColor ??= '#555555';
    opts.textSize ??= 12;
    opts.textWrap ??= false;
  }
  if (item.type==='vertical') {
    opts.extendPanes ??= true;
    opts.timeLabel ??= true;
    opts.textOrientation ??= 'vertical';
  }
  if (item.type==='highlighter') return highlighterOptions(opts);
  return item.type==='fib' ? fibOptions(opts) : opts;
}
function defaultToolSettings(type) {
  if (type==='note') return {color:'#2962ff',textSize:14,noteBackground:false,fill:'#2962ff',fillOpacity:15};
  if (type==='circle') return {color:'#ff9800',weight:2,circleBackground:true,fill:'#ff9800',fillOpacity:20,textColor:'#ff9800',textSize:14};
  if (type==='vertical') return {color:'#2962ff',weight:2,textSize:14,textVertical:'inside',textHorizontal:'onLine',textColor:'#2962ff'};
  if (type==='fib') return freshFibSettings();
  if (type==='highlighter') return highlighterDefaults;
  return isPositionTool(type) ? {positionSizing:'lots'} : undefined;
}
function newDrawingSettings(type) {
  if (type==='circle' || type==='note') return {...defaultToolSettings(type),...drawingSettings[type]};
  return drawingSettings[type] ?? defaultToolSettings(type);
}
function rememberDrawingSettings(item) {
  drawingSettings[item.type] = structuredClone(item.settings ?? {});
}
function defaultDrawingSettings(type) {
  return optionsFor({type,settings:defaultToolSettings(type)});
}
function visibleOn(item) {
  const timeframeRange=drawingTimeframeRange(item);
  if (timeframeRange) {
    const {count}=intervals[interval];
    return timeframeRange.enabled && count>=timeframeRange.min && count<=timeframeRange.max && !timeframeRange.excluded?.includes(count);
  }
  if (item.timeframes) return item.timeframes.includes(interval);
  const timeframe=intervals[interval];
  const range=isPositionTool(item.type) && item.settings?.positionVisibility?.[timeframe?.unit];
  return !range || (range.enabled && timeframe.count>=range.min && timeframe.count<=range.max);
}
function displayDrawing(item) {
  return !drawingsHidden && !item.hidden && toolAvailable(item.type) && visibleOn(item) && (replayMode!=='active' || isProfile(item.type) || item.type==='anchoredText'
    || item.points.every(point=>point.time<=data.at(-1).time));
}
function selectedObject() {
  return selected === null ? null : viewDrawings()[selected];
}
function openEditor(index,initialTab) {
  if (drag || editor || !viewDrawings()[index]) return;
  selected = index;
  setTool('cursor');
  const original = viewDrawings()[index];
  const draft = structuredClone(original);
  if (isPositionTool(draft.type) && draft.points.length===2) draft.points.push(positionTarget(draft.points));
  if (draft.type==='channel') setChannelOffset(draft.points,channelPriceOffset(draft.points));
  draft.settings = optionsFor(draft);
  editor = {index,original,draft,tab:initialTab ?? (draft.type==='note'?'text':isProfile(draft.type) || isPositionTool(draft.type) ? 'inputs' : 'style')};
  const retracement = draft.type==='fib';
  const rectangle = draft.type==='rectangle';
  const trendline=draft.type==='trend';
  const vertical=draft.type==='vertical';
  const circle=draft.type==='circle';
  const textNote=draft.type==='note';
  objectDialog.dataset.textNote=String(textNote);
  objectDialog.dataset.circle=String(circle);
  objectDialog.dataset.vertical=String(vertical);
  objectDialog.dataset.rectangle=String(rectangle);
  objectDialog.dataset.trendline=String(trendline);
  const channel=draft.type==='channel';
  objectDialog.dataset.channel=String(channel);
  const highlighter=draft.type==='highlighter';
  objectDialog.dataset.highlighter=String(highlighter);
  $('object-title').textContent = (retracement || trendline || vertical || circle || channel || textNote || highlighter) && draft.name ? draft.name : retracement ? 'Fib Retracement' : tools[draft.type].label;
  objectDialog.dataset.fib=String(retracement);
  const position=isPositionTool(draft.type);
  objectDialog.dataset.position=String(position);
  const hasTemplates=retracement || rectangle || trendline || vertical || circle || channel || textNote || highlighter || position;
  $('object-templates').hidden=!hasTemplates;
  $('object-reset').hidden=hasTemplates;
  $('object-error').textContent = '';
  renderEditor();
  objectDialog.showModal();
  schedule();
}

function renderEditor() {
  const item = editor.draft;
  const opts = item.settings;
  const fields = $('object-fields');
  const type = item.type;
  const volumeProfile = isProfile(type);
  const adjustableFib = ['fibExtension','fibChannel','fibFan','fibCircles','fibArcs','fibWedge'].includes(type);
  const isPosition = isPositionTool(type);
  const rectangle=type==='rectangle';
  const trendline=type==='trend';
  const channel=type==='channel';
  const vertical=type==='vertical';
  const circle=type==='circle';
  const detailedDrawing=rectangle || trendline || channel || vertical || circle;
  const retracement=type==='fib';
  const highlighter=type==='highlighter';
  const textNote=type==='note';
  const tabs = textNote ? {text:'Text',visibility:'Visibility'} : detailedDrawing ? {style:'Style',text:'Text',coordinates:'Coordinates',visibility:'Visibility'}
    : highlighter ? {style:'Style',visibility:'Visibility'}
    : retracement ? {style:'Style',coordinates:'Coordinates',visibility:'Visibility'}
    : isPosition ? {inputs:'Inputs',style:'Style',visibility:'Visibility'} : {
    ...(isPosition || volumeProfile || adjustableFib || noteTools.has(type) ? {inputs:'พารามิเตอร์'} : {}),
    style:'รูปแบบ', ...(annotatedDrawings.has(type)?{text:'Text'}:{}),coordinates:'ตำแหน่ง',visibility:'การแสดงผล'
  };
  $('object-tabs').replaceChildren(...Object.entries(tabs).map(([key,title]) => {
    const tab = button(title,() => {
      if (!objectForm.reportValidity()) return;
      editor.tab = key;
      renderEditor();
      $('object-tabs').querySelector('[aria-pressed="true"]').focus();
    });
    tab.setAttribute('aria-pressed',key === editor.tab);
    return tab;
  }));
  fields.replaceChildren();
  fields.scrollTop = 0;

  function field(parent,labelText,kind,value,update,attributes={}) {
    const row = document.createElement('label');
    row.className = 'object-row';
    const label = document.createElement('span');
    label.textContent = labelText;
    const input = document.createElement(kind === 'select' ? 'select' : 'input');
    if (isPosition || detailedDrawing || retracement || highlighter || textNote) input.setAttribute('aria-label',labelText);
    if (kind === 'select') {
      for (const [key,title] of Object.entries(attributes)) {
        const option = document.createElement('option');
        option.value = key;
        option.textContent = title;
        input.append(option);
      }
    } else {
      input.type = kind;
      Object.entries(attributes).forEach(([key,v]) => input.setAttribute(key,v));
    }
    if (kind === 'checkbox') input.checked = value;
    else input.value = value;
    input.addEventListener('input',() => {
      input.setCustomValidity('');
      if (!input.validity.valid) return;
      update(kind === 'checkbox' ? input.checked : kind === 'number' ? input.valueAsNumber : input.value,input);
      $('object-error').textContent = '';
      schedule();
    });
    row.append(label,input);
    parent.append(row);
    return input;
  }
  function setting(key,label,kind,attributes) {
    if (kind==='color') {
      const row = document.createElement('div');
      row.className='object-row';
      const title = document.createElement('span');
      title.textContent=label;
      const control = colorControl(label,opts[key],opts.colorOpacity?.[key] ?? 100,(hex,opacity)=>{
        opts[key]=hex;
        opts.colorOpacity={...opts.colorOpacity,[key]:opacity};
        schedule();
      });
      row.append(title,control);
      fields.append(row);
    } else {
      return field(fields,label,kind,opts[key],value => { opts[key]=value; },attributes);
    }
  }
  function number(key,label,min,max) {
    setting(key,label,'number',{required:'',min,max,step:1});
  }
  function note(text) {
    const el = document.createElement('p');
    el.className = 'object-note';
    el.textContent = text;
    fields.append(el);
  }

  if (editor.tab === 'inputs') {
    if (isPosition) {
      renderPositionInputs(item,fields,field,setting);
    } else if (volumeProfile) {
      setting('rowMode','ขนาดแถวตาม','select',{count:'จำนวนแถว',ticks:'จำนวน Tick ต่อแถว'});
      number('rowCount','จำนวนแถว',1,1000);
      number('ticksPerRow','Tick ต่อแถว',1,1000000);
      if (type!=='profileDelta') setting('volumeMode','ประเภท Volume','select',{total:'รวม',split:'แยกขึ้น / ลง',delta:'Delta'});
      number('valueArea','Value Area (%)',1,100);
      if (type==='profileDelta') note('ขวาแสดง Volume รวม ซ้ายแสดง Delta โดยประมาณจาก Volume ของแท่งขึ้นลบแท่งลง กระจายตามช่วงราคา แท่งเปิดเท่าปิดมี Delta เป็นศูนย์ สำหรับ Pepperstone ใช้ Tick Volume');
      else note('ใช้ค่าตามโหมดแถวที่เลือก สูงสุด 1,000 แถว ประมาณ Volume จากช่วงราคาของแท่งและแยกขาขึ้น–ลงตามราคาเปิด–ปิด');
    } else if (adjustableFib) {
      field(fields,'ระดับ Fibonacci','text',opts.fibLevels.join(', '),(value,input) => {
        const parts = value.split(',').map(text=>text.trim());
        const levels = parts.map(Number);
        if (parts.some(text=>!text) || levels.length > 20 || levels.some(n=>!Number.isFinite(n) || Math.abs(n)>20)) {
          input.setCustomValidity('ใส่ได้สูงสุด 20 ระดับ โดยใช้ตัวเลขระหว่าง -20 ถึง 20');
          return;
        }
        opts.fibLevels = [...new Set(levels)].sort((a,b)=>a-b);
      },{required:''});
      note('คั่นระดับด้วยเครื่องหมายจุลภาค เช่น 0, 0.5, 0.618, 0.705, 1');
    } else {
      field(fields,'ข้อความ','text',item.text ?? '',value=>{item.text=value;},{maxlength:75,required:''});
    }
  } else if (editor.tab === 'text') {
    if (textNote) field(fields,'ชื่อวัตถุ','text',item.name ?? '',value=>{
      item.name=value.trim();
      $('object-title').textContent=item.name || 'Text';
    },{maxlength:60,placeholder:'Text'});
    renderDrawingTextFields(item,opts,fields,setting);
    if (textNote) renderTextNoteOptions(fields,opts,field,setting);
  } else if (editor.tab === 'style' && isPosition) {
    renderPositionStyle(fields,opts,field,setting);
  } else if (editor.tab === 'style' && highlighter) {
    field(fields,'ชื่อไฮไลต์','text',item.name ?? '',value=>{
      item.name=value.trim();
      $('object-title').textContent=item.name || tools.highlighter.label;
    },{maxlength:60,placeholder:tools.highlighter.label});
    setting('color','Line','color');
    field(fields,'Thickness','select',opts.highlighterThickness,value=>{opts.highlighterThickness=Number(value);},
      Object.fromEntries(highlighterWidths(opts.highlighterThickness).map(width=>[width,width+' px'])));
  } else if (editor.tab === 'style' && (trendline || vertical)) {
    renderLineStyle(item,fields,field,setting);
  } else if (editor.tab === 'style' && channel) {
    renderChannelStyle(item,fields,field);
  } else if (editor.tab === 'style' && (rectangle || circle)) {
    if (circle) field(fields,'ชื่อวงกลม','text',item.name ?? '',value=>{
      item.name=value.trim();
      $('object-title').textContent=item.name || tools.circle.label;
    },{maxlength:60,placeholder:tools.circle.label});
    renderShapeStyle(fields,opts,field,circle);
  } else if (editor.tab === 'style' && type==='fib') {
    renderFibStyle(item,fields,field);
  } else if (editor.tab === 'style') {
    const colors = volumeProfile ? 'สีกรอบ' : noteTools.has(type) ? 'สีข้อความ' : 'สีเส้น';
    setting('color',colors,'color');
    if (type !== 'note') {
      number('weight','ความหนาเส้น (px)',1,6);
      setting('dash','รูปแบบเส้น','select',{solid:'ทึบ',dash:'ประ',dot:'จุด'});
    }
    number('opacity','ความทึบ (%)',0,100);
    if (!['trend','ray','rayLine','extendedLine','horizontal','vertical','crossLine','angle','regression','vwap','long','short'].includes(type)) {
      setting('fill','สีพื้น','color');
      number('fillOpacity','ความทึบของพื้น (%)',0,100);
    }
    if (['horizontal','ray','measure'].includes(type)) {
      setting('label','แสดงป้ายกำกับ','checkbox');
    }
    if (volumeProfile) {
      setting('showBars','แสดงแถบ Volume','checkbox');
      setting('values','แสดงค่าในแถวที่มีพื้นที่พอ','checkbox');
      number('profileWidth','ความกว้าง (% ของกรอบ)',1,100);
      if (type==='profileDelta') {
        setting('showDelta','แสดงแถบ Delta','checkbox');
        setting('deltaPositive','สี Delta บวก','color');
        setting('deltaNegative','สี Delta ลบ','color');
        setting('upColor','สี Volume','color');
        setting('areaUp','สี Volume ใน Value Area','color');
      } else {
        setting('placement','ตำแหน่งแถบ','select',{left:'ซ้าย',right:'ขวา'});
        setting('upColor','สี Volume ขึ้น / รวม','color');
        setting('downColor','สี Volume ลง','color');
        setting('areaUp','สี Value Area ขึ้น / รวม','color');
        setting('areaDown','สี Value Area ลง','color');
      }
      setting('showPoc','แสดง POC','checkbox');
      setting('pocColor','สี POC','color');
      setting('showVah','แสดง VAH','checkbox');
      setting('showVal','แสดง VAL','checkbox');
      setting('valueColor','สี VAH / VAL','color');
    }
  } else if (editor.tab === 'coordinates' && vertical) {
    const point=item.points[0];
    field(fields,'#1 (bar)','number',Math.round(timeLogical(point.time)),value=>{
      point.time=verticalBarTime(value);
    },{min:-100000,max:data.length+100000,step:1,required:''});
  } else if (editor.tab === 'coordinates' && channel) {
    renderChannelCoordinates(item,fields,field);
  } else if (editor.tab === 'coordinates' && (detailedDrawing || retracement)) {
    renderDrawingCoordinates(item.points,fields,field);
  } else if (editor.tab === 'visibility' && (detailedDrawing || retracement || highlighter || textNote)) {
    renderDrawingTimeframeVisibility(item,fields,field);
  } else if (editor.tab === 'coordinates') {
    if (type==='anchoredText' && item.anchor) {
      for (const [axis,title] of [['x','แนวนอน (%)'],['y','แนวตั้ง (%)']]) {
        field(fields,title,'number',Math.round(item.anchor[axis]*1000)/10,
          value=>{item.anchor[axis]=value/100;},{required:'',min:0,max:100,step:.1});
      }
      return;
    }
    if (type !== 'horizontal') note('เวลาใช้เขตเวลาไทย (UTC+7)');
    const offset = 7*3600;
    function formattedTime(time) {
      return new Date((Math.floor(time)+offset)*1000).toISOString().slice(0,19);
    }
    const indexed = item.points.map((point,index)=>({point,index}));
    if (freehandTools.has(type)) note('พิกัดจุดเริ่มและจุดสิ้นสุดของเส้นที่ลาก');
    indexed.filter(({index})=>!freehandTools.has(type)||index===0||index===item.points.length-1).forEach(({point,index}) => {
      const box = document.createElement('fieldset');
      box.className = 'object-point';
      const legend = document.createElement('legend');
      legend.textContent = isPosition ? ['Entry','Stop loss','Take profit'][index] : 'จุด '+(index+1);
      box.append(legend);
      if (type !== 'horizontal' && !(isPosition && index===2)) {
        const bounds = volumeProfile ? {min:formattedTime(data[0].time),max:formattedTime(data.at(-1).time)} : {};
        field(box,'เวลา','datetime-local',formattedTime(point.time),value => {
          const timestamp = Date.parse(value+'+07:00')/1000;
          point.time = volumeProfile ? nearestBar(timestamp) : timestamp;
          if (isPosition && index===1) item.points[2].time = timestamp;
        },{required:'',step:1,...bounds});
      }
      if (type !== 'vertical' && !volumeProfile) {
        field(box,'ราคา','number',Number(point.price.toFixed(assets[symbol].digits+3)),
          value => {point.price=value;},{required:'',min:0,max:1000000000,step:'any'});
      }
      fields.append(box);
    });
  } else if (isPosition) {
    renderPositionVisibility(item,fields,field);
  } else {
    field(fields,'ล็อกตำแหน่ง','checkbox',!!item.locked,value=>{item.locked=value;});
    note('เลือกกรอบเวลาที่แสดงวัตถุ เปิดรายการ “วัตถุ” เพื่อเรียกคืนวัตถุที่ซ่อนอยู่');
    for (const tf of Object.keys(intervals)) {
      const active = item.timeframes ?? Object.keys(intervals);
      field(fields,tf,'checkbox',active.includes(tf),value=>{
        const current = item.timeframes ?? Object.keys(intervals);
        item.timeframes = value ? [...new Set([...current,tf])] : current.filter(name=>name!==tf);
      });
    }
  }
}
function updateLock() {
  const item = selectedObject();
  if (!item || drag) return;
  record();
  item.locked = !item.locked;
  persist();
  syncControls();
  schedule();
}
$('configure').addEventListener('click',() => { if (selected !== null) openEditor(selected); });
$('object-text-edit').addEventListener('click',()=>{if (selectedObject()?.type==='note' || annotatedDrawings.has(selectedObject()?.type)) openEditor(selected,'text');});
$('lock-object').addEventListener('click',updateLock);
$('object-close').addEventListener('click',()=>objectDialog.close());
$('object-cancel').addEventListener('click',()=>objectDialog.close());
objectDialog.addEventListener('close',() => {
  editor = null;
  syncControls();
  schedule();
});
$('object-reset').addEventListener('click',() => {
  editor.draft.settings = defaultDrawingSettings(editor.draft.type);
  editor.applySettings = true;
  $('object-error').textContent = '';
  renderEditor();
  schedule();
});
objectForm.addEventListener('submit',event => {
  event.preventDefault();
  if (!editor) return;
  const {draft,index} = editor;
  if (draft.type==='note' && !draft.text?.trim()) {
    editor.tab='text';
    renderEditor();
    $('object-error').textContent='กรุณาใส่ข้อความ';
    $('object-fields').querySelector('textarea').focus();
    return;
  }
  if (isPositionTool(draft.type) && !positionMetrics(draft.type,draft.points,draft.settings)) {
    $('object-error').textContent = 'ตรวจราคา Entry, Stop loss และ Take profit ให้ตรงกับทิศทางของสถานะ';
    return;
  }
  record();
  viewDrawings()[index] = draft;
  if (editor.applySettings || JSON.stringify(draft.settings)!==JSON.stringify(optionsFor(editor.original))) {
    rememberDrawingSettings(draft);
  }
  persist();
  objectDialog.close();
  syncControls();
  schedule();
});

chart.resize(stage.clientWidth,stage.clientHeight);
new ResizeObserver(() => {
  chart.resize(stage.clientWidth,stage.clientHeight);
  positionObjectToolbar();
  schedule();
}).observe(stage);
initIndicatorSettings();
initChartBackground();
initWorkspaceControls();
initObjectToolbar();
initChartSettings();
initChartContext();
initAssetMenu();
initTerminal();
initChartAlerts();
initObjectTree();
initDrawingTemplates();
initChartTypes();
initTimeframes();
renderTools();
$('market-symbol').textContent='…';
startChartWithAccount();
