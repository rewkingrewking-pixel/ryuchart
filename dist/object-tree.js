'use strict';

let treeTab = 'list';
const treePicked=new Set();
const foldedGroups=new Set();
let treeAnchor=null;

function pickTreeRow(index,event,checkbox=false) {
  const items=viewDrawings();
  const anchor=items.indexOf(treeAnchor);
  if (event.shiftKey && anchor>=0) {
    for (const item of items.slice(Math.min(index,anchor),Math.max(index,anchor)+1)) treePicked.add(item);
  } else if (checkbox || event.ctrlKey || event.metaKey) {
    if (!checkbox && !treePicked.size && selectedObject()) treePicked.add(selectedObject());
    if (treePicked.has(items[index])) treePicked.delete(items[index]);
    else treePicked.add(items[index]);
  } else treePicked.clear();
  treeAnchor=items[index];
  selectTreeDrawing(index);
}

function groupTreeDrawings() {
  const items=viewDrawings();
  const picked=items.filter(item=>treePicked.has(item));
  if (picked.length<2 || drag || stroke) return;
  const id=items.reduce((max,item)=>Math.max(max,item.treeGroup || 0),0)+1;
  record();
  for (const item of picked) item.treeGroup=id;
  foldedGroups.delete(symbol+'/'+id);
  treePicked.clear();
  persist();
  syncControls();
  schedule();
}

function changeTreeGroup(id,action) {
  if (drag || stroke) return;
  const items=viewDrawings();
  const members=items.filter(item=>item.treeGroup===id);
  if (!members.length) return;
  record();
  if (action==='remove') drawings[symbol]=items.filter(item=>item.treeGroup!==id);
  else if (action==='ungroup') members.forEach(item=>delete item.treeGroup);
  else {
    const value=!members.every(item=>item[action]);
    members.forEach(item=>{item[action]=value;});
  }
  selected=null;
  treePicked.clear();
  persist();
  syncControls();
  schedule();
}

function treeGroupHeader(id,members) {
  const key=symbol+'/'+id;
  const folded=foldedGroups.has(key);
  const {row,actions}=objectTreeRow((folded?'▸ ':'▾ ')+'กลุ่ม '+id+' ('+members.length+')','objects',false,false,()=>{
    if (folded) foldedGroups.delete(key); else foldedGroups.add(key);
    syncObjectTree();
  },'group-'+id);
  row.classList.add('tree-group');
  row.querySelector('button').setAttribute('aria-expanded',!folded);
  actions.append(
    treeIconButton(members.every(item=>item.locked)?'lock':'unlock','ล็อกหรือปลดล็อกทั้งกลุ่ม',()=>changeTreeGroup(id,'locked')),
    treeIconButton(members.every(item=>item.hidden)?'eyeOff':'eye','ซ่อนหรือแสดงทั้งกลุ่ม',()=>changeTreeGroup(id,'hidden')),
    button('แยก',()=>changeTreeGroup(id,'ungroup'),'tree-ungroup'),
    treeIconButton('remove','ลบกลุ่มและวัตถุในกลุ่ม',()=>changeTreeGroup(id,'remove')));
  return row;
}

let treeIndicator = null;
let treeBar = null;
let treePrevious = null;

function treeIconButton(icon,label,action,key) {
  const el=button('',action,'tree-action icon-button');
  el.append(plannerIcon(icon));
  el.title=label;
  el.setAttribute('aria-label',label);
  if (key) el.dataset.treeFocus=key;
  return el;
}

function openObjectTree(open=true) {
  const panel=$('object-tree');
  panel.hidden=!open;
  $('objects').setAttribute('aria-expanded',open);
  if (open) {
    setTreeTab(treeTab);
    $(treeTab==='list'?'tree-list-tab':'tree-data-tab').focus({preventScroll:true});
  } else {
    $('objects').focus({preventScroll:true});
  }
}

function setTreeTab(tab) {
  treeTab=tab;
  const list=tab==='list';
  $('tree-list-tab').setAttribute('aria-selected',list);
  $('tree-data-tab').setAttribute('aria-selected',!list);
  $('tree-list-tab').tabIndex=list?0:-1;
  $('tree-data-tab').tabIndex=list?-1:0;
  $('tree-list').hidden=!list;
  $('tree-data').hidden=list;
  if (list) syncObjectTree();
  else renderTreeData();
}

function selectTreeDrawing(index) {
  if (drag || stroke || !viewDrawings()[index]) return false;
  treeIndicator=null;
  selected=index;
  if (!isCursor(tool)) setTool('cursor');
  else {syncControls();schedule();}
  return true;
}

