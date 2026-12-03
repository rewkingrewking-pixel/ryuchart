'use strict';

const chartTypeGroups = [
  [['bars','Bars','bars'],['candles','Candles','candles'],['hollow','Hollow candles','hollowCandles'],['volumeCandles','Volume candles','volumeCandles']],
  [['line','Line','lineChart'],['markers','Line with markers','markers'],['step','Step line','step']],
  [['area','Area','area'],['hlc','HLC area','hlc'],['baseline','Baseline','baseline']],
  [['columns','Columns','columns'],['highLow','High-low','highLow']],
  [['footprint','Volume footprint','footprint'],['tpo','Time price opportunity','tpo'],['sessionProfile','Session volume profile','profile']]
];
const chartTypes = Object.fromEntries(chartTypeGroups.flat().map(row => [row[0], row]));
const overlayChartTypes = new Set(['volumeCandles','hlc','columns','highLow','footprint','tpo','sessionProfile']);
const approximateChartTypes = new Set(['footprint','tpo','sessionProfile']);
const volumeChartTypes = new Set(['volumeCandles','footprint','sessionProfile']);
const chartPriceSources = {
  close:'Close',open:'Open',high:'High',low:'Low',hl2:'HL2',hlc3:'HLC3',ohlc4:'OHLC4'
};
const chartLinePatterns = {solid:0,dot:1,dash:2};
const seriesStyleDefaults = {source:'close',lineWidth:'2',lineStyle:'solid',thinBars:true,openVisible:true};
let chartType = 'candles';
let favoriteChartTypes = ['candles'];
let alternateSeries = null;
let baselinePrice = null;
const sessionChartCache = new Map();
const footprintCache = new Map();

function seriesStyleValue(type, key, prefs=chartPrefs) {
  const width = {hlc:'1.5',highLow:'1'}[type];
  const fallback = key==='lineWidth' && width ? width : seriesStyleDefaults[key];
  return prefs.seriesStyles?.[type]?.[key] ?? fallback;
}

function seriesStyleSwatch(type, key, prefs=chartPrefs) {
  const base = chartSwatch(key.endsWith('Down')?'bodyDown':'bodyUp',prefs);
  const fillFactor = type==='hlc' ? .24 : type==='highLow' ? .18 : .3;
  const fallback = key.startsWith('fill') ? {...base,opacity:Math.round(base.opacity*fillFactor)} : base;
  return prefs.seriesStyles?.[type]?.colors?.[key] ?? fallback;
}

function seriesStyleColor(type, key) {
  const {hex,opacity} = seriesStyleSwatch(type,key);
  return opacity===100 ? hex : alphaColor(hex,opacity/100);
}

function selectedChartPrice(bar, source) {
  switch (source) {
    case 'open': return bar.open;
    case 'high': return bar.high;
    case 'low': return bar.low;
    case 'hl2': return (bar.high+bar.low)/2;
    case 'hlc3': return (bar.high+bar.low+bar.close)/3;
    case 'ohlc4': return (bar.open+bar.high+bar.low+bar.close)/4;
    default: return bar.close;
  }
}

function chartLineOptions(type) {
  return {lineWidth:Number(seriesStyleValue(type,'lineWidth')),lineStyle:chartLinePatterns[seriesStyleValue(type,'lineStyle')]};
}

function standardCandlesVisible() {
  return chartType === 'candles' || chartType === 'hollow';
}

function mainCandle(bar, previous) {
  if (assetHidden()) return bar;
  if (chartType !== 'hollow') {
    return standardCandlesVisible() ? displayCandle(bar, previous) : bar;
  }
  const direction = isUpCandle(bar, previous) ? 'Up' : 'Down';
  const hollow = bar.close >= bar.open;
  return {...bar, color:hollow || !chartValue('body') ? 'transparent' : chartColor('body'+direction),
    wickColor:chartColor('wick'+direction), borderColor:chartColor((chartValue('borders') ? 'border' : 'body')+direction)};
}

