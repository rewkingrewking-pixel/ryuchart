'use strict';

// A handle can update either anchor's time, either anchor's price, or both.
const rectangleHandleAxes = [[0,0],[1,1],[1,0],[0,1],[null,0],[1,null],[null,1],[0,null]];
const drawingTimeframeUnits = {s:'Seconds',m:'Minutes',h:'Hours',D:'Days',W:'Weeks',M:'Months'};

function rectangleHandles([a,b]) {
  const xs=[a.x,b.x,(a.x+b.x)/2];
  const ys=[a.y,b.y,(a.y+b.y)/2];
  return rectangleHandleAxes.map(([time,price])=>({x:xs[time ?? 2],y:ys[price ?? 2]}));
}

function nearestDrawingHandle(handles,x,y) {
  let index=-1;
  let closest=11;
  handles.forEach((point,i)=>{
    const distance=Math.hypot(point.x-x,point.y-y);
    if (distance<closest) {
      closest=distance;
      index=i;
    }
  });
  return index;
}

function resizeRectangle(points,handle,dx,dy,pointer) {
  const [time,price]=rectangleHandleAxes[handle];
  const origin=rectangleHandles(points.map(coord))[handle];
  const corner=time!==null && price!==null;
  const anchor=corner ? {time:points[1-time].time,price:points[1-price].price} : null;
  const moved=drawingPointAt(origin.x+dx,origin.y+dy,pointer,'rectangle',anchor);
  if (!moved) return;
  if (time!==null && (dx || (corner && pointer.shiftKey && dy))) points[time].time=moved.time;
  if (price!==null && (dy || (corner && pointer.shiftKey && dx))) points[price].price=moved.price;
}

function drawingTimeframeRange(item,tf=interval) {
  if (!['rectangle','trend','channel','fib','highlighter','vertical','circle','note'].includes(item.type)) return undefined;
  return item.settings?.[item.type+'Visibility']?.[intervals[tf]?.unit];
}

function revealDrawingTimeframe(item) {
  const range=drawingTimeframeRange(item);
  if (!range) return false;
  const count=intervals[interval].count;
  range.enabled=true;
  range.min=Math.min(range.min,count);
  range.max=Math.max(range.max,count);
  if (range.excluded) range.excluded=range.excluded.filter(value=>value!==count);
  return true;
}

function drawingSettingsSection(fields,title) {
  const section=document.createElement('fieldset');
  section.className='rectangle-section';
  const legend=document.createElement('legend');
  legend.textContent=title;
  section.append(legend);
  fields.append(section);
  return section;
}

function renderDrawingExtend(fields,opts,field) {
  const directions={none:'ไม่ต่อขอบ',left:'ต่อด้านซ้าย',right:'ต่อด้านขวา',both:'ต่อทั้งสองด้าน'};
  const extend=document.createElement('details');
  extend.className='rectangle-extend';
  const summary=document.createElement('summary');
  const extendStatus=()=>{summary.textContent='Extend · '+directions[opts.extend ?? 'none'];};
  extendStatus();
  extend.append(summary);
  fields.append(extend);
  const left=field(extend,'Extend left','checkbox',['left','both'].includes(opts.extend),saveExtend);
  const right=field(extend,'Extend right','checkbox',['right','both'].includes(opts.extend),saveExtend);

  function saveExtend() {
    opts.extend=left.checked ? (right.checked?'both':'left') : right.checked?'right':'none';
    extendStatus();
  }
}

function renderShapeStyle(fields,opts,field,circle) {
  if (!circle) renderDrawingExtend(fields,opts,field);
  for (const [title,toggleKey,colorKey,widthKey,dashKey] of [
    ['Border',circle?null:'showBorder','color','weight','dash'],
    ['Middle line','showMidline','midColor','midWeight','midDash'],
    ['Background',circle?'circleBackground':'showFill','fill',null,null]
  ]) {
    if (circle && toggleKey==='showMidline') continue;
    const section=drawingSettingsSection(fields,title);
    const controls=document.createElement('fieldset');
    controls.className='rectangle-style-fields';
    if (toggleKey) {
      controls.disabled=!opts[toggleKey];
      field(section,circle?title:'แสดง '+title,'checkbox',!!opts[toggleKey],value=>{
        opts[toggleKey]=value;
        controls.disabled=!value;
      });
    }
    const row=document.createElement('div');
    row.className='object-row';
    const label=document.createElement('span');
    label.textContent='สีและความทึบ';
    const savedOpacity=opts.colorOpacity?.[colorKey] ?? 100;
    const opacity=colorKey==='fill' ? Math.round(savedOpacity*opts.fillOpacity/100) : savedOpacity;
    row.append(label,colorControl(title,opts[colorKey],opacity,(color,alpha)=>{
      opts[colorKey]=color;
      if (colorKey==='fill') {
        opts.fillOpacity=alpha;
        opts.colorOpacity={...opts.colorOpacity,fill:100};
      }
      else opts.colorOpacity={...opts.colorOpacity,[colorKey]:alpha};
      schedule();
    }));
    controls.append(row);
    if (widthKey) {
      field(controls,title+' width','number',opts[widthKey],value=>{opts[widthKey]=value;},{min:1,max:6,step:1,required:''});
      field(controls,title+' style','select',opts[dashKey],value=>{opts[dashKey]=value;},
        {solid:'Solid',dash:'Dashed',dot:'Dotted'});
    }
    section.append(controls);
  }
  field(fields,'Overall opacity (%)','number',opts.opacity,value=>{opts.opacity=value;},
    {min:0,max:100,step:1,required:''});
}