function changeTreeDrawing(index,action) {
  if (!selectTreeDrawing(index)) return;
  const item=selectedObject();
  if (action==='lock') {updateLock();return;}
  if (action==='remove') {removeSelected(true);return;}
  record();
  if (item.hidden || !visibleOn(item)) {
    delete item.hidden;
    if (!visibleOn(item) && !revealDrawingTimeframe(item)) {
      if (item.timeframes) item.timeframes=[...item.timeframes,interval];
      else {
        const {unit,count}=intervals[interval];
        const range=item.settings.positionVisibility[unit];
        item.settings.positionVisibility[unit]={enabled:true,min:Math.min(count,range.min),max:Math.max(count,range.max)};
      }
    }
  } else item.hidden=true;
  persist();
  syncControls();
  schedule();
}

function objectTreeRow(label,icon,active,hidden,open,key) {
  const row=document.createElement('div');
  row.className='tree-row';
  row.classList.toggle('selected',active);
  row.classList.toggle('muted',hidden);
  const name=button(label,open,'tree-row-title');
  name.prepend(plannerIcon(icon));
  name.title=label;
  name.dataset.treeFocus=key;
  name.setAttribute('aria-pressed',active);
  const actions=document.createElement('div');
  actions.className='tree-row-actions';
  row.append(name,actions);
  return {row,actions};
}

function selectTreeIndicator(id) {
  treeIndicator=id;
  selected=null;
  syncControls();
  schedule();
}

function syncObjectTree() {
  if ($('object-tree').hidden || treeTab!=='list') return;
  const list=$('tree-rows');
  const focused=document.activeElement?.dataset?.treeFocus;
  if (selected!==null || !activeIndicators.includes(treeIndicator)) treeIndicator=null;
  const chartLabel=symbol+' · '+assets[symbol].broker+' · '+interval;
  $('tree-market').textContent=chartLabel;
  $('tree-settings').disabled=!selectedObject();
  $('tree-copy').disabled=!selectedObject();
  $('tree-undo').disabled=!history[symbol]?.undo.length;
  const showAll=$('tree-visibility');
  showAll.setAttribute('aria-pressed',drawingsHidden);
  showAll.title=drawingsHidden?'แสดงวัตถุทั้งหมด':'ซ่อนวัตถุทั้งหมด';
  showAll.setAttribute('aria-label',showAll.title);
  showAll.replaceChildren(plannerIcon(drawingsHidden?'eyeOff':'eye'));

  const indicatorRows=activeIndicators.filter(indicatorAvailable).map(id=>{
    const label=id==='volume'?'Vol · Volume':indicatorCatalog.find(row=>row[0]===id)[1];
    const hidden=!indicatorIsVisible(id);
    const {row,actions}=objectTreeRow(label,'lineChart',treeIndicator===id,hidden,()=>selectTreeIndicator(id),'indicator-'+id);
    actions.append(
      treeIconButton(hidden?'eyeOff':'eye',(hidden?'แสดง ':'ซ่อน ')+label,()=>toggleIndicatorVisibility(id),'indicator-eye-'+id),
      treeIconButton('configure','ตั้งค่า '+label,()=>openIndicatorSettings(id),'indicator-settings-'+id),
      treeIconButton('remove','ลบ '+label,()=>removeIndicators([id]),'indicator-remove-'+id));
    return row;
  });
  const items=viewDrawings() ?? [];
  for (const item of treePicked) if (!items.includes(item)) treePicked.delete(item);
  $('tree-group-create').disabled=treePicked.size<2;
  const groups=new Map();
  const drawingRows=[];
  items.forEach((item,index)=>{
    if (item.treeGroup && !groups.has(item.treeGroup)) {
      groups.set(item.treeGroup,[]);
      drawingRows.push(groups.get(item.treeGroup));
    }
    const def=tools[item.type];
    const hidden=!!item.hidden || !visibleOn(item);
    const {row,actions}=objectTreeRow(['fib','trend','channel','highlighter','vertical','circle','note'].includes(item.type) && item.name ? item.name : def.label,drawingIconFor(def),selected===index || treePicked.has(item),hidden,event=>pickTreeRow(index,event),'drawing-'+index);
    const check=document.createElement('input');
    check.type='checkbox';
    check.checked=treePicked.has(item);
    check.setAttribute('aria-label','เลือก '+def.label+' เพื่อจัดกลุ่ม');
    check.addEventListener('click',event=>pickTreeRow(index,event,true));
    row.prepend(check);
    row.addEventListener('contextmenu',event=>{
      if (treePicked.size<2 || !treePicked.has(item)) return;
      event.preventDefault();
      const menu=$('tree-group-menu');
      menu.style.left=Math.max(0,Math.min(event.clientX,innerWidth-160))+'px';
      menu.style.top=Math.max(0,Math.min(event.clientY,innerHeight-54))+'px';
      menu.showPopover();
    });
    const lock=treeIconButton(item.locked?'lock':'unlock',(item.locked?'ปลดล็อก ':'ล็อก ')+def.label,()=>changeTreeDrawing(index,'lock'),'lock-'+index);
    lock.setAttribute('aria-pressed',!!item.locked);
    const eye=treeIconButton(hidden?'eyeOff':'eye',(hidden?'แสดง ':'ซ่อน ')+def.label,()=>changeTreeDrawing(index,'eye'),'eye-'+index);
    eye.setAttribute('aria-pressed',hidden);
    actions.append(lock,eye,treeIconButton('remove','ลบ '+def.label,()=>changeTreeDrawing(index,'remove'),'remove-'+index));
    if (item.treeGroup) {
      row.classList.add('tree-member');
      groups.get(item.treeGroup).push({row,item});
    } else drawingRows.push(row);
  });
  for (const [id,entries] of groups) {
    const members=entries.map(entry=>entry.item);
    const children=foldedGroups.has(symbol+'/'+id)?[]:entries.map(entry=>entry.row);
    const index=drawingRows.indexOf(entries);
    drawingRows.splice(index,1,treeGroupHeader(id,members),...children);
  }
  if (!drawingRows.length) {
    const empty=document.createElement('p');
    empty.className='tree-empty';
    empty.textContent='ยังไม่มีวัตถุบนกราฟ';
    drawingRows.push(empty);
  }
  list.replaceChildren(...indicatorRows,...drawingRows);
  if (focused) (list.querySelector('[data-tree-focus="'+focused+'"]') ?? $('tree-list-tab')).focus({preventScroll:true});
}