function alternateSeriesData(bar, previous) {
  if (chartType === 'bars') return {...bar, color:seriesStyleColor(chartType,isUpCandle(bar,previous)?'strokeUp':'strokeDown')};
  return {time:bar.time, value:selectedChartPrice(bar,seriesStyleValue(chartType,'source'))};
}

function applyAlternateSeriesOptions() {
  if (!alternateSeries) return;
  const digits = chartDigits();
  const color = key => seriesStyleColor(chartType,key);
  let options;
  if (chartType === 'bars') {
    options = {upColor:color('strokeUp'),downColor:color('strokeDown'),
      thinBars:seriesStyleValue(chartType,'thinBars'),openVisible:seriesStyleValue(chartType,'openVisible')};
  } else if (chartType === 'area') {
    options = {...chartLineOptions(chartType),lineColor:color('stroke'),topColor:color('fill'),bottomColor:'transparent'};
  } else if (chartType === 'baseline') {
    options = {...chartLineOptions(chartType),
      baseValue:{type:'price',price:baselinePrice ?? data[0]?.open ?? assets[symbol].base ?? 0},
      topLineColor:color('strokeUp'),topFillColor1:color('fillUp'),topFillColor2:'transparent',
      bottomLineColor:color('strokeDown'),bottomFillColor1:'transparent',bottomFillColor2:color('fillDown')};
  } else {
    options = {...chartLineOptions(chartType),color:color('stroke')};
  }
  alternateSeries.applyOptions({visible:!assetHidden(),priceFormat:{type:'price',precision:digits,minMove:10**-digits},...options,
    ...(chartType==='markers'?{pointMarkersVisible:!barMarksHidden}:{})});
}

function refreshAlternateSeries() {
  if (!alternateSeries) return;
  alternateSeries.setData(data.map((bar,i) => alternateSeriesData(bar, data[i-1])));
}

function updateMainChartBar(bar, previous) {
  series.update(mainCandle(bar, previous));
  alternateSeries?.update(alternateSeriesData(bar, previous));
}

function chartTypeAvailable(type) {
  return marketHasVolume() || !volumeChartTypes.has(type);
}

function changeChartType(next) {
  if (drag || stroke || !Object.hasOwn(chartTypes, next) || !chartTypeAvailable(next)) return;
  if (next === chartType) { $('chart-type-menu').hidePopover(); return; }
  const range = timeScale.getVisibleLogicalRange();
  if (alternateSeries) chart.removeSeries(alternateSeries);
  alternateSeries = null;
  chartType = next;
  baselinePrice = null;
  if (chartType === 'baseline' && data.length) {
    const first = Math.max(0, Math.min(data.length - 1, Math.floor(range?.from ?? 0)));
    baselinePrice = data[first].open;
  }
  if (!standardCandlesVisible() && !overlayChartTypes.has(chartType)) {
    const type = {bars:library.BarSeries,area:library.AreaSeries,baseline:library.BaselineSeries}[chartType] ?? library.LineSeries;
    const options = {priceScaleId:assetScaleSide(),lastValueVisible:false,priceLineVisible:false,lineWidth:2,crosshairMarkerVisible:false};
    if (chartType === 'step') options.lineType = library.LineType.WithSteps;
    if (chartType === 'markers') {
      options.pointMarkersVisible = true;
      options.pointMarkersRadius = 3;
    }
    alternateSeries = chart.addSeries(type, options);
  }
  applyAssetOrder();
  applyCandleSettings();
  refreshCandleData();
  if (range) timeScale.setVisibleLogicalRange(range);
  renderChartTypeButton();
  updateChartTypeNotice();
  $('chart-type-menu').hidePopover();
  schedule();
  persist();
}

