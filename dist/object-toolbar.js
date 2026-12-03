'use strict';

function plannerIcon(name) {
  const canvas = document.createElement('canvas');
  canvas.width=48;
  canvas.height=48;
  canvas.className='planner-icon';
  canvas.setAttribute('aria-hidden','true');
  const pen=canvas.getContext('2d');
  pen.scale(2,2);
  pen.lineWidth=1.55;
  pen.lineCap='round';
  pen.lineJoin='round';
  pen.strokeStyle='#e6efff';
  pen.fillStyle='#e6efff';
  const path=(...points)=>{
    pen.beginPath();
    pen.moveTo(...points[0]);
    points.slice(1).forEach(point=>pen.lineTo(...point));
    pen.stroke();
  };
  const circle=(x,y,r,fill=false)=>{
    pen.beginPath();
    pen.arc(x,y,r,0,Math.PI*2);
    if(fill) pen.fill(); else pen.stroke();
  };
  switch(name) {
    case 'accountSwitch':
      circle(9,7,3);path([3,19],[3,17],[5,14],[9,13],[12,14]);
      path([14,9],[22,9],[19,6]);path([22,16],[14,16],[17,19]);break;
    case 'Cursor': path([12,3],[12,8]);path([12,16],[12,21]);path([3,12],[8,12]);path([16,12],[21,12]);circle(12,12,1,true);break;
    case 'Lines': path([6,17],[17,6]);circle(5,18,2);circle(18,5,2);break;
    case 'Fibonacci': path([4,6],[19,6]);path([5,11],[18,11]);path([4,16],[17,16]);path([8,20],[20,20]);circle(20,6,1,true);break;
    case 'Patterns': path([4,17],[8,8],[13,14],[18,5],[21,10]);for(const [x,y] of [[4,17],[8,8],[13,14],[18,5]])circle(x,y,1.5,true);break;
    case 'Position & Volume': path([3,5],[21,5]);path([3,19],[21,19]);path([5,12],[19,12]);path([9,11],[12,8],[15,11]);path([9,13],[12,16],[15,13]);break;
    case 'Shapes': pen.strokeRect(4.5,5.5,15,13);for(const [x,y] of [[4,5],[20,19]]) circle(x,y,1.5,true);break;
    case 'Notes': path([5,5],[19,5]);path([12,5],[12,19]);path([8,19],[16,19]);path([5,5],[5,8]);path([19,5],[19,8]);break;
    case 'Measure': path([3,14],[15,3],[21,9],[9,21],[3,14]);path([9,9],[11,11]);path([13,5],[15,7]);path([5,13],[7,15]);break;
    case 'Favorites': path([12,3],[14.7,9.1],[21,9.7],[16.2,14],[17.6,20.5],[12,17.3],[6.4,20.5],[7.8,14],[3,9.7],[9.3,9.1],[12,3]);break;
    case 'grip': for(const x of [9,15])for(const y of [6,12,18])circle(x,y,1.25,true);break;
    case 'search': circle(10,10,5.7);path([14.5,14.5],[20,20]);break;
    case 'indicator': path([2,12],[6,12],[9,4],[14,20],[17,10],[22,10]);break;
    case 'replay': path([12,6],[5,12],[12,18],[12,6]);path([20,6],[13,12],[20,18],[20,6]);break;
    case 'mini': pen.strokeRect(3,5,15,12);pen.fillStyle='#141820';pen.fillRect(12,12,9,7);pen.strokeRect(12,12,9,7);break;
    case 'layout': pen.strokeRect(4,4,16,16);path([4,8],[20,8]);break;
    case 'share': circle(6,12,2.5);circle(17,6,2.5);circle(17,18,2.5);path([8,11],[15,7]);path([8,13],[15,17]);break;
    case 'plus': path([12,5],[12,19]);path([5,12],[19,12]);break;
    case 'theme': circle(12,12,5);for(const [x,y,u,v] of [[12,2,12,4],[12,20,12,22],[2,12,4,12],[20,12,22,12],[4,4,5.5,5.5],[18.5,18.5,20,20],[4,20,5.5,18.5],[18.5,5.5,20,4]])path([x,y],[u,v]);break;
    case 'fullscreen': for(const p of [[[4,9],[4,4],[9,4]],[[15,4],[20,4],[20,9]],[[20,15],[20,20],[15,20]],[[9,20],[4,20],[4,15]]])path(...p);break;
    case 'camera': path([3,8],[7,8],[9,5],[15,5],[17,8],[21,8],[21,19],[3,19],[3,8]);circle(12,13,3.4);break;
    case 'calendar': pen.strokeRect(4,6,16,14);path([4,10],[20,10]);path([8,4],[8,8]);path([16,4],[16,8]);path([8,14],[10,14]);break;
    case 'globe': circle(12,12,8);pen.beginPath();pen.ellipse(12,12,3.5,8,0,0,Math.PI*2);pen.stroke();path([4,12],[20,12]);break;
    case 'sync': circle(12,12,7);path([12,2],[12,7]);path([12,17],[12,22]);path([2,12],[7,12]);path([17,12],[22,12]);break;
    case 'profile': path([4,4],[4,20]);for(const [y,w] of [[6,8],[9,12],[12,17],[15,13],[18,8]])path([6,y],[w,y]);path([20,5],[20,19]);break;
    case 'magnet': path([3,11],[10,4],[14,8],[7,15]);path([7,15],[8,17],[11,17],[18,10],[21,13],[14,20],[10,21],[7,20],[4,17],[3,14],[3,11]);break;
    case 'undo': path([8,5],[3,10],[8,14]);path([4,10],[14,10],[18,12],[19,15],[17,18],[12,19]);break;
    case 'redo': path([16,5],[21,10],[16,14]);path([20,10],[10,10],[6,12],[5,15],[7,18],[12,19]);break;
    case 'eyeOff': path([3,3],[21,21]);path([4,9],[3,12],[7,16],[13,17],[16,16]);path([8,7],[12,6],[17,8],[21,12],[19,14]);break;
    case 'clipboard': pen.strokeRect(5,6,14,15);pen.strokeRect(9,3,6,5);break;
    case 'eye': pen.beginPath();pen.ellipse(12,12,9,5.5,0,0,Math.PI*2);pen.stroke();circle(12,12,2.5);break;
    case 'bars': for(const [x,y] of [[7,9],[16,5]]){path([x,y-3],[x,y+10]);path([x-3,y+4],[x,y+4]);path([x,y],[x+3,y]);}break;
    case 'volumeCandles': path([6,4],[6,19]);path([16,3],[16,20]);pen.strokeRect(4,8,4,7);pen.strokeRect(11,7,10,10);break;
    case 'lineChart': path([3,17],[9,10],[13,14],[21,5]);break;
    case 'markers': path([3,17],[9,10],[13,14],[21,5]);circle(9,10,2,true);circle(13,14,2,true);break;
    case 'step': path([3,18],[8,18],[8,12],[14,12],[14,6],[21,6]);break;
    case 'area': path([3,17],[9,9],[13,13],[21,5],[21,20],[3,20],[3,17]);break;
    case 'hlc': path([3,12],[9,6],[13,10],[21,4]);path([3,17],[9,11],[13,15],[21,9]);path([3,21],[9,15],[13,19],[21,13]);break;
    case 'baseline': path([3,12],[21,12]);path([3,18],[8,15],[12,8],[16,10],[21,5]);break;
    case 'columns': pen.strokeRect(4,11,4,8);pen.strokeRect(10,5,4,14);pen.strokeRect(16,8,4,11);break;
    case 'highLow': pen.strokeRect(5,4,5,16);pen.strokeRect(14,8,5,9);break;
    case 'footprint': path([6,3],[6,20]);pen.strokeRect(4,7,4,9);path([12,7],[20,7]);path([12,11],[17,11]);path([12,15],[20,15]);break;
    case 'tpo': for(const [x,y] of [[4,4],[4,9],[4,14],[9,9],[9,14],[14,14]])pen.strokeRect(x,y,5,5);break;
    case 'candles':
    case 'hollowCandles': {
      const candleBody=name==='candles' ? pen.fillRect.bind(pen) : pen.strokeRect.bind(pen);
      path([8,4],[8,7]);candleBody(6,7,4,8);path([8,15],[8,19]);path([16,3],[16,6]);pen.strokeRect(14,6,4,6);path([16,12],[16,17]);break;
    }
    case 'status': path([4,7],[20,7]);path([4,12],[15,12]);path([4,17],[18,17]);break;
    case 'clock': circle(12,12,8);path([12,7],[12,12],[16,14]);break;
    case 'alert': circle(11,11,7);path([11,7],[11,11],[8,11]);path([3,6],[6,3]);path([16,3],[19,6]);path([18,14],[18,22]);path([14,18],[22,18]);break;
    case 'reset': pen.beginPath();pen.arc(12,12,7,.9*Math.PI,2.75*Math.PI);pen.stroke();path([4,5],[4,11],[10,11]);break;
    case 'last': path([6,6],[12,12],[6,18]);path([17,5],[17,19]);break;
    case 'copy': pen.strokeRect(8,8,11,12);path([5,16],[4,16],[4,4],[15,4],[15,5]);break;
    case 'assetInfo': circle(12,12,8);circle(12,8,1,true);path([12,11],[12,16]);break;
    case 'watchlist': for(const y of [6,12,18]){circle(4,y,1,true);path([8,y],[20,y]);}break;
    case 'objects': path([3,8],[12,4],[21,8],[12,12],[3,8]);path([3,12],[12,16],[21,12]);path([3,16],[12,20],[21,16]);break;
    case 'configure': path([4,6],[9,6]);path([13,6],[20,6]);circle(11,6,2);path([4,12],[14,12]);path([18,12],[20,12]);circle(16,12,2);path([4,18],[6,18]);path([10,18],[20,18]);circle(8,18,2);break;
    case 'lock':
    case 'unlock': pen.strokeRect(5.5,10.5,13,9);path(name==='lock'?[8,10]:[8,7],[9,5],[12,4],[15,5],[16,7],[16,10]);circle(12,15,1,true);break;
    case 'remove': path([4,6],[20,6]);path([8,6],[9,3],[15,3],[16,6]);path([6,6],[7,21],[17,21],[18,6]);path([10,10],[10,17]);path([14,10],[14,17]);break;
    case 'chevronDown': path([6,9],[12,15],[18,9]);break;
    case 'more': for(const x of [5,12,19])circle(x,12,1.4,true);break;
    case 'templates': pen.strokeRect(4,4,6,6);pen.strokeRect(4,14,6,6);pen.strokeRect(14,4,6,6);path([14,17],[21,17]);path([17.5,13.5],[17.5,20.5]);break;
    case 'lineColor': path([4,20],[6,14],[16,4],[20,8],[10,18],[4,20]);path([13,7],[17,11]);break;
    case 'fillColor': path([5,19],[19,19]);path([6,11],[13,4],[19,10],[12,17],[6,11]);path([9,5],[13,9]);break;
    default: drawDrawingIcon(name,pen,path,circle);
  }
  return canvas;
}

