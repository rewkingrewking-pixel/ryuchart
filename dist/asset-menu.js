'use strict';

let appliedAssetScale = 'right';

function assetScaleSide() {
  return assetDisplay[symbol]?.scale==='left' ? 'left' : 'right';
}
function assetHidden() {
  return assetDisplay[symbol]?.hidden===true;
}
function assetInFront() {
  return assetDisplay[symbol]?.front===true;
}
function plotLeft() {
  return assetScaleSide()==='left' ? chart.priceScale('left').width() : 0;
}

function applyAssetScale() {
  const side=assetScaleSide();
  if (side===appliedAssetScale) return;
  const scaleOptions={scaleMargins:{top:.08,bottom:.18},autoScale:true,minimumWidth:0};
  chart.applyOptions({
    leftPriceScale:{...scaleOptions,visible:side==='left'},
    rightPriceScale:{...scaleOptions,visible:side==='right'}
  });
  series.applyOptions({priceScaleId:side});
  alternateSeries?.applyOptions({priceScaleId:side});
  for (const [id,plots] of indicatorSeries) {
    if (id!=='volume') for (const plot of plots) plot.applyOptions({priceScaleId:side});
  }
  appliedAssetScale=side;
  lastPriceAxisWidth=0;
  const offset=plotLeft()+'px';
  stage.style.setProperty('--plot-left',offset);
}

function applyAssetOrder() {
  const indicators=[...indicatorSeries].filter(([id])=>id!=='macd' && id!=='rsi').flatMap(([,plots])=>plots);
  const prices=alternateSeries ? [series,alternateSeries] : [series];
  const order=assetInFront() ? [...indicators,...prices] : [...prices,...indicators];
  order.forEach((plot,index)=>{
    if (plot.seriesOrder?.()!==index) plot.setSeriesOrder?.(index);
  });
}

function changeAssetDisplay(patch) {
  if (drag || stroke) return;
  assetDisplay[symbol]={...assetDisplay[symbol],...patch};
  applyAssetScale();
  applyAssetOrder();
  applyCandleSettings();
  refreshCandleData();
  syncAssetHeader();
  schedule();
  persist();
}

function syncAssetHeader() {
  const asset=assets[symbol];
  const name=$('chart-asset-name');
  const details=$('chart-asset-details');
  const show=chartValue('title');
  const ticker=asset.ticker ?? symbol;
  name.textContent=chartValue('titleMode')==='description' ? asset.name : symbol;
  details.textContent=ticker+' · '+interval+' · '+asset.broker;
  name.hidden=!show;
  details.hidden=!show;
  name.classList.toggle('asset-hidden',assetHidden());
}

function showAssetInfo() {
  const asset=assets[symbol];
  $('asset-info-title').textContent=asset.ticker ?? symbol;
  const rows=$('asset-info-rows');
  rows.replaceChildren();
  for (const [label,value] of [
    ['Symbol',symbol],['Description',asset.name],['Broker',asset.broker],['Market',asset.category],
    ['Timeframe',timeframeLabel(interval)],['Latest price',data.length ? priceText(data.at(-1).close) : '—']
  ]) {
    const key=document.createElement('dt');
    const content=document.createElement('dd');
    key.textContent=label;
    content.textContent=value;
    rows.append(key,content);
  }
  $('asset-info').showModal();
}

function renderAssetMenu() {
  const menu=$('asset-menu');
  const bar=data.at(-1);
  const watched=watchlist.includes(symbol);
  const price=bar ? bar.close.toFixed(chartDigits()) : '';
  const row=(label,icon,action,disabled=false)=>{
    const el=button(label,()=>{
      menu.hidePopover();
      $('asset-menu-trigger').focus({preventScroll:true});
      action();
    },'asset-command');
    el.disabled=disabled;
    el.prepend(plannerIcon(icon));
    return el;
  };
  function group(label,icon,items) {
    const details=document.createElement('details');
    const summary=document.createElement('summary');
    summary.append(plannerIcon(icon),document.createTextNode(label),plannerIcon('chevronDown'));
    details.append(summary,...items);
    return details;
  }
  menu.replaceChildren(
    row('Asset info…','assetInfo',showAssetInfo),document.createElement('hr'),
    row(bar ? 'Copy price '+price : 'Copy price','copy',()=>copyChartPrice(price),!bar),
    row('Paste drawing','clipboard',pasteDrawingInView,!bar || !copiedDrawing),
    row('Table view','grid',()=>openChartTable(bar.time),!bar),document.createElement('hr'),
    group('Visual order','objects',[
      row('Bring to front','objects',()=>changeAssetDisplay({front:true}),assetInFront()),
      row('Send to back','objects',()=>changeAssetDisplay({front:false}),!assetInFront())
    ]),
    group('Pin to scale · '+assetScaleSide(),'pin',[
      row('Left scale','pin',()=>changeAssetDisplay({scale:'left'}),assetScaleSide()==='left'),
      row('Right scale','pin',()=>changeAssetDisplay({scale:'right'}),assetScaleSide()==='right')
    ]),
    row(assetHidden()?'Show':'Hide',assetHidden()?'eye':'eyeOff',()=>changeAssetDisplay({hidden:!assetHidden()})),
    document.createElement('hr'),
    row(watched?'Remove from watchlist':'Add to watchlist','watchlist',()=>{
      watchlist=watched ? watchlist.filter(code=>code!==symbol) : [...watchlist,symbol];
      persist();
      showChartMessage(watched ? 'นำออกจาก Watchlist แล้ว' : 'เพิ่มใน Watchlist แล้ว');
    },assets[symbol].hiddenFromSearch),
    row('Settings…','configure',openChartSettings)
  );
}

function initAssetMenu() {
  const menu=$('asset-menu');
  const trigger=$('asset-menu-trigger');
  anchorMenu(menu,trigger);
  menu.addEventListener('beforetoggle',event=>{if (event.newState==='open') renderAssetMenu();});
  $('asset-info-close').addEventListener('click',()=>$('asset-info').close());
}