function updateTreeBar(bar,previous) {
  treeBar=bar;
  treePrevious=previous;
  if (!$('object-tree').hidden && treeTab==='data') renderTreeData();
}

function renderTreeData() {
  if (!treeBar) {
    $('tree-data-market').textContent=symbol+' · '+assets[symbol].broker+' · '+interval;
    $('tree-data-fields').replaceChildren();
    return;
  }
  const delta=treePrevious ? treeBar.close-treePrevious.close : null;
  const rows=[
    ['เวลา · '+chartZone().short,chartDateInput(treeBar.time).replace('T',' ')],
    ...['Open','High','Low','Close'].map(label=>[label,priceText(treeBar[label.toLowerCase()])]),
    ['Change',delta===null?'—':(delta>0?'+':'')+priceText(delta)],
    ['Volume',formatBarVolume(treeBar.volume)]
  ];
  $('tree-data-market').textContent=symbol+' · '+assets[symbol].broker+' · '+interval;
  const fields=$('tree-data-fields');
  if (!fields.children.length) {
    fields.append(...rows.flatMap(([label,value])=>{
      const term=document.createElement('dt');
      const detail=document.createElement('dd');
      term.textContent=label;
      detail.textContent=value;
      return [term,detail];
    }));
  } else rows.forEach(([label,value],i)=>{
    fields.children[i*2].textContent=label;
    fields.children[i*2+1].textContent=value;
  });
}

function initObjectTree() {
  $('objects').addEventListener('click',() => openObjectTree($('object-tree').hidden));
  $('tree-group-create').addEventListener('click',groupTreeDrawings);
  $('tree-group-command').addEventListener('click',()=>{
    $('tree-group-menu').hidePopover();
    groupTreeDrawings();
  });
  $('tree-close').addEventListener('click',() => openObjectTree(false));
  $('tree-list-tab').addEventListener('click',() => setTreeTab('list'));
  $('tree-data-tab').addEventListener('click',() => setTreeTab('data'));
  $('tree-settings').addEventListener('click',() => {if (selected!==null) openEditor(selected);});
  $('tree-copy').addEventListener('click',copySelectedDrawing);
  $('tree-undo').addEventListener('click',() => restore('undo'));
  $('tree-visibility').addEventListener('click',() => toggleContextVisibility('drawings'));
  $('object-tree').addEventListener('keydown',event=>{
    if (event.key==='Escape') {block(event);openObjectTree(false);return;}
    if (!['tree-list-tab','tree-data-tab'].includes(event.target.id) ||
        !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    block(event);
    setTreeTab(event.key==='Home'?'list':event.key==='End'?'data':treeTab==='list'?'data':'list');
    $(treeTab==='list'?'tree-list-tab':'tree-data-tab').focus({preventScroll:true});
  });
}
