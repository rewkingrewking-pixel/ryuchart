'use strict';

let companionMode='single';
let companionChart=null;
let companionSeries=null;
let companionBars=[];
let syncCrosshair=false;
function mirrorCrosshair(event,fromCompanion=false) {
  if (!syncCrosshair || companionMode==='single' || !companionChart || !event.sourceEvent) return;
  const target=fromCompanion?chart:companionChart;
  const seriesTarget=fromCompanion?series:companionSeries;
  const bars=fromCompanion?data:companionBars;
  if (event.time===undefined || !bars.length) {target.clearCrosshairPosition();return;}
  const tf=fromCompanion?interval:companionTimeframe();
  const index=Math.floor(timeLogical(event.time,bars,tf));
  const bar=bars[index];
  if (bar) target.setCrosshairPosition(bar.close,bar.time,seriesTarget);
  else target.clearCrosshairPosition();
}
function companionTimeframe() {return interval==='4h' || ['D','W','M'].includes(intervals[interval].unit)?'1h':'4h';}
let searchCategory='All';
const marketEmblems={XAUUSD:'Au',PAXGUSDT:'Au',JPN225:'JP',NAS100:'US'};
let symbolPage=0;
const symbolsPerPage=50;
let feedbackTimer=0;
const mutedIndicators=new Set();

function changeMarket(nextSymbol,nextInterval) {
  if (drag || stroke || !marketAvailableForAccount(nextSymbol)) return;
  setTool('cursor');
  symbol=nextSymbol;
  interval=timeframeAvailable(nextInterval,nextSymbol)?nextInterval:'1m';
  loadChart();
  saveMarketView();
}

function saveMarketView() {
  persist();
  const url=new URL(window.location.href);
  url.searchParams.set('symbol',symbol);
  url.searchParams.set('tf',interval);
  window.history.replaceState(null,'',url);
}

function renderSymbols() {
  const query=$('symbol-query').value.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ');
  const words=query.split(/\s+/).filter(Boolean);
  const matches=Object.entries(assets).filter(([code,asset])=>{
    if (asset.hiddenFromSearch || !marketAvailableForAccount(code)) return false;
    const searchable=[code,asset.ticker,asset.broker,asset.name,asset.category,asset.aliases].join(' ').toLowerCase();
    const categoryMatches=searchCategory==='Watchlist' ? watchlist.includes(code) : searchCategory==='All' || (searchCategory==='cTrader' && isPepperstoneMarket(code)) || asset.category===searchCategory;
    return categoryMatches && words.every(word=>searchable.includes(word));
  });
  $('symbol-title').textContent=directoryState.broker ? 'Symbol Search · '+directoryState.broker : 'Symbol Search';
  const categories=[...new Set(Object.entries(assets).filter(([code,a])=>!a.hiddenFromSearch && marketAvailableForAccount(code)).map(([,a])=>a.category))];
  const filters=['All',...categories.filter(name=>name!=='cTrader'),'Watchlist'].map(name=>{
    const el=button(name,()=>{searchCategory=name;symbolPage=0;renderSymbols();$('symbol-query').focus();});
    el.setAttribute('aria-pressed',searchCategory===name);
    return el;
  });
  $('symbol-filters').replaceChildren(...filters);
  function span(text,className) {
    const el=document.createElement('span');
    el.textContent=text;el.className=className;
    return el;
  }
  symbolPage=Math.min(symbolPage,Math.max(0,Math.ceil(matches.length/symbolsPerPage)-1));
  const start=symbolPage*symbolsPerPage;
  $('symbol-pages').hidden=matches.length<=symbolsPerPage;
  $('symbol-page').textContent=(start+1)+'–'+Math.min(start+symbolsPerPage,matches.length)+' / '+matches.length;
  $('symbols-prev').disabled=!symbolPage;
  $('symbols-next').disabled=start+symbolsPerPage>=matches.length;
  $('catalog-status').hidden=!directoryState.message;
  $('catalog-status').firstElementChild.textContent=directoryState.message;
  $('symbols-retry').hidden=directoryState.loading || !directoryState.message;
  $('symbol-results').replaceChildren(...matches.slice(start,start+symbolsPerPage).map(([code,asset])=>{
    const el=button('',()=>{
      $('symbol-dialog').close();
      if (symbol!==code) changeMarket(code,interval);
      stage.focus({preventScroll:true});
    },'symbol-result');
    const ticker=asset.ticker ?? code;
    const known=Object.hasOwn(marketEmblems,ticker);
    const emblem=span(known ? marketEmblems[ticker] : ticker.slice(0,2),known ? 'market-emblem '+ticker : 'market-emblem');
    emblem.setAttribute('aria-hidden','true');
    const words=span('','symbol-name');
    words.append(span(ticker,'ticker'),span(asset.name,'description'));
    const source=span('','market-source');
    const kind={Indices:'index CFD',Commodities:'metal CFD',Crypto:'crypto spot',cTrader:'cTrader'}[asset.category];
    source.append(span(kind,'market-kind'),span(asset.broker.toUpperCase(),'market-broker'));
    el.append(emblem,words,source);
    el.setAttribute('aria-current',code===symbol?'true':'false');
    return el;
  }));
  $('symbol-empty').hidden=matches.length>0 || !['linked','standalone'].includes(directoryState.mode) || directoryState.codes?.size===0;
}
function openSymbolSearch() {
  if (drag || stroke) return;
  searchCategory='All';
  symbolPage=0;
  $('symbol-query').value='';
  renderSymbols();
  $('symbol-dialog').showModal();
  loadSymbolDirectory();
  $('symbol-query').focus();
}
function showChartMessage(message) {
  const node=$('plot-feedback');
  node.textContent=message;
  node.hidden=false;
  clearTimeout(feedbackTimer);
  feedbackTimer=setTimeout(()=>{node.hidden=true;},3000);
}
function anchorMenu(menu,trigger,above=false) {
  menu.addEventListener('toggle',event=>{
    if (event.newState!=='open') return;
    const bounds=trigger.getBoundingClientRect();
    menu.style.left=Math.max(4,Math.min(innerWidth-menu.offsetWidth-4,bounds.left))+'px';
    menu.style.top=Math.max(4,Math.min(innerHeight-menu.offsetHeight-4,above?bounds.top-menu.offsetHeight-5:bounds.bottom+5))+'px';
  });
}
function removeIndicators(ids) {
  const removed = new Set(ids);
  activeIndicators = activeIndicators.filter(id=>!removed.has(id));
  for (const id of removed) mutedIndicators.delete(id);
  persist();
  refreshIndicators(true);
}

