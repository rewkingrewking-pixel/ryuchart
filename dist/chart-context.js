'use strict';

let copiedDrawing = null;
let drawingsHidden = false;
let barMarksHidden = false;
let tableOffset = 0;
const tablePageSize = 60;

function copySelectedDrawing() {
  const item = selectedObject();
  if (!item) return;
  copiedDrawing = structuredClone(item);
  showChartMessage('คัดลอก '+tools[item.type].label+' แล้ว');
}

function pasteDrawing(point) {
  if (!copiedDrawing || !point || drag || stroke) return;
  const item = structuredClone(copiedDrawing);
  delete item.treeGroup;
  item.locked = false;
  if (item.timeframes && !item.timeframes.includes(interval)) item.timeframes.push(interval);
  if (item.anchor) {
    const target = coord(point);
    const size = pane();
    const clamp = value => Math.max(0,Math.min(1,value));
    item.anchor = {x:clamp(target.x/size.width),y:clamp(target.y/size.height)};
  } else if (isProfile(item.type)) {
    const indexes = item.points.map(p=>Math.round(timeLogical(p.time)));
    const wanted = Math.round(timeLogical(point.time))-indexes[0];
    const shift = Math.max(-Math.min(...indexes),Math.min(data.length-1-Math.max(...indexes),wanted));
    item.points.forEach((p,i)=>{
      p.time=data[Math.max(0,Math.min(data.length-1,indexes[i]+shift))].time;
    });
  } else {
    const start = coord(item.points[0]);
    const target = coord(point);
    item.points = item.points.map(p=>movePoint(p,target.x-start.x,target.y-start.y));
  }
  commitDrawing(item);
  showChartMessage('วาง '+tools[item.type].label+' แล้ว');
}

function toggleContextVisibility(kind) {
  if (kind==='drawings') {
    drawingsHidden = !drawingsHidden;
    selected = null;
    syncControls();
  } else {
    barMarksHidden = !barMarksHidden;
    applyAlternateSeriesOptions();
  }
  persist();
  schedule();
}

function goToCandle(time) {
  const index=Math.round(timeLogical(nearestBar(time)));
  const half=stage.clientWidth<620?32:52;
  timeScale.setVisibleLogicalRange({from:index-half,to:index+half});
  schedule();
}

function showTablePage() {
  const newest = Math.max(1,data.length-tableOffset);
  const first = Math.max(0,newest-tablePageSize);
  const rows = [];
  for (let i=newest-1;i>=first;i--) {
    const bar = data[i];
    const row = document.createElement('tr');
    const values = [chartDateInput(bar.time).replace('T',' '),...['open','high','low','close'].map(key=>priceText(bar[key])),formatBarVolume(bar.volume)];
    for (const value of values) {
      const cell = document.createElement('td');
      cell.textContent=value;
      row.append(cell);
    }
    rows.push(row);
  }
  $('chart-table-rows').replaceChildren(...rows);
  $('chart-table-time').textContent='เวลา ('+chartZone().short+')';
  $('chart-table-range').textContent=formatter.format(first+1)+'–'+formatter.format(newest)+' / '+formatter.format(data.length);
  $('chart-table-older').disabled=first===0;
  $('chart-table-newer').disabled=tableOffset===0;
}

function openChartTable(time) {
  stopAutoplay();
  const index=Math.round(timeLogical(nearestBar(time)));
  tableOffset=Math.floor((data.length-1-index)/tablePageSize)*tablePageSize;
  showTablePage();
  $('chart-table').showModal();
}

