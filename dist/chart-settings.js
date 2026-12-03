'use strict';

const chartZones = {
  'Asia/Bangkok': {offset:7, label:'กรุงเทพฯ (UTC+7)', short:'UTC+7'},
  'UTC': {offset:0, label:'UTC', short:'UTC'},
  'Asia/Tokyo': {offset:9, label:'โตเกียว (UTC+9)', short:'UTC+9'}
};
const chartDefaults = {
  body:true, borders:false, wick:true, priceLine:true, previousClose:false,
  precision:'auto', zone:'Asia/Bangkok', title:true, titleMode:'ticker',
  ohlc:true, change:true, volume:true, lastLabel:true, scaleBorder:true,
  horizontalGrid:false, verticalGrid:false,logScale:false
};
const themeSwatches = {
  dark:{up:'#22b45c',down:'#e44247',background:'#0b0e13',horizontalGrid:'#1a1e26',verticalGrid:'#1a1e26',text:'#959da9',axis:'#22262e'},
  light:{up:'#275bdd',down:'#172233',background:'#ffffff',horizontalGrid:'#edf1f7',verticalGrid:'#f1f4f9',text:'#45556d',axis:'#d9e2ef'}
};
const candleStyleRows = [
  ['previousClose','อิงสีแท่งจากราคาปิดก่อนหน้า','Color bars based on previous close'],
  ['body','ลำตัวแท่งเทียน','Body',['bodyUp','bodyDown']],
  ['borders','ขอบแท่งเทียน','Borders',['borderUp','borderDown']],
  ['wick','ไส้เทียน','Wick',['wickUp','wickDown']]
];
const chartPriceLineRow = ['priceLine','เส้นราคาล่าสุด','Price line',['lineUp','lineDown']];
const chartDataRows = [
  ['precision','จำนวนทศนิยม','Precision',[],{auto:'ตามสินทรัพย์','0':'0','1':'1','2':'2','3':'3','4':'4','5':'5'}],
  ['zone','เขตเวลา','Timezone',[],Object.fromEntries(Object.entries(chartZones).map(([k,v])=>[k,v.label]))]
];
const chartSections = [
  {name:'สัญลักษณ์',english:'Symbol',icon:'candles'},
  {name:'บรรทัดสถานะ',english:'Status line',icon:'status',rows:[
    ['title','ชื่อสินทรัพย์','Title',[]],['titleMode','รูปแบบชื่อ','Title format',[],{description:'โบรกเกอร์และสัญลักษณ์',ticker:'สัญลักษณ์'}],
    ['ohlc','ราคาเปิด สูง ต่ำ ปิด','Chart values · OHLC'],['change','การเปลี่ยนแปลงของแท่ง','Bar change values'],['volume','ปริมาณของแท่ง','Volume']
  ]},
  {name:'แกนและเส้น',english:'Scales and lines',icon:'Measure',rows:[
    ['lastLabel','ป้ายราคาล่าสุด','Last price label'],['scaleBorder','เส้นขอบแกนราคาและเวลา','Scale borders'],
    ['logScale','แกนราคาลอการิทึม','Logarithmic price scale'],
    ['text','สีตัวเลขบนแกน','Scale text',['text']]
  ]},
  {name:'พื้นกราฟ',english:'Canvas',icon:'fillColor',rows:[
    ['background','สีพื้นหลัง','Background',['background']],['backgroundImage','รูปพื้นหลัง เลือกรูป ความทึบ','Background image'],['horizontalGrid','เส้นตารางแนวนอน','Horizontal grid',['horizontalGrid']],
    ['verticalGrid','เส้นตารางแนวตั้ง','Vertical grid',['verticalGrid']]
  ]}
];
let chartDraft = null;
let chartSection = 0;
let timeFormats = {};