function toggleIndicatorVisibility(id) {
  if (indicatorIsVisible(id)) mutedIndicators.add(id);
  else {
    mutedIndicators.delete(id);
    const prefs=indicatorSettings(id);
    const unit=intervals[interval].unit;
    if (!prefs.units.includes(unit)) indicatorPreferences[id]={...prefs,units:[...prefs.units,unit]};
  }
  persist();
  refreshIndicators(true);
}

function syncIndicatorLegend(rebuild=false) {
  const legend=$('indicator-legend');
  const ids=activeIndicators.filter(indicatorAvailable);
  const state=ids.map(id=>id+':'+indicatorIsVisible(id)).join(',');
  if (!rebuild && legend.dataset.items===state) return;
  legend.dataset.items=state;
  function action(icon,title,handler) {
    const el=button('',handler,'legend-action');
    el.append(plannerIcon(icon));
    el.title=title;
    el.setAttribute('aria-label',title);
    return el;
  }
  legend.replaceChildren(...ids.map(id=>{
    const row=document.createElement('div');
    row.className='legend-row';
    const name=indicatorSchemas[id].label;
    const prefs=indicatorSettings(id);
    const title=document.createElement('span');
    title.textContent=indicatorHeader(id);
    const visible=indicatorIsVisible(id);
    const eye=action(visible?'eye':'eyeOff',(visible?'ซ่อน ':'แสดง ')+name,()=>toggleIndicatorVisibility(id));
    eye.setAttribute('aria-pressed',visible);
    row.classList.toggle('muted',!visible);
    row.append(title,eye,action('configure','ตั้งค่า '+name,()=>openIndicatorSettings(id)),
      action('remove','ลบ '+name,()=>removeIndicators([id])));
    const more=document.createElement('details');
    more.className='legend-more';
    const summary=document.createElement('summary');
    summary.className='legend-action';
    summary.setAttribute('aria-label','คำสั่งเพิ่มเติม '+name);
    summary.title='คำสั่งเพิ่มเติม '+name;
    summary.append(plannerIcon('more'));
    const menu=document.createElement('div');
    menu.className='toolbar-dropdown';
    menu.append(
      button('แสดงใน Object tree',()=>{more.open=false;openObjectTree();setTreeTab('list');selectTreeIndicator(id);}),
      button('คืนค่าเริ่มต้น…',()=>{more.open=false;openIndicatorSettings(id,true);}));
    more.append(summary,menu);
    row.append(more);
    if (visible && prefs.output.values) {
      const values=document.createElement('span');
      values.className='legend-values';
      values.dataset.indicator=id;
      row.append(values);
    }
    return row;
  }));
  syncObjectTree();
}
function setCompanionMode(mode) {
  companionMode=companionMode===mode?'single':mode;
  $('panes').dataset.layout=companionMode;
  $('companion').hidden=companionMode==='single';
  $('mini-toggle').setAttribute('aria-pressed',companionMode==='mini');
  $('layout-toggle').setAttribute('aria-pressed',companionMode==='split');
  syncCompanion();
}
function syncCompanion() {
  if (companionMode==='single') return;
  if (!data.length) {
    companionBars=[];
    companionSeries?.setData([]);
    $('companion-name').textContent=symbol+' · กำลังโหลดข้อมูล';
    return;
  }
  const host=$('companion-chart');
  if (!companionChart) {
    companionChart=library.createChart(host,{autoSize:true,layout:{attributionLogo:false,fontSize:10},
      handleScale:true,handleScroll:true,rightPriceScale:{scaleMargins:{top:.1,bottom:.1}},
      timeScale:{timeVisible:true,secondsVisible:false},localization:{locale:'en-GB'}});
    companionChart.subscribeCrosshairMove(event=>mirrorCrosshair(event,true));
    companionSeries=companionChart.addSeries(library.CandlestickSeries,{borderVisible:false,priceLineVisible:true});
  }
  const tf=companionTimeframe();
  const candles=symbol===binanceMarket ? binanceCompanionBars(tf)
    : symbol===derivMarket ? derivCompanionBars(tf)
    : isPepperstoneMarket() ? pepperstoneCompanionBars(tf) : demo(symbol,tf);
  const cutoff=nextBarTime(data.at(-1).time,interval);
  const count=replayMode==='active' && candles.length?Math.max(0,Math.min(candles.length,Math.floor(timeLogical(cutoff,candles,tf)))):candles.length;
  const sample=candles.slice(Math.max(0,count-130),count);
  companionBars=sample;
  const notice=sample.length ? (isLiveMarket()?' · ย้อนหลัง':'') : ' · ยังไม่มีแท่งปิด';
  $('companion-name').textContent=symbol+'  ·  '+tf.toUpperCase()+notice;
  const border={borderColor:themeSwatches[workspaceTheme].axis};
  companionChart.applyOptions({layout:{background:{color:chartColor('background')},textColor:chartColor('text')},
    grid:{horzLines:{visible:chartValue('horizontalGrid'),color:chartColor('horizontalGrid')},vertLines:{visible:chartValue('verticalGrid'),color:chartColor('verticalGrid')}},
    rightPriceScale:border,timeScale:{...border,tickMarkFormatter:(t,i)=>timeFormats.ticks[i].format(new Date(t*1000))},
    localization:{timeFormatter:formatChartTime}});
  companionSeries.applyOptions({upColor:chartValue('body')?chartColor('bodyUp'):'transparent',downColor:chartValue('body')?chartColor('bodyDown'):'transparent',
    wickVisible:chartValue('wick'),wickUpColor:chartColor('wickUp'),wickDownColor:chartColor('wickDown'),
    borderVisible:chartValue('borders'),borderUpColor:chartColor('borderUp'),borderDownColor:chartColor('borderDown'),
    priceFormat:{type:'price',precision:chartDigits(),minMove:10**-chartDigits()}});
  companionSeries.setData(sample.map((bar,i)=>displayCandle(bar,candles[Math.max(0,count-130)+i-1])));
  if (sample.length) companionChart.timeScale().setVisibleLogicalRange({from:Math.max(0,sample.length-(companionMode==='mini'?55:110)),to:sample.length+2});
}
function downloadChartImage() {
  renderChart();
  const shot=chart.takeScreenshot();
  const pen=shot.getContext('2d');
  if (chartBackground) {
    pen.save();
    pen.globalCompositeOperation='destination-over';
    pen.drawImage($('chart-background'),0,0,shot.width,shot.height);
    pen.restore();
  }
  pen.drawImage(canvas,0,0,shot.width,shot.height);
  const unit=shot.width/stage.clientWidth;
  pen.save();pen.scale(unit,unit);
  pen.font='12px monospace';pen.fillStyle=chartColor('text');
  pen.fillText(symbol+'  '+interval+'  ·  '+assets[symbol].broker+'  ·  '+$('market-data-source').textContent,12,18);
  pen.restore();
  shot.toBlob(blob=>{
    if (!blob) return;
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');link.href=url;link.download=symbol+'-'+interval+'.png';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  },'image/png');
}
function initTerminal() {
  if (Array.isArray(saved.mutedIndicators)) {
    for (const id of saved.mutedIndicators) if (activeIndicators.includes(id)) mutedIndicators.add(id);
  }
  for (const el of document.querySelectorAll('[data-icon]')) el.append(plannerIcon(el.dataset.icon));
  $('symbol-trigger').addEventListener('click',openSymbolSearch);
  $('symbol-close').addEventListener('click',()=>$('symbol-dialog').close());
  $('symbol-query').addEventListener('input',()=>{symbolPage=0;renderSymbols();});
  $('symbols-prev').onclick=()=>{symbolPage--;renderSymbols();$('symbol-results').firstElementChild?.focus();};
  $('symbols-next').onclick=()=>{symbolPage++;renderSymbols();$('symbol-results').firstElementChild?.focus();};
  $('symbols-retry').onclick=()=>{directoryState.until=0;loadSymbolDirectory();};
  $('symbol-dialog').addEventListener('keydown',event=>{
    const list=[...$('symbol-results').children];
    const i=list.indexOf(document.activeElement);
    if ((event.key==='ArrowDown' || event.key==='ArrowUp') && list.length) {
      event.preventDefault();
      const down=event.key==='ArrowDown';
      list[i<0?(down?0:list.length-1):(i+(down?1:-1)+list.length)%list.length].focus();
    } else if (event.key==='Enter' && event.target===$('symbol-query') && list.length) {
      event.preventDefault();list[0].click();
    }
  });
  $('quick-profile-delta').addEventListener('click',()=>chooseTool('profileDelta'));
  $('quick-profile').addEventListener('click',()=>chooseTool('profile'));
  $('clear-drawings').addEventListener('click',()=>{
    if (drag || !viewDrawings()?.length) return;
    record();drawings[symbol]=[];selected=null;setTool('cursor');persist();
    showChartMessage('ลบวัตถุแล้ว · กด Undo เพื่อคืนค่า');
  });
  $('sync-crosshair').addEventListener('click',()=>{
    syncCrosshair=!syncCrosshair;
    $('sync-crosshair').setAttribute('aria-pressed',syncCrosshair);
    if (!syncCrosshair) {chart.clearCrosshairPosition();companionChart?.clearCrosshairPosition();}
  });
  $('mini-toggle').addEventListener('click',()=>setCompanionMode('mini'));
  $('layout-toggle').addEventListener('click',()=>setCompanionMode('split'));
  $('companion-close').addEventListener('click',()=>setCompanionMode('single'));
  $('capture').addEventListener('click',downloadChartImage);
  $('share-chart').addEventListener('click',async()=>{
    const url=new URL(window.location.href);
    url.searchParams.set('symbol',symbol);url.searchParams.set('tf',interval);
    try {await navigator.clipboard.writeText(url.href);showChartMessage('คัดลอกลิงก์สินทรัพย์และกรอบเวลาแล้ว');}
    catch {window.prompt('คัดลอกลิงก์สินทรัพย์และกรอบเวลา',url.href);}
  });
  anchorMenu($('zone-menu'),$('zone-button'),true);
  const zoneMenu=$('zone-menu');
  zoneMenu.addEventListener('beforetoggle',event=>{
    if (event.newState!=='open') return;
    zoneMenu.replaceChildren(...Object.entries(chartZones).map(([id,zone])=>{
      const el=button(zone.label,()=>{
        chartPrefs.zone=id;updateChartTime();updateOhlc(data.at(-1));syncCompanion();persist();zoneMenu.hidePopover();
      });
      el.setAttribute('aria-pressed',chartValue('zone')===id);
      return el;
    }));
  });
}