function openChartMenu(event) {
  if (event.target.closest('#selection-tools, #tool-menu, .chart-widget')) return;
  if (chartAlertPress) {block(event);return;}
  if (event.ctrlKey && (suppressDrawingContextMenu || drag || stroke || drawingPress || !isCursor(tool))) {block(event);return;}
  if (drag || stroke) return;
  const {x,y}=eventPoint(event);
  if (!inPane(x,y) || !data.length) return;
  const point=pointAt(x,y);
  if (!point) return;
  selectChartAlert();
  block(event);
  const popup=$('chart-context');
  const hit=hitDrawing(x,y);
  const alert=hit ? null : chartAlertAt(y);
  const separator=()=>{
    const line=document.createElement('hr');
    line.setAttribute('role','separator');
    return line;
  };
  function item(label,icon,action,{disabled=false,shortcut,command}={}) {
    const el=button(label,()=>{
      popup.hidePopover();
      stage.focus({preventScroll:true});
      action();
    });
    el.disabled=disabled;
    if (command) el.dataset.command=command;
    el.setAttribute('role','menuitem');
    el.prepend(plannerIcon(icon));
    if (shortcut) {
      const key=document.createElement('kbd');
      key.textContent=shortcut;
      el.append(key);
    }
    return el;
  }
  if (hit) {
    selected=hit.index;
    syncControls();
    schedule();
    popup.replaceChildren(item('ตั้งค่า '+tools[selectedObject().type].label,'configure',()=>openEditor(hit.index)),
      item('Copy drawing','copy',copySelectedDrawing),
      item('ลบวัตถุนี้','remove',()=>removeSelected(true)));
  } else if (alert) {
    popup.replaceChildren(
      item(alertCaption(symbol,alert),'alert',()=>openPriceAlert(alert.price,alert.id)),
      item('ลบการแจ้งเตือน','remove',()=>removeChartAlert(symbol,alert.id)));
  } else {
    const time=nearestBar(point.time);
    const price=point.price.toFixed(chartDigits());
    const drawingCount=viewDrawings().length;
    const indicatorCount=activeIndicators.length;
    popup.replaceChildren(
      item('Add alert on '+symbol+' at '+priceText(Number(price))+'…','alert',()=>openPriceAlert(Number(price)),
        {disabled:Number(price)<=0,shortcut:'Alt+A'}),separator(),
      item('Go To '+chartDateInput(time).replace('T',' '),'clock',()=>goToCandle(time)),separator(),
      item('Reset chart view','reset',()=>{resetViewport();schedule();}),
      item('Move to last candle','last',()=>{timeScale.scrollToPosition(7,false);schedule();}),separator(),
      item('Copy price '+price,'copy',()=>copyChartPrice(price)),
      item('Paste','clipboard',()=>pasteDrawing(point),{disabled:!copiedDrawing,shortcut:'Ctrl/⌘ V',command:'paste'}),separator(),
      item('Table view','grid',()=>openChartTable(time)),
      item('Object tree','objects',()=>{openObjectTree();setTreeTab('list');$('tree-list-tab').focus({preventScroll:true});}),separator(),
      item(barMarksHidden?'Show marks on bars':'Hide marks on bars','flag',()=>toggleContextVisibility('marks')),
      item(drawingsHidden?'Show all drawings':'Hide all drawings',drawingsHidden?'eye':'eyeOff',()=>toggleContextVisibility('drawings'),{disabled:!drawingsHidden && !drawingCount}),
      item('Remove '+drawingCount+' drawing'+(drawingCount===1?'':'s'),'remove',()=>$('clear-drawings').click(),{disabled:!drawingCount}),
      item('Remove '+indicatorCount+' indicator'+(indicatorCount===1?'':'s'),'remove',()=>removeIndicators([...activeIndicators]),{disabled:!indicatorCount}),separator(),
      item('Settings…','configure',openChartSettings));
  }
  popup.showPopover();
  popup.scrollTop=0;
  popup.style.left=Math.max(6,Math.min(event.clientX,innerWidth-popup.offsetWidth-6))+'px';
  popup.style.top=Math.max(6,Math.min(event.clientY,innerHeight-popup.offsetHeight-6))+'px';
  popup.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
}

async function copyChartPrice(price) {
  try {
    await navigator.clipboard.writeText(price);
    showChartMessage('คัดลอกราคา '+price+' แล้ว');
  } catch {window.prompt('คัดลอกราคา',price);}
}
function pasteDrawingInView() {
  const {width,height}=pane();
  const point=pointAt(width/2,height/2);
  if (!point) return false;
  pasteDrawing(point);
  return true;
}

function handleDrawingClipboard(event) {
  if ((!event.ctrlKey && !event.metaKey) || event.altKey || drag || stroke) return false;
  const key=event.key.toLowerCase();
  if (key==='c' && selectedObject() && document.getSelection()?.isCollapsed!==false) {
    event.preventDefault();
    copySelectedDrawing();
    return true;
  }
  if (key==='v' && copiedDrawing) {
    if (!pasteDrawingInView()) return false;
    event.preventDefault();
    return true;
  }
  return false;
}

function initChartContext() {
  drawingsHidden = saved.drawingsHidden===true;
  barMarksHidden = saved.barMarksHidden===true;
  const popup=$('chart-context');
  stage.addEventListener('contextmenu',openChartMenu,true);
  popup.addEventListener('keydown',event=>{
    if (event.key==='Escape') {
      block(event);
      popup.hidePopover();
      stage.focus({preventScroll:true});
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase()==='v') {
      const paste=popup.querySelector('[data-command="paste"]:not(:disabled)');
      if (paste) {block(event);paste.click();return;}
    }
    if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
    block(event);
    const items=[...popup.querySelectorAll('button:not(:disabled)')];
    const pos=items.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:(pos+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
    items[next]?.focus();
  });
  $('chart-table-close').addEventListener('click',()=>$('chart-table').close());
  $('chart-table-older').addEventListener('click',()=>{tableOffset+=tablePageSize;showTablePage();});
  $('chart-table-newer').addEventListener('click',()=>{tableOffset=Math.max(0,tableOffset-tablePageSize);showTablePage();});
}