function renderChartTypeButton() {
  const trigger=$('chart-type');
  const quick=$('favorite-chart-types');
  const activeLabel=chartTypes[chartType][1];
  trigger.replaceChildren(...(favoriteChartTypes.includes(chartType) ? [] : [plannerIcon(chartTypes[chartType][2])]),plannerIcon('chevronDown'));
  trigger.title='รูปแบบกราฟ · '+activeLabel;
  trigger.setAttribute('aria-label',trigger.title);
  quick.replaceChildren(...favoriteChartTypes.map(id=>{
    const [,label,icon]=chartTypes[id];
    const item=button('',()=>{
      changeChartType(id);
      quick.querySelector('[data-chart-style="'+id+'"]')?.focus({preventScroll:true});
    },'icon-button');
    item.dataset.chartStyle=id;
    item.disabled=!chartTypeAvailable(id);
    item.title=label;
    item.setAttribute('aria-label',label);
    item.setAttribute('aria-pressed',id===chartType);
    item.append(plannerIcon(icon));
    return item;
  }));
}

function updateChartTypeNotice() {
  const notice = $('chart-type-notice');
  if (!marketHasVolume()) {
    notice.hidden=false;
    notice.textContent='Volume ไม่พร้อมใช้';
    notice.title='ฟีดราคา Deriv ไม่มีข้อมูลปริมาณซื้อขาย';
    return;
  }
  notice.title='';
  notice.hidden = !approximateChartTypes.has(chartType);
  const grouped = intervals[interval].seconds === null || intervals[interval].seconds > 86400;
  if (symbol===binanceMarket) {
    notice.textContent='ประมาณจากแท่ง Binance Spot';
    return;
  }
  if (isPepperstoneMarket()) {
    notice.textContent=intervals[interval].unit==='s' ? 'ประมาณจาก Bid ticks ของ Pepperstone' : 'ประมาณจาก Tick Volume ของแท่ง Pepperstone';
    return;
  }
  notice.textContent = chartType === 'footprint' ? 'Volume ขึ้น/ลงจากแท่งจำลอง' :
    grouped ? 'คำนวณจากแท่งจำลอง · แบ่งตามช่วงของกราฟ' : 'คำนวณจากแท่งจำลอง · Session UTC';
}

function renderChartTypeMenu() {
  const menu = $('chart-type-menu');
  const favorites = new Set(favoriteChartTypes);
  const makeGroup = (items, caption) => {
    const group = document.createElement('div');
    group.className = 'chart-type-group';
    if (caption) {
      const title = document.createElement('div');
      title.className = 'chart-type-caption';
      title.textContent = caption;
      group.append(title);
    }
    for (const [id,label,icon] of items) {
      const row = document.createElement('div');
      row.className = 'chart-type-row';
      const choose = button(label, () => {changeChartType(id);$('chart-type').focus();}, 'chart-type-choice');
      choose.disabled=!chartTypeAvailable(id);
      if (choose.disabled) choose.title='Deriv ไม่มีข้อมูล Volume';
      choose.setAttribute('aria-pressed', id === chartType);
      choose.prepend(plannerIcon(icon));
      const star = button(favorites.has(id) ? '★' : '☆', () => {
        favoriteChartTypes = favorites.has(id) ? favoriteChartTypes.filter(type => type !== id) : [...favoriteChartTypes, id];
        persist();
        renderChartTypeButton();
        renderChartTypeMenu();
        menu.querySelector('[data-favorite="' + id + '"]')?.focus();
      }, 'chart-type-star');
      star.dataset.favorite = id;
      star.setAttribute('aria-pressed', favorites.has(id));
      star.setAttribute('aria-label', (favorites.has(id) ? 'นำออกจากรายการโปรด ' : 'เพิ่มในรายการโปรด ') + label);
      row.append(choose, star);
      group.append(row);
    }
    return group;
  };
  const sections = [];
  if (favorites.size) sections.push(makeGroup(favoriteChartTypes.map(id => chartTypes[id]), 'รายการโปรด'));
  for (const group of chartTypeGroups) {
    const rest = group.filter(([id]) => !favorites.has(id));
    if (rest.length) sections.push(makeGroup(rest));
  }
  menu.replaceChildren(...sections);
}

