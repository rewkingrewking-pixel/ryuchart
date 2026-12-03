'use strict';

let fullData = [];
let replayMode = 'off';
let replayStart = 0;
let replayHead = 0;
let replayTimer = null;
let workspaceTheme = 'dark';
let activeIndicators = ['volume'];
const indicatorSeries = new Map();
let indicatorData={};
const indicatorCatalog = [
  ['sessions','Trading Sessions','แบ่งช่วง Tokyo, London และ New York บนกราฟระหว่างวัน'],
  ['volume','Volume','แถบปริมาณตามเวลา'],
  ['sma','Simple Moving Average','ค่าเฉลี่ยเคลื่อนที่ของราคาปิด'],
  ['ema','Exponential Moving Average','ค่าเฉลี่ยที่ให้น้ำหนักราคาล่าสุดมากกว่า'],
  ['bands','Bollinger Bands','ค่าเฉลี่ยและกรอบส่วนเบี่ยงเบนมาตรฐาน'],
  ['rsi','Relative Strength Index','RSI แบบ Wilder'],
  ['macd','MACD','ส่วนต่าง EMA พร้อมเส้น Signal']
];

function applyWorkspaceTheme() {
  const dark=workspaceTheme==='dark';
  document.documentElement.dataset.theme=workspaceTheme;
  $('theme').setAttribute('aria-pressed',dark);
  $('theme').title=dark?'สลับเป็นธีมสว่าง':'สลับเป็นธีมมืด';
  applyChartPreferences();
}

function movingAverage(bars,period,multiplier=2) {
  let sum=0,square=0;
  return bars.map((bar,index)=>{
    sum+=bar.close;
    square+=bar.close**2;
    if (index>=period) {
      sum-=bars[index-period].close;
      square-=bars[index-period].close**2;
    }
    if (index<period-1) return null;
    const mean=sum/period;
    const deviation=Math.sqrt(Math.max(0,square/period-mean**2));
    return {time:bar.time,mean,upper:mean+multiplier*deviation,lower:mean-multiplier*deviation};
  }).filter(Boolean);
}
function exponential(values,period) {
  const factor=2/(period+1);
  let smooth=values[0];
  return values.map(value=>smooth+=factor*(value-smooth));
}
function rsiValues(bars,period) {
  let gain=0,loss=0;
  const result=[];
  for (let index=1;index<bars.length;index++) {
    const delta=bars[index].close-bars[index-1].close;
    const up=Math.max(0,delta),down=Math.max(0,-delta);
    if (index<=period) {
      gain+=up/period;
      loss+=down/period;
    } else {
      gain=(gain*(period-1)+up)/period;
      loss=(loss*(period-1)+down)/period;
    }
    if (index>=period) result.push({time:bars[index].time,value:loss===0?(gain===0?50:100):100-100/(1+gain/loss)});
  }
  return result;
}

function volumePlots(inputs,plots) {
  const colors=plots[0].colors;
  let sum=0;
  const average=[];
  const bars=data.map((bar,i)=>{
    sum+=bar.volume;
    if (i>=inputs.length) sum-=data[i-inputs.length].volume;
    if (i>=inputs.length-1) average.push({time:bar.time,value:sum/inputs.length});
    const reference=inputs.previousClose && i ? data[i-1].close : bar.open;
    const source=colors[bar.close>=reference?0:1];
    const color=alphaColor(source.hex,source.opacity/100);
    return {time:bar.time,value:bar.volume,color,lineColor:color,
      topColor:alphaColor(source.hex,source.opacity/200)};
  });
  return [bars,average];
}

function indicatorInputs(ids=activeIndicators) {
  const closes=ids.some(id=>id==='ema'||id==='macd')?data.map(bar=>bar.close):[];
  const prices=values=>data.map((bar,index)=>({time:bar.time,value:values[index]}));
  const fromAverage=(rows,key)=>rows.map(row=>({time:row.time,value:row[key]}));
  const definitions={
    volume:volumePlots,
    sma:({length})=>[fromAverage(movingAverage(data,length),'mean')],
    ema:({length})=>[prices(exponential(closes,length))],
    bands:({length,deviation})=>{
      const rows=movingAverage(data,length,deviation);
      return ['upper','mean','lower'].map(key=>fromAverage(rows,key));
    },
    rsi:({length})=>[rsiValues(data,length)],
    macd:({fast,slow,signal})=>{
      const quick=exponential(closes,fast),long=exponential(closes,slow);
      const difference=quick.map((value,index)=>value-long[index]);
      const signalValues=exponential(difference,signal);
      return [difference,signalValues,difference.map((value,index)=>value-signalValues[index])].map(prices);
    }
  };
  return Object.fromEntries(ids.map(id=>{
    const prefs=indicatorSettings(id);
    return [id,definitions[id](prefs.inputs,prefs.plots)];
  }));
}