let toolbarItem = null;
let toolbarOffset = null;
let toolbarDrag = null;
function toolbarOption(label,choices,current,change) {
  const details=document.createElement('details');
  details.className='toolbar-more';
  const summary=document.createElement('summary');
  summary.className='toolbar-icon toolbar-value';
  summary.textContent=label.split(' · ')[0];
  summary.setAttribute('aria-label',label);
  summary.title=label;
  const dropdown=document.createElement('div');
  dropdown.className='toolbar-dropdown';
  details.append(summary,dropdown);
  dropdown.append(...choices.map(([title,value])=>{
    const choice=button(title,()=>{
      change(value);
      details.open=false;
    });
    choice.setAttribute('aria-pressed',value===current);
    return choice;
  }));
  return details;
}
function applyToolbarSetting(item,key,value) {
  if (item!==selectedObject()) return;
  if (optionsFor(item)[key]===value) return;
  record();
  item.settings={...(item.type==='highlighter' ? optionsFor(item) : item.settings),[key]:value};
  rememberDrawingSettings(item);
  toolbarItem=null;
  persist();
  syncControls();
  schedule();
}
function renderQuickStyle(item) {
  const opts=optionsFor(item);
  const type=item.type;
  const textOnly=['note','anchoredText','sticky','priceNote','comment','priceLabel','table','signpost','flag','pin'].includes(type);
  function quickColor(key,title,icon) {
    let changed=false;
    return colorControl(title,opts[key],opts.colorOpacity?.[key] ?? 100,(hex,opacity)=>{
      if (item!==selectedObject()) return;
      const current=optionsFor(item);
      if (current[key]===hex && (current.colorOpacity?.[key] ?? 100)===opacity && (type!=='fib' || current.fibOneColor)) return;
      if (!changed) {record();changed=true;}
      const settings=type==='highlighter' ? current : item.settings;
      item.settings={...settings,[key]:hex,colorOpacity:{...settings?.colorOpacity,[key]:opacity},
        ...(type==='fib' ? {fibOneColor:true} : {})};
      rememberDrawingSettings(item);
      persist();
      syncControls();
      schedule();
    },{icon:plannerIcon(icon),onOpen:()=>{changed=false;}});
  }
  const controls=[quickColor('color',type==='highlighter'?'Line':textOnly?'สีข้อความ':isProfile(type)?'สีกรอบ':'สีเส้น',textOnly?'Notes':'lineColor')];
  if (isProfile(type) || ['rectangle','rotatedRect','triangleShape','polyline','measure'].includes(type) || (textOnly && (type!=='note' || opts.noteBackground))) {
    controls.push(quickColor('fill','สีพื้น','fillColor'));
  }
  if (type==='long'||type==='short') {
    controls.push(quickColor('rewardColor','สีโซนกำไร','fillColor'),quickColor('riskColor','สีโซนขาดทุน','fillColor'));
  }
  if (type==='highlighter') {
    const width=opts.highlighterThickness;
    controls.push(toolbarOption(width+' px · ความหนาไฮไลต์',highlighterWidths(width).map(n=>[n+' px',n]),width,
      value=>applyToolbarSetting(item,'highlighterThickness',value)));
  } else if (!textOnly) {
    const widths=[1,2,3,4,5,6].map(n=>[n+' px',n]);
    controls.push(toolbarOption(opts.weight+' px · ความหนาเส้น',widths,opts.weight,
      value=>applyToolbarSetting(item,'weight',value)));
    const patterns={solid:'━',dash:'┄',dot:'···'};
    controls.push(toolbarOption(patterns[opts.dash]+' · รูปแบบเส้น',[['ทึบ','solid'],['ประ','dash'],['จุด','dot']],opts.dash,
      value=>applyToolbarSetting(item,'dash',value)));
  }
  $('object-quick-style').replaceChildren(...controls);
}
function positionObjectToolbar() {
  if (!toolbarOffset) return;
  const toolbar=$('selection-tools');
  toolbar.style.left=Math.max(4,Math.min(stage.clientWidth-toolbar.offsetWidth-4,toolbarOffset.x))+'px';
  toolbar.style.top=Math.max(4,Math.min(stage.clientHeight-toolbar.offsetHeight-4,toolbarOffset.y))+'px';
  toolbar.classList.add('moved');
}
function syncObjectToolbar(item) {
  const toolbar=$('selection-tools');
  toolbar.hidden=!item;
  $('object-text-edit').hidden=item?.type!=='note' && !annotatedDrawings.has(item?.type);
  const templateMenu=$('drawing-template-menu');
  if ((!item || toolbarItem?.type!==item.type) && templateMenu.matches(':popover-open')) templateMenu.hidePopover();
  if (!item) {
    $('object-more').open=false;
    toolbarItem=null;
    $('object-quick-style').replaceChildren();
    return;
  }
  const title=tools[item.type].label;
  toolbar.setAttribute('aria-label','คำสั่งสำหรับ '+title);
  const lock=$('lock-object');
  lock.setAttribute('aria-pressed',!!item.locked);
  lock.setAttribute('aria-label',item.locked?'ปลดล็อกตำแหน่ง':'ล็อกตำแหน่ง');
  lock.title=item.locked?'ปลดล็อกตำแหน่ง':'ล็อกตำแหน่ง';
  if (lock.dataset.icon!==(item.locked?'lock':'unlock')) {
    lock.dataset.icon=item.locked?'lock':'unlock';
    lock.replaceChildren(plannerIcon(lock.dataset.icon));
  }
  $('front-object').disabled=selected===viewDrawings().length-1;
  $('hide-object').disabled=!visibleOn(item);
  if (toolbarItem!==item) {
    toolbarItem=item;
    $('object-more').open=false;
    renderQuickStyle(item);
  }
  positionObjectToolbar();
}
function initObjectToolbar() {
  const toolbar=$('selection-tools');
  for (const [id,name] of [['toolbar-grip','grip'],['configure','configure'],['object-text-edit','labelText'],['remove','remove']]) {
    $(id).replaceChildren(plannerIcon(name));
  }
  $('object-more').querySelector('summary')?.append(plannerIcon('more'));
  const grip=$('toolbar-grip');
  grip.addEventListener('pointerdown',event=>{
    if (event.button!==0) return;
    const bounds=toolbar.getBoundingClientRect();
    toolbarDrag={id:event.pointerId,x:event.clientX,y:event.clientY,dx:bounds.left-stage.getBoundingClientRect().left,dy:bounds.top-stage.getBoundingClientRect().top};
    grip.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  grip.addEventListener('pointermove',event=>{
    if (toolbarDrag?.id!==event.pointerId) return;
    toolbarOffset={x:toolbarDrag.dx+event.clientX-toolbarDrag.x,y:toolbarDrag.dy+event.clientY-toolbarDrag.y};
    positionObjectToolbar();
  });
  grip.addEventListener('lostpointercapture',()=>{toolbarDrag=null;});
  grip.addEventListener('keydown',event=>{
    const directions={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]};
    const shift=directions[event.key];
    if (!shift) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds=toolbar.getBoundingClientRect();
    const stageBounds=stage.getBoundingClientRect();
    toolbarOffset={x:bounds.left-stageBounds.left+shift[0],y:bounds.top-stageBounds.top+shift[1]};
    positionObjectToolbar();
  });

  $('duplicate-object').addEventListener('click',()=>{
    const item=selectedObject();
    if (!item) return;
    const copy=structuredClone(item);
    copy.locked=false;
    if (copy.anchor) {
      copy.anchor.x=Math.min(1,copy.anchor.x+.025);
      copy.anchor.y=Math.min(1,copy.anchor.y+.025);
    } else if (isProfile(copy.type)) {
      const indexes=copy.points.map(point=>Math.round(timeLogical(nearestBar(point.time))));
      const offset=Math.max(...indexes)+2<data.length ? 2 : Math.min(...indexes)>=2 ? -2 : 0;
      copy.points.forEach((point,index)=>{point.time=data[indexes[index]+offset].time;});
    } else {
      copy.points.forEach(point=>{
        const original=coord(point);
        const shifted=pointAt(original.x+12,original.y+12);
        if (shifted) Object.assign(point,shifted);
      });
    }
    commitDrawing(copy);
  });
  $('front-object').addEventListener('click',()=>{
    const item=selectedObject();
    if (!item || selected===viewDrawings().length-1) return;
    record();
    viewDrawings().splice(selected,1);
    selected=viewDrawings().push(item)-1;
    $('object-more').open=false;
    persist();
    syncControls();
    schedule();
  });
  $('hide-object').addEventListener('click',()=>{
    const item=selectedObject();
    if (!item || !visibleOn(item)) return;
    record();
    const range=drawingTimeframeRange(item);
    if (range) range.excluded=[...(range.excluded ?? []),intervals[interval].count];
    else item.timeframes=(item.timeframes??Object.keys(intervals)).filter(tf=>tf!==interval);
    selected=null;
    persist();
    syncControls();
    schedule();
  });
}