function initChartTypes() {
  if (Array.isArray(saved.favoriteChartTypes)) {
    favoriteChartTypes = [...new Set(saved.favoriteChartTypes.filter(id => Object.hasOwn(chartTypes,id)))];
  }
  const menu = $('chart-type-menu');
  anchorMenu(menu, $('chart-type'));
  menu.addEventListener('beforetoggle', event => {
    if (event.newState === 'open') renderChartTypeMenu();
  });
  renderChartTypeButton();
  changeChartType(saved.chartType);
}

function barPlotCoordinates(bar, index) {
  return {x:timeScale.logicalToCoordinate(index), open:series.priceToCoordinate(bar.open),
    close:series.priceToCoordinate(bar.close), high:series.priceToCoordinate(bar.high), low:series.priceToCoordinate(bar.low)};
}

function renderAlternateChart() {
  if (assetHidden() || !overlayChartTypes.has(chartType)) return;
  const view = timeScale.getVisibleLogicalRange();
  if (!view) return;
  const first = Math.max(0, Math.floor(view.from)-1);
  const last = Math.min(data.length-1, Math.ceil(view.to)+1);
  if (first > last) return;
  const spacing = timeScale.options().barSpacing;
  ctx.save();
  if (chartType === 'sessionProfile' || chartType === 'tpo') {
    renderSessionChart(first, last, spacing);
  } else if (chartType === 'hlc') {
    renderHlcArea(first, last);
  } else {
    renderPriceBars(first, last, spacing);
  }
  ctx.restore();
}

function renderPriceBars(first, last, spacing) {
  let peakVolume = 1;
  if (chartType === 'volumeCandles') {
    for (let i=first; i<=last; i++) peakVolume = Math.max(peakVolume, data[i].volume);
  }
  const customBars = chartType==='columns' || chartType==='highLow';
  const up = customBars ? seriesStyleColor(chartType,'strokeUp') : chartColor('bodyUp');
  const down = customBars ? seriesStyleColor(chartType,'strokeDown') : chartColor('bodyDown');
  const source = seriesStyleValue(chartType,'source');
  const upFill = chartType==='highLow' ? seriesStyleColor(chartType,'fillUp') : null;
  const downFill = chartType==='highLow' ? seriesStyleColor(chartType,'fillDown') : null;
  if (chartType==='highLow') ctx.lineWidth = Number(seriesStyleValue(chartType,'lineWidth'));
  const bottom = pane().height;
  for (let i=first; i<=last; i++) {
    const bar = data[i];
    const point = barPlotCoordinates(bar, i);
    const {x,high,low} = point;
    const rising = isUpCandle(bar, data[i-1]);
    const color = rising ? up : down;
    const direction = rising ? 'Up' : 'Down';
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    const width = Math.max(1, spacing*.72);
    if (chartType === 'columns') {
      const top = source==='close' ? point.close : series.priceToCoordinate(selectedChartPrice(bar,source));
      ctx.fillRect(x-width/2,top,width,Math.max(1,bottom-top));
    } else if (chartType === 'highLow') {
      ctx.fillStyle = rising ? upFill : downFill;
      ctx.fillRect(x-width/2,high,width,Math.max(1,low-high));
      ctx.strokeRect(x-width/2,high,width,Math.max(1,low-high));
    } else if (chartType === 'volumeCandles') {
      const volumeWidth = Math.max(1, spacing * (.15 + .7*bar.volume/peakVolume));
      renderPriceCandle(point, volumeWidth, direction, true);
    } else {
      renderPriceCandle(point, Math.min(width,5), direction);
      if (spacing >= 14) renderFootprint(i, point, spacing, up, down);
    }
  }
}

function renderPriceCandle({x,open,close,high,low}, width, direction, styleBorders=false) {
  if (chartValue('wick')) {
    ctx.strokeStyle = chartColor('wick'+direction);
    ctx.beginPath();
    ctx.moveTo(x,high);
    ctx.lineTo(x,low);
    ctx.stroke();
  }
  const top = Math.min(open,close);
  const height = Math.max(1,Math.abs(close-open));
  if (chartValue('body')) ctx.fillRect(x-width/2,top,width,height);
  if (styleBorders && chartValue('borders')) {
    ctx.strokeStyle = chartColor('border'+direction);
    ctx.strokeRect(x-width/2,top,width,height);
  }
}