function clearIndicatorSeries() {
  for (const items of indicatorSeries.values()) for (const item of items) chart.removeSeries(item);
  indicatorSeries.clear();
}

function addIndicatorPlots(id,paneNumber) {
  const prefs=indicatorSettings(id);
  const type={histogram:library.HistogramSeries,line:library.LineSeries,area:library.AreaSeries};
  const precision=prefs.output.precision==='auto'?2:Number(prefs.output.precision);
  const priceFormat=id==='volume' && prefs.output.precision==='auto'
    ? {type:'volume'} : {type:'price',precision,minMove:10**-precision};
  return prefs.plots.map(plot=>{
    const {hex,opacity}=plot.colors[0];
    const color=alphaColor(hex,opacity/100);
    const options={visible:plot.visible,priceFormat,priceLineVisible:false,
      lastValueVisible:id!=='volume' && prefs.output.labels};
    options.priceScaleId=id==='volume' ? 'volume' : assetScaleSide();
    if (plot.kind==='area') Object.assign(options,{lineColor:color,lineWidth:plot.width,topColor:alphaColor(hex,opacity/200),bottomColor:'transparent'});
    else Object.assign(options,{color,lineWidth:plot.width});
    const item=chart.addSeries(type[plot.kind],options,paneNumber);
    if (id==='volume') item.priceScale().applyOptions({scaleMargins:{top:.82,bottom:0}});
    return item;
  });
}

// Live ticks only change the last bar, so indicators are recomputed at most ~5 times a second
// and only their last point is pushed to the chart. Any other change redraws every point.
let indicatorTimer=0;
let indicatorStamp=0;
let indicatorSynced={length:-1,first:0};

function refreshIndicators(rebuild=false,tailOnly=false) {
  if (!data.length) return;
  if (tailOnly && !rebuild) {
    const wait=indicatorStamp+200-performance.now();
    if (wait>0) {
      if (!indicatorTimer) indicatorTimer=setTimeout(()=>{indicatorTimer=0;refreshIndicators(false,true);},wait);
      return;
    }
  }
  clearTimeout(indicatorTimer);
  indicatorTimer=0;
  indicatorStamp=performance.now();
  const ids=activeIndicators.filter(id=>id!=='sessions' && indicatorIsVisible(id));
  const reorder=rebuild || [...indicatorSeries.keys()].join(',')!==ids.join(',');
  const sameShape=!reorder && tailOnly && indicatorSynced.length===data.length && indicatorSynced.first===data[0].time;
  if (reorder) clearIndicatorSeries();
  indicatorData=indicatorInputs(ids);
  indicatorSynced={length:data.length,first:data[0].time};
  let paneIndex=1;
  for (const id of ids) {
    const paneNumber=id==='rsi' || id==='macd' ? paneIndex++ : 0;
    if (!indicatorSeries.has(id)) indicatorSeries.set(id,addIndicatorPlots(id,paneNumber));
    indicatorSeries.get(id).forEach((item,index)=>{
      const rows=indicatorData[id][index];
      if (sameShape && rows.length) item.update(rows.at(-1));
      else item.setData(rows);
    });
  }
  if (reorder) applyAssetOrder();
  syncIndicatorLegend(rebuild);
  syncLegendValues();
  schedule();
}
function renderIndicators() {
  const toggle = (id,on) => {
    if (!on) {removeIndicators([id]);return;}
    activeIndicators=[...activeIndicators,id];
    persist();
    refreshIndicators(true);
  };
  $('indicator-list').replaceChildren(...indicatorCatalog.map(([id,name,description])=>{
    const row=document.createElement('label');
    row.className='indicator-row';
    const words=document.createElement('span');
    const title=document.createElement('strong');
    const detail=document.createElement('small');
    title.textContent=name;
    detail.textContent=indicatorAvailable(id) ? description : id==='sessions' ? 'ใช้กับกรอบเวลาระหว่างวัน' : 'Deriv ไม่มีข้อมูล Volume';
    words.append(title,detail);
    const input=document.createElement('input');
    input.type='checkbox';
    input.disabled=!indicatorAvailable(id);
    input.checked=!input.disabled && activeIndicators.includes(id);
    input.addEventListener('change',()=>toggle(id,input.checked));
    row.append(words,input);
    return row;
  }));
}