function chartSymbolGroups() {
  const type = chartType;
  const colors = (label,english,...swatches) => ({type,row:['',label,english,swatches]});
  const field = (...row) => ({type,row});
  const source = field('source','แหล่งราคา','Price source',[],chartPriceSources);
  const widths = type==='hlc' ? [1,1.5,2,3,4] : [1,2,3,4];
  const width = field('lineWidth','ความหนาเส้น','Line width',[],widths.map(value=>[value,value+' px']));
  const stroke = type==='baseline' ? ['strokeUp','strokeDown'] : ['stroke'];
  const line = [source,field('lineStyle','รูปแบบเส้น','Line style',[],{solid:'เส้นทึบ',dash:'เส้นประ',dot:'เส้นจุด'}),
    width,colors('สีเส้นกราฟ','Line color',...stroke)];
  const directionColors = colors('สีแท่ง','Bar color','strokeUp','strokeDown');
  const previousClose = {row:candleStyleRows[0]};
  let plotRows;
  if (standardCandlesVisible() || type==='volumeCandles' || type==='footprint') {
    plotRows = candleStyleRows.filter(([key])=>type!=='footprint' || key!=='borders').map(row=>({row}));
  } else if (type==='bars') {
    plotRows = [previousClose,directionColors,field('thinBars','ใช้แท่งแบบบาง','Thin bars'),
      field('openVisible','แสดงขีดราคาเปิด','Open tick')];
  } else if (type==='columns') {
    plotRows = [source,previousClose,directionColors];
  } else if (type==='highLow') {
    plotRows = [previousClose,colors('สีขอบแท่ง','Bar border','strokeUp','strokeDown'),width,
      colors('สีพื้นแท่ง','Bar fill','fillUp','fillDown')];
  } else if (type==='tpo' || type==='sessionProfile') {
    plotRows = [colors('สีโปรไฟล์','Profile color','stroke')];
  } else {
    plotRows = line;
    if (type==='area' || type==='hlc') plotRows.push(colors('สีพื้นที่ใต้กราฟ','Area fill','fill'));
    if (type==='baseline') plotRows.push(colors('สีพื้นที่เหนือและใต้เส้นฐาน','Baseline fill','fillUp','fillDown'));
  }
  return [
    {heading:chartTypes[type][1],entries:[...plotRows,{row:chartPriceLineRow}]},
    {heading:'ข้อมูลราคาและเวลา',entries:chartDataRows.map(row=>({row}))}
  ];
}