function renderHlcArea(first, last) {
  const source = seriesStyleValue('hlc','source');
  const points = data.slice(first,last+1).map((bar,i) => {
    const point = barPlotCoordinates(bar,first+i);
    return {...point,mid:source==='close' ? point.close : series.priceToCoordinate(selectedChartPrice(bar,source))};
  });
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].high);
  for (const point of points.slice(1)) ctx.lineTo(point.x,point.high);
  for (const point of [...points].reverse()) ctx.lineTo(point.x,point.low);
  ctx.closePath();
  ctx.fillStyle = seriesStyleColor('hlc','fill');
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(points[0].x,points[0].mid);
  for (const point of points.slice(1)) ctx.lineTo(point.x,point.mid);
  ctx.strokeStyle = seriesStyleColor('hlc','stroke');
  ctx.lineWidth = Number(seriesStyleValue('hlc','lineWidth'));
  ctx.setLineDash(drawingDash(seriesStyleValue('hlc','lineStyle')));
  ctx.stroke();
}

function minuteWindow(start, end) {
  const reference = demo(symbol,'1m');
  const first = Math.max(0,Math.floor((start-reference[0].time)/60));
  const last = Math.max(0,Math.min(reference.length,Math.ceil((end-reference[0].time)/60)));
  return reference.slice(first,last);
}

function profileSource(start, end) {
  if (isLiveMarket()) {
    const first=Math.max(0,Math.ceil(timeLogical(start)));
    const last=Math.max(first,Math.ceil(timeLogical(end)));
    return data.slice(first,last);
  }
  const minuteStart = demo(symbol,'1m')[0].time;
  const minutes = minuteWindow(start,end);
  if (start>=minuteStart || ['m','h'].includes(intervals[interval].unit)) return minutes;
  const days = demo(symbol,'1D');
  const first = Math.max(0, Math.floor(timeLogical(start,days,'1D')));
  const last = Math.max(first, Math.ceil(timeLogical(Math.min(end,minuteStart), days, '1D')));
  return [...days.slice(first,last),...minutes];
}

function priceBuckets(low, high, count) {
  const step = Math.max((high-low)/count,10**-assets[symbol].digits);
  return {low, step, index:price => Math.max(0,Math.min(count-1,Math.floor((price-low)/step)))};
}

function renderFootprint(index, point, spacing, up, down) {
  const bar = data[index];
  const key = symbol + ':' + interval + ':' + bar.time;
  if (!footprintCache.has(key)) {
    const count = 16;
    const bins = priceBuckets(bar.low, bar.high, count);
    const upRows = new Float64Array(count);
    const downRows = new Float64Array(count);
    for (const minute of profileSource(bar.time,nextBarTime(bar.time,interval))) {
      const row = bins.index((minute.high+minute.low+minute.close)/3);
      (minute.close >= minute.open ? upRows : downRows)[row] += minute.volume;
    }
    if (footprintCache.size >= 1200) footprintCache.clear();
    footprintCache.set(key, {bins,upRows,downRows,peak:Math.max(1,...upRows,...downRows)});
  }
  const {bins,upRows,downRows,peak} = footprintCache.get(key);
  ctx.font = '10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let row=0; row<upRows.length; row++) {
    const y = series.priceToCoordinate(bins.low+row*bins.step);
    const top = series.priceToCoordinate(bins.low+(row+1)*bins.step);
    const height = Math.max(1, y-top-1);
    for (const [value,direction,color] of [[upRows[row],1,up],[downRows[row],-1,down]]) {
      if (!value) continue;
      const extent = Math.max(1,spacing*.38*value/peak);
      const left = point.x + (direction>0 ? 3 : -3-extent);
      ctx.globalAlpha = .4;
      ctx.fillStyle = color;
      ctx.fillRect(left,top,extent,height);
      ctx.globalAlpha = 1;
      if (spacing >= 68 && height >= 12) {
        ctx.fillStyle = chartColor('text');
        ctx.fillText(String(value), point.x + direction*spacing*.25,top+height/2,spacing*.42);
      }
    }
  }
}