function stopAutoplay() {
  clearInterval(replayTimer);
  replayTimer=null;
  $('replay-play').textContent='เล่น';
  $('replay-play').setAttribute('aria-pressed','false');
}
function syncReplay() {
  const active=replayMode==='active';
  const picking=replayMode==='pick';
  $('replay').setAttribute('aria-pressed',replayMode!=='off');
  $('replay').title=active?'ออกจาก Replay':picking?'ยกเลิก Replay':'Bar Replay';
  $('replay-bar').hidden=!active;
  $('go-date').disabled=replayMode!=='off';
  stage.classList.toggle('replay-select',picking);
  if (symbol===binanceMarket) binanceStatus();
  if (symbol===derivMarket) derivStatus();
  if (isPepperstoneMarket()) pepperstoneStatus();
  if (active) {
    $('replay-position').min=replayStart;
    $('replay-position').max=fullData.length-1;
    $('replay-position').value=replayHead;
    $('replay-label').value=formatChartTime(fullData[replayHead].time);
    $('replay-back').disabled=replayHead<=replayStart;
    $('replay-next').disabled=replayHead>=fullData.length-1;
    $('replay-play').disabled=replayHead>=fullData.length-1;
  }
  syncControls();
}
function clearReplay() {
  stopAutoplay();
  replayMode='off';
  syncReplay();
}
function setReplayHead(index,fit=false) {
  const previous=replayHead;
  replayHead=Math.max(replayStart,Math.min(fullData.length-1,index));
  data=fullData.slice(0,replayHead+1);
  if (!fit && replayHead>previous) checkReplayAlerts(previous,replayHead);
  const view=timeScale.getVisibleLogicalRange();
  if (!fit && replayHead>previous && replayHead-previous<=10) {
    for (let i=previous+1;i<=replayHead;i++) updateMainChartBar(fullData[i],fullData[i-1]);
  } else {
    refreshCandleData();
  }
  updateLastPriceLine();
  refreshIndicators();
  syncCompanion();
  if (fit || !view || replayHead<view.from || replayHead>view.to-4) resetViewport();
  updateOhlc(data.at(-1));
  if (replayHead>=fullData.length-1) stopAutoplay();
  syncReplay();
  schedule();
}
function pickReplay(x) {
  const index=timeScale.coordinateToLogical(x);
  if (index===null) return;
  replayStart=Math.max(0,Math.min(fullData.length-1,Math.round(index)));
  replayMode='active';
  setReplayHead(replayStart,true);
}
function toggleReplay() {
  if (!data.length) return;
  if (replayMode==='active') { clearReplay(); loadChart(); return; }
  if (replayMode==='pick') {clearReplay(); return;}
  setTool('cursor');
  replayMode='pick';
  syncReplay();
}
function advanceReplay(sign,multiplier=1) {
  setReplayHead(replayHead+sign*Number($('replay-count').value)*multiplier);
}
function toggleAutoplay() {
  if (replayTimer!==null) { stopAutoplay(); return; }
  if (replayHead>=fullData.length-1) return;
  unlockReplayAlertAudio();
  replayTimer=setInterval(()=>advanceReplay(1),Math.round(850/Number($('replay-speed').value)));
  $('replay-play').textContent='พัก';
  $('replay-play').setAttribute('aria-pressed','true');
}

function initWorkspaceControls() {
  workspaceTheme=saved.theme==='light'?'light':'dark';
  if (Array.isArray(saved.indicators)) activeIndicators=[...new Set(saved.indicators.filter(id=>indicatorCatalog.some(row=>row[0]===id)))];
  applyWorkspaceTheme();
  $('theme').addEventListener('click',()=>{
    workspaceTheme=workspaceTheme==='dark'?'light':'dark';
    persist();
    applyWorkspaceTheme();
  });
  $('fullscreen').addEventListener('click',async()=>{
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      showChartMessage('เบราว์เซอร์นี้เปิดโหมดเต็มจอไม่ได้');
    }
  });
  document.addEventListener('fullscreenchange',()=>{
    const active=!!document.fullscreenElement;
    $('fullscreen').setAttribute('aria-pressed',active);
    $('fullscreen').textContent=active?'ออกจากเต็มจอ':'เต็มจอ';
  });
  $('indicators').addEventListener('click',()=>{renderIndicators();$('indicator-dialog').showModal();});
  $('indicator-close').addEventListener('click',()=>$('indicator-dialog').close());
  $('replay').addEventListener('click',toggleReplay);
  $('replay-reset').addEventListener('click',()=>{stopAutoplay();setReplayHead(replayStart,true);});
  $('replay-play').addEventListener('click',toggleAutoplay);
  $('replay-next').addEventListener('click',()=>{unlockReplayAlertAudio();advanceReplay(1);});
  $('replay-back').addEventListener('click',()=>advanceReplay(-1));
  $('replay-position').addEventListener('input',()=>{stopAutoplay();unlockReplayAlertAudio();setReplayHead(Number($('replay-position').value));});
  $('replay-speed').addEventListener('change',()=>{if (replayTimer!==null) {stopAutoplay();toggleAutoplay();}});
  $('go-date').addEventListener('click',()=>openChartDate(data.at(-1)?.time));
  $('date-close').addEventListener('click',()=>$('date-dialog').close());
  $('date-form').addEventListener('submit',event=>{
    event.preventDefault();
    const time=Date.parse($('jump-date').value+'Z')/1000-chartZone().offset*3600;
    if (!Number.isFinite(time)) return;
    goToCandle(time);
    $('date-dialog').close();
  });
}