function renderDrawingCoordinates(points,fields,field,onChange=()=>{}) {
  const note=document.createElement('p');
  note.className='object-note';
  note.textContent='Bar index เริ่มที่ 0 จากแท่งแรกที่โหลด พิกัดจะบันทึกเป็นเวลาเมื่อเปลี่ยน TF หรือโหลดแท่งเพิ่ม';
  fields.append(note);
  points.forEach((point,index)=>{
    const title='Point '+(index+1);
    const section=drawingSettingsSection(fields,title);
    section.classList.add('rectangle-coordinates');
    field(section,title+' price','number',Number(point.price.toFixed(assets[symbol].digits+3)),
      value=>{point.price=value;onChange();},{min:0,max:1e12,step:'any',required:''});
    field(section,title+' bar index','number',Math.round(timeLogical(point.time)),value=>{
      point.time=logicalTime(value);
      onChange();
    },{min:-100000,max:data.length+100000,step:1,required:''});
  });
}

function renderDrawingTimeframeVisibility(item,fields,field) {
  const opts=item.settings;
  const visibilityKey=item.type+'Visibility';
  const section=drawingSettingsSection(fields,'ช่วงกรอบเวลา');
  if (item.timeframes) {
    const note=document.createElement('p');
    note.className='object-note';
    note.textContent='ช่วงที่แก้จะแทนการเลือก TF เดิมของหน่วยนั้น';
    section.append(note);
  }
  const includeChartModes=['vertical','circle','note'].includes(item.type);
  function modeToggle(key,name) {
    field(section,name,'checkbox',opts[visibilityKey]?.[key]?.enabled ?? true,enabled=>{
      opts[visibilityKey]={...opts[visibilityKey],[key]:{enabled}};
    });
  }
  if (includeChartModes) modeToggle('ticks','Ticks');
  for (const [unit,name] of Object.entries(drawingTimeframeUnits)) {
    const populated=item.timeframes?.filter(tf=>intervals[tf]?.unit===unit).map(tf=>intervals[tf].count);
    const defaultCap=includeChartModes ? ({m:59,D:366}[unit] ?? periodUnits[unit].max) : periodUnits[unit].max;
    const cap=Math.max(defaultCap,opts[visibilityKey]?.[unit]?.max ?? 0,...(populated ?? []));
    const range={...opts[visibilityKey]?.[unit] ?? {
      enabled:!populated || populated.length>0,
      min:populated?.length ? Math.min(...populated) : 1,
      max:populated?.length ? Math.max(...populated) : cap
    }};
    const row=document.createElement('div');
    row.className='rectangle-range';
    section.append(row);
    const toggle=field(row,name,'checkbox',range.enabled,value=>{range.enabled=value;apply();});
    const from=field(row,name+' from','number',range.min,value=>{range.min=value;apply();},
      {min:1,max:cap,step:1,required:''});
    const track=document.createElement('div');
    track.className='rectangle-range-track';
    const sliders=['min','max'].map((key,index)=>{
      const slider=document.createElement('input');
      slider.type='range';
      slider.min=1;
      slider.max=cap;
      slider.setAttribute('aria-label',name+(index?' upper slider':' lower slider'));
      slider.addEventListener('input',()=>{
        range[key]=index ? Math.max(range.min,slider.valueAsNumber) : Math.min(range.max,slider.valueAsNumber);
        apply();
      });
      return slider;
    });
    track.append(...sliders);
    row.append(track);
    const to=field(row,name+' to','number',range.max,value=>{range.max=value;apply();},
      {min:1,max:cap,step:1,required:''});

    function sync() {
      from.value=sliders[0].value=range.min;
      to.value=sliders[1].value=range.max;
      from.max=range.max;
      to.min=range.min;
      from.disabled=to.disabled=sliders[0].disabled=sliders[1].disabled=!range.enabled;
      track.style.setProperty('--lower',100*(range.min-1)/(cap-1)+'%');
      track.style.setProperty('--upper',100*(range.max-1)/(cap-1)+'%');
    }
    function apply() {
      opts[visibilityKey]={...opts[visibilityKey],[unit]:{...range}};
      sync();
      schedule();
    }
    sync();
  }
  if (includeChartModes) modeToggle('ranges','Ranges');
  field(fields,'ล็อกตำแหน่ง','checkbox',!!item.locked,value=>{item.locked=value;});
}