function chartValue(key,prefs=chartPrefs) {return prefs[key] ?? chartDefaults[key];}
function chartDigits() {
  const selected=chartValue('precision');
  return selected==='auto'?assets[symbol].digits:Number(selected);
}
function chartZone() {return chartZones[chartValue('zone')] ?? chartZones['Asia/Bangkok'];}
function chartSwatch(key,prefs=chartPrefs) {
  const theme=themeSwatches[workspaceTheme];
  const defaultHex=key.endsWith('Up')?theme.up:key.endsWith('Down')?theme.down:theme[key];
  return prefs.colors?.[key] ?? {hex:defaultHex,opacity:100};
}
function chartColor(key) {
  const {hex,opacity}=chartSwatch(key);
  return opacity===100?hex:alphaColor(hex,opacity/100);
}
function chartDateInput(time) {
  return new Date((time+chartZone().offset*3600)*1000).toISOString().slice(0,16);
}
function openChartDate(time) {
  if (!data.length || time===undefined) return;
  const field=$('jump-date');
  field.min=chartDateInput(data[0].time);
  field.max=chartDateInput(data.at(-1).time);
  field.value=chartDateInput(Math.max(data[0].time,Math.min(data.at(-1).time,time)));
  $('date-dialog').showModal();
}
function formatChartTime(time) {return timeFormats.full.format(new Date(time*1000));}
function updateChartTime() {
  const zone=chartValue('zone');
  const secondsVisible=intervals[interval].unit==='s';
  if (timeFormats?.zone===zone && timeFormats.secondsVisible===secondsVisible) return;
  const format=fields=>new Intl.DateTimeFormat('en-GB',{timeZone:zone,...fields});
  const hour={hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
  const day={day:'numeric',month:'short'};
  timeFormats={
    zone,secondsVisible,
    verticalLabel:format({weekday:'short',...day,year:'2-digit',...hour,...(secondsVisible?{second:'2-digit'}:{})}),
    full:format({...day,year:'numeric',...hour,...(secondsVisible?{second:'2-digit'}:{})}),
    ticks:[format({year:'numeric'}),format({month:'short'}),format(day),format(hour),format({...hour,second:'2-digit'})]
  };
  chart.applyOptions({
    timeScale:{secondsVisible,tickMarkFormatter:(time,type)=>timeFormats.ticks[type].format(new Date(time*1000))},
    localization:{timeFormatter:formatChartTime}
  });
  $('chart-zone').textContent=chartZone().short;
  $('date-zone').textContent=chartZone().label;
  if (replayMode==='active') $('replay-label').value=formatChartTime(data.at(-1).time);
}

const futureTickSeconds = [1,2,3,5,10,15,20,30,60,120,180,300,600,900,1200,1800,
  3600,7200,10800,14400,21600,43200,86400,172800,259200,604800,1209600,2419200];
const futureTickMonths = [1,2,3,4,6,12,24,36,60,120];

function futureTickStride(timeframe,minBars) {
  const {unit,count,seconds}=intervals[timeframe];
  const base=unit==='M' ? count : seconds;
  const steps=unit==='M' ? futureTickMonths : futureTickSeconds;
  const step=steps.find(value=>value>=minBars*base && value%base===0);
  if (step) return step/base;
  const magnitude=10**Math.floor(Math.log10(minBars));
  return [1,2,3,5,10].find(value=>value*magnitude>=minBars)*magnitude;
}

function drawFutureTimeLabels({width,height},screenHeight) {
  const lastIndex=data.length-1;
  const lastX=timeScale.logicalToCoordinate(lastIndex);
  const spacing=timeScale.logicalToCoordinate(lastIndex+1)-lastX;
  const axisHeight=screenHeight-height;
  if (!Number.isFinite(lastX) || !Number.isFinite(spacing) || spacing<=0 || axisHeight<12) return;

  const last=data[lastIndex].time;
  const {unit,count,seconds}=intervals[interval];
  const epoch=unit==='W' ? monday : 0;
  const tickIndex=Math.floor(unit==='M' ? monthIndex(last)/count : (last-epoch)/seconds);
  const stride=futureTickStride(interval,Math.max(1,Math.ceil(57/spacing)));
  const left=Math.max(29,lastX+54);
  const right=width-29;
  if (left>right) return;
  const first=Math.ceil((left-lastX)/spacing);
  const end=Math.floor((right-lastX)/spacing);
  if (first>end) return;
  const aligned=Math.ceil((tickIndex+first)/stride)*stride-tickIndex;
  const start=aligned<=end ? aligned : end;
  const y=height+axisHeight/2+1;
  const {fontSize,fontFamily}=chart.options().layout;
  const zoneOffset=chartZone().offset*3600;

  ctx.save();
  ctx.fillStyle=chartColor('text');
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  for (let offset=start; offset<=end; offset+=stride) {
    const time=nextBarTime(last,interval,offset);
    const localTime=time+zoneOffset;
    const date=new Date(time*1000);
    const type=unit==='M' ? (date.getUTCMonth()===0 ? 0 : 1)
      : unit==='D' || unit==='W' || localTime%86400===0 ? 2 : unit==='s' ? 4 : 3;
    const bold=type<3 || localTime%3600===0;
    ctx.font=(bold?'bold ':'')+fontSize+'px '+fontFamily;
    ctx.fillText(timeFormats.ticks[type].format(date),lastX+offset*spacing,y);
  }
  ctx.restore();
}

function isUpCandle(bar,previous) {
  return bar.close >= (chartValue('previousClose') && previous ? previous.close : bar.open);
}
function displayCandle(bar,previous) {
  const up=isUpCandle(bar,previous);
  if (up===(bar.close>=bar.open)) return bar;
  const direction=up?'Up':'Down';
  return {...bar,color:chartValue('body')?chartColor('body'+direction):'transparent',
    borderColor:chartColor('border'+direction),wickColor:chartColor('wick'+direction)};
}
function refreshCandleData() {
  const colorBars=chartType==='hollow' || (chartType==='candles' && chartValue('previousClose'));
  series.setData(colorBars ? data.map((bar,i)=>mainCandle(bar,data[i-1])) : data);
  refreshAlternateSeries();
}
let appliedPriceLineColor;
function updateLastPriceLine() {
  if (!data.length) return;
  const color=chartColor(isUpCandle(data.at(-1),data.at(-2))?'lineUp':'lineDown');
  if (color===appliedPriceLineColor) return;
  series.applyOptions({priceLineColor:color});
  appliedPriceLineColor=color;
}

let candleCountdownTimer;
let lastPriceAxisWidth = 0;
let nativePriceLabel = true;

function candleCountdownText(seconds) {
  const days = Math.floor(seconds/86400);
  const hours = Math.floor(seconds/3600)%24;
  const minutes = Math.floor(seconds/60)%60;
  const parts = days || hours ? [hours,minutes,seconds%60] : [minutes,seconds%60];
  const clock = parts.map(part=>String(part).padStart(2,'0')).join(':');
  return days ? days+'d '+clock : clock;
}

function renderCandleCountdown() {
  const badge = $('live-price-label');
  const bar = data.at(-1);
  const showPrice = !assetHidden() && chartValue('lastLabel');
  const liveCandle = showPrice && bar && isLiveMarket() && replayMode!=='active';
  const now = Date.now();
  const remaining = liveCandle ? nextBarTime(bar.time,interval)*1000-now : -Infinity;
  // Keep the timer at zero while the exchange sends the first update for the next candle.
  const current = liveCandle && bar.time*1000<=now && remaining>-15000;
  if (current && candleCountdownTimer===undefined) {
    candleCountdownTimer=setTimeout(()=>{
      candleCountdownTimer=undefined;
      renderCandleCountdown();
    },1000-now%1000);
  } else if (!current) {
    clearTimeout(candleCountdownTimer);
    candleCountdownTimer=undefined;
  }

  const price = current ? priceText(bar.close) : '';
  const countdown = current ? candleCountdownText(Math.max(0,Math.ceil(remaining/1000))) : '';
  const axisWidth = current ? Math.max(72,Math.max(price.length,countdown.length)*8+14) : 0;
  if (axisWidth!==lastPriceAxisWidth) {
    lastPriceAxisWidth=axisWidth;
    chart.priceScale(assetScaleSide()).applyOptions({minimumWidth:axisWidth});
  }
  const y = current ? series.priceToCoordinate(bar.close) : null;
  const {width,height} = pane();
  const visible = Number.isFinite(y) && y>=0 && y<height && height>=36;
  const nativeVisible = showPrice && !visible;
  if (nativeVisible!==nativePriceLabel) {
    nativePriceLabel=nativeVisible;
    series.applyOptions({lastValueVisible:nativeVisible});
  }
  badge.hidden=!visible;
  if (!visible) return;

  const {hex} = chartSwatch(isUpCandle(bar,data.at(-2))?'lineUp':'lineDown');
  const [r,g,b] = colorComponents(hex).map(channel=>{
    const value = channel/255;
    return value<=.04045 ? value/12.92 : ((value+.055)/1.055)**2.4;
  });
  const pinnedLeft=assetScaleSide()==='left';
  badge.style.left=pinnedLeft ? '0px' : width+'px';
  badge.style.right=pinnedLeft ? (stage.clientWidth-plotLeft())+'px' : '0px';
  badge.style.top=Math.max(0,Math.min(y-10,height-34))+'px';
  badge.style.backgroundColor=hex;
  badge.style.color=.2126*r+.7152*g+.0722*b>.179 ? '#000' : '#fff';
  $('live-price').textContent=price;
  $('candle-countdown').textContent=countdown;
}

function applyCandleSettings() {
  const digits=chartDigits();
  const candle=!assetHidden() && standardCandlesVisible();
  nativePriceLabel=!assetHidden() && chartValue('lastLabel') && $('live-price-label').hidden;
  series.applyOptions({
    upColor:candle && chartValue('body')?chartColor('bodyUp'):'transparent',
    downColor:candle && chartValue('body')?chartColor('bodyDown'):'transparent',
    borderVisible:candle && (chartType==='hollow' || chartValue('borders')),borderUpColor:chartColor('borderUp'),borderDownColor:chartColor('borderDown'),
    wickVisible:candle && chartValue('wick'),wickUpColor:chartColor('wickUp'),wickDownColor:chartColor('wickDown'),
    priceLineVisible:!assetHidden() && chartValue('priceLine'),lastValueVisible:nativePriceLabel,
    priceFormat:{type:'price',precision:digits,minMove:10**-digits}
  });
  applyAlternateSeriesOptions();
  updateLastPriceLine();
}
function applyChartPreferences(refreshBars=chartValue('previousClose'),refreshSource=false) {
  const border={borderColor:themeSwatches[workspaceTheme].axis,borderVisible:chartValue('scaleBorder')};
  chart.applyOptions({
    layout:{background:{color:mainChartBackgroundColor()},textColor:chartColor('text')},
    grid:{vertLines:{color:chartColor('verticalGrid'),visible:chartValue('verticalGrid')},
      horzLines:{color:chartColor('horizontalGrid'),visible:chartValue('horizontalGrid')}},
    leftPriceScale:{...border,mode:chartValue('logScale')?library.PriceScaleMode.Logarithmic:library.PriceScaleMode.Normal},
    rightPriceScale:{...border,mode:chartValue('logScale')?library.PriceScaleMode.Logarithmic:library.PriceScaleMode.Normal},timeScale:border
  });
  updateChartTime();
  syncAssetHeader();
  applyCandleSettings();
  if (data.length) {
    if (refreshBars || chartType==='hollow' || chartType==='bars') refreshCandleData();
    else if (refreshSource) refreshAlternateSeries();
    syncCompanion();
    updateOhlc(data.at(-1));
  }
  schedule();
}
function updateOhlc(bar) {
  if (!bar || !data.length) return;
  const index=Math.round(timeLogical(bar.time));
  const candle=data[index] ?? bar;
  const previous=data[index-1];
  updateTreeBar(candle,previous);
  updateIndicatorReadout(candle.time);
  const parts=[];
  if (chartValue('ohlc')) parts.push(['open','high','low','close'].map(key=>key[0].toUpperCase()+' '+priceText(candle[key])).join('  '));
  if (chartValue('change')) {
    const delta=previous?candle.close-previous.close:null;
    const sign=delta>0?'+':'';
    const percent=previous?.close? ' ('+sign+(100*delta/previous.close).toFixed(2)+'%)':'';
    parts.push(delta===null?'Δ —':'Δ '+sign+priceText(delta)+percent);
  }
  if (chartValue('volume')) parts.push('Vol '+formatBarVolume(candle.volume));
  const readout=$('ohlc');
  readout.textContent=parts.join('   ');
  readout.hidden=!parts.length;
  readout.dataset.direction=isUpCandle(candle,previous)?'up':'down';
}

function chartField([key,label,english,colors=[],choices],type) {
  if (key==='backgroundImage') return backgroundField();
  const row=document.createElement('div');
  row.className='chart-field';
  const caption=document.createElement('label');
  const controls=document.createElement('div');
  controls.className='chart-field-controls';
  const value=type ? seriesStyleValue(type,key,chartDraft) : chartValue(key,chartDraft);
  function draftSettings() {
    if (!type) return chartDraft;
    chartDraft.seriesStyles ??= {};
    return chartDraft.seriesStyles[type] ??= {};
  }
  if (typeof value==='boolean') {
    const box=document.createElement('input');
    box.type='checkbox';
    box.checked=value;
    box.addEventListener('change',()=>{draftSettings()[key]=box.checked;});
    caption.append(box);
  }
  caption.append(document.createTextNode(label));
  if (choices) {
    const select=document.createElement('select');
    select.id='chart-pref-'+key;
    caption.htmlFor=select.id;
    for (const [key,text] of Array.isArray(choices) ? choices : Object.entries(choices)) {
      const option=document.createElement('option');
      option.value=key;
      option.textContent=text;
      select.append(option);
    }
    select.value=value;
    select.addEventListener('change',()=>{draftSettings()[key]=select.value;});
    controls.append(select);
  }
  for (const name of colors) {
    const side=name.endsWith('Up')?'แท่งขึ้น':name.endsWith('Down')?'แท่งลง':'';
    const swatch=type ? seriesStyleSwatch(type,name,chartDraft) : chartSwatch(name,chartDraft);
    const color=colorControl([label,side].filter(Boolean).join(' '),swatch.hex,swatch.opacity,(hex,opacity)=>{
      const draft=draftSettings();
      draft.colors ??= {};
      draft.colors[name]={hex,opacity};
    });
    color.title=[label,side].filter(Boolean).join(' ');
    controls.append(color);
  }
  row.append(caption,controls);
  return row;
}
function renderChartFields() {
  const query=$('settings-search').value.trim().toLowerCase();
  const nav=$('chart-sections');
  nav.replaceChildren(...chartSections.map((section,i)=>{
    const el=button(section.name,()=>{
      chartSection=i;
      $('settings-search').value='';
      renderChartFields();
    });
    el.prepend(plannerIcon(section.icon));
    el.setAttribute('aria-pressed',!query && chartSection===i);
    return el;
  }));
  const fields=$('chart-fields');
  fields.replaceChildren();
  for (const [i,section] of chartSections.entries()) {
    if (!query && i!==chartSection) continue;
    const groups=section.rows ? [{heading:section.english,entries:section.rows.map(row=>({row}))}] : chartSymbolGroups();
    for (const group of groups) {
      const entries=group.entries.filter(({row:[key,label,english]})=>
        !query || [key,label,english,group.heading,section.name,section.english].join(' ').toLowerCase().includes(query));
      if (!entries.length) continue;
      const heading=document.createElement('h3');
      heading.textContent=group.heading;
      fields.append(heading);
      if (entries.some(({row})=>row[3]?.length===2)) {
        const legend=document.createElement('div');
        legend.className='chart-color-legend';
        legend.textContent='ขึ้น     ลง';
        fields.append(legend);
      }
      fields.append(...entries.map(({row,type})=>chartField(row,type)));
    }
  }
  if (!fields.children.length) fields.textContent='ไม่พบการตั้งค่าที่ค้นหา';
}
function openChartSettings() {
  chartDraft=structuredClone(chartPrefs);
  beginBackgroundEdit();
  chartSection=0;
  $('settings-search').value='';
  renderChartFields();
  $('chart-settings').showModal();
}
function initChartSettings() {
  const dialog=$('chart-settings');
  const entry=$('chart-options');
  entry.append(plannerIcon('configure'));
  entry.addEventListener('click',openChartSettings);
  $('settings-search').addEventListener('input',renderChartFields);
  const close=()=>{if (!backgroundSaving) dialog.close();};
  $('chart-settings-close').addEventListener('click',close);
  $('chart-settings-cancel').addEventListener('click',close);
  dialog.addEventListener('cancel',event=>{if (backgroundSaving) event.preventDefault();});
  $('chart-settings-reset').addEventListener('click',()=>{
    chartDraft={};
    clearDraftBackground();
    renderChartFields();
  });
  function commitSettings() {
    const refreshBars=chartValue('previousClose') || chartValue('previousClose',chartDraft);
    const refreshSource=seriesStyleValue(chartType,'source')!==seriesStyleValue(chartType,'source',chartDraft);
    chartPrefs=chartDraft;
    applyChartPreferences(refreshBars,refreshSource);
    const savedOk=persist();
    dialog.close();
    if (!savedOk) $('hint').textContent='ใช้การตั้งค่าแล้ว แต่เบราว์เซอร์บันทึกไว้ครั้งถัดไปไม่ได้';
  }
  $('chart-settings-form').addEventListener('submit',event=>{
    event.preventDefault();
    if (backgroundReading || backgroundSaving) return;
    if (!backgroundDirty) commitSettings();
    else saveChartBackground().then(savedImage=>{if (savedImage) commitSettings();});
  });
  dialog.addEventListener('close',()=>{
    chartDraft=null;
    discardBackgroundEdit();
  });
}