function sessionChartData(start, end, fallback) {
  const key = chartType + ':' + symbol + ':' + interval + ':' + start + ':' + end;
  if (sessionChartCache.has(key)) return sessionChartCache.get(key);
  const candles = profileSource(start, end);
  const source = candles.length ? candles : [fallback];
  let high = -Infinity;
  let low = Infinity;
  for (const bar of source) {
    high = Math.max(high, bar.high);
    low = Math.min(low, bar.low);
  }
  const count = 28;
  const bins = priceBuckets(low, high, count);
  const rows = new Float64Array(count);
  const periods = Array.from({length:count}, () => []);
  if (chartType === 'tpo') {
    const halfHours = new Map();
    for (const bar of source) {
      const i = Math.floor((bar.time-start)/1800);
      const range = halfHours.get(i) ?? {high:-Infinity,low:Infinity};
      range.high = Math.max(range.high, bar.high);
      range.low = Math.min(range.low, bar.low);
      halfHours.set(i,range);
    }
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuv';
    for (const [period, range] of halfHours) {
      for (let i=bins.index(range.low); i<=bins.index(range.high); i++) {
        rows[i]++;
        periods[i].push(alphabet[period % alphabet.length]);
      }
    }
  } else {
    for (const bar of source) rows[bins.index((bar.high+bar.low+bar.close)/3)] += bar.volume;
  }
  const result = {bins,rows,periods,peak:Math.max(1,...rows)};
  if (sessionChartCache.size >= 4096) sessionChartCache.clear();
  sessionChartCache.set(key,result);
  return result;
}

function renderSessionChart(first, last, spacing) {
  const daySeconds = 86400;
  const period = intervals[interval];
  const grouped = period.seconds===null || period.seconds>daySeconds;
  const firstTime = !isLiveMarket() && ['m','h'].includes(period.unit) ? Math.max(data[first].time,demo(symbol,'1m')[0].time) : data[first].time;
  const stop = nextBarTime(data.at(-1).time, interval);
  const lastTime = Math.min(stop, nextBarTime(data[last].time, interval));
  const color = seriesStyleSwatch(chartType,'stroke');
  let start = grouped ? firstTime : Math.floor(firstTime/daySeconds)*daySeconds;
  while (start < lastTime) {
    const end = grouped ? nextBarTime(start,interval) : start+daySeconds;
    const leftIndex = timeLogical(start);
    const rightIndex = timeLogical(Math.min(end,stop));
    const fallback = data[Math.max(0,Math.floor(leftIndex))];
    const {bins,rows,periods,peak} = sessionChartData(start,Math.min(end,stop),fallback);
    const left = logicalX(leftIndex)-spacing/2;
    const width = Math.max(1,(rightIndex-leftIndex)*spacing*.9);
    ctx.font = '10px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i=0; i<rows.length; i++) {
      if (!rows[i]) continue;
      const bottom = series.priceToCoordinate(bins.low+i*bins.step);
      const top = series.priceToCoordinate(bins.low+(i+1)*bins.step);
      const height = Math.max(1,bottom-top-1);
      const extent = Math.max(1,width*rows[i]/peak);
      ctx.fillStyle = alphaColor(color.hex,(rows[i]===peak?.64:.33)*color.opacity/100);
      ctx.fillRect(left,top,extent,height);
      if (chartType === 'tpo' && height >= 12 && extent >= 14) {
        ctx.fillStyle = chartColor('text');
        const letters = periods[i].join('');
        ctx.fillText(!grouped && extent >= rows[i]*7+6 ? letters : String(rows[i]),left+3,top+height/2);
      }
    }
    start = end;
  }
}
