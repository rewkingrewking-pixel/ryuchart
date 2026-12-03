'use strict';

const channelRatios=[-.25,0,.25,.5,.75,1,1.25];
const channelDefaults={weight:2,fillOpacity:19};

function channelPriceOffset([a,b,c]) {
  if (!c) return 0;
  if (a.time===c.time) return c.price-a.price;
  const start=timeLogical(a.time);
  const span=timeLogical(b.time)-start;
  return c.price-a.price-(span ? (b.price-a.price)*(timeLogical(c.time)-start)/span : 0);
}

function setChannelOffset(points,offset) {
  const {time,price}=points[0];
  points[2]={time,price:price+offset};
}

function channelCoords(points) {
  const a=coord(points[0]);
  const b=coord(points[1]);
  if (!points[2]) return [a,b];
  const otherY=series.priceToCoordinate(points[0].price+channelPriceOffset(points));
  return [a,b,{x:a.x,y:otherY}];
}

function channelLevelPoints([a,b,c],ratio) {
  const dy=(c.y-a.y)*ratio;
  return [{x:a.x,y:a.y+dy},{x:b.x,y:b.y+dy}];
}

function channelHandles(coords) {
  if (!coords[2]) return coords;
  const [a,b]=coords;
  const [c,d]=channelLevelPoints(coords,1);
  const middle=(from,to)=>({x:(from.x+to.x)/2,y:(from.y+to.y)/2});
  return [a,b,c,d,middle(a,b),middle(c,d)];
}

function resizeChannel(points,handle,dx,dy,pointer) {
  if (handle>=4 && !dy) return;
  const coords=channelCoords(points);
  const origin=channelHandles(coords)[handle];
  const offsetY=coords[2].y-coords[0].y;
  const corner=handle<4;
  const anchorIndex=handle%2;
  const moved=drawingPointAt(origin.x+(corner?dx:0),origin.y+dy,pointer,'channel');
  if (!moved) return;

  if (corner) {
    const point=points[anchorIndex];
    if (dx) point.time=moved.time;
    if (dy) {
      point.price=handle<2 ? moved.price
        : series.coordinateToPrice(series.priceToCoordinate(moved.price)-offsetY);
    }
  } else if (handle===4 && dy) {
    const shift=series.priceToCoordinate(moved.price)-origin.y;
    points.slice(0,2).forEach(point=>{
      point.price=series.coordinateToPrice(series.priceToCoordinate(point.price)+shift);
    });
  }
  // The other rail stays in place when the base rail's midpoint moves.
  const otherY=handle===4 ? coords[2].y : handle===5
    ? coords[2].y+series.priceToCoordinate(moved.price)-origin.y
    : series.priceToCoordinate(points[0].price)+offsetY;
  setChannelOffset(points,series.coordinateToPrice(otherY)-points[0].price);
}

function channelLevel(opts,ratio) {
  const border=ratio===0 || ratio===1;
  return {
    ratio,
    enabled:border || ratio===.5,
    color:opts.color,
    opacity:opts.colorOpacity?.color ?? 100,
    width:border ? opts.weight : 1,
    dash:ratio===.5 ? 'dash' : border ? opts.dash : 'solid',
    ...opts.channelLevels?.[ratio]
  };
}

function channelBounds([a,b,c],size,extend) {
  if (b.x===a.x) return null;
  const left=extend==='left' || extend==='both' ? 0 : Math.max(0,Math.min(a.x,b.x));
  const right=extend==='right' || extend==='both' ? size.width : Math.min(size.width,Math.max(a.x,b.x));
  if (right<=left) return null;
  const slope=(b.y-a.y)/(b.x-a.x);
  return {left,right,yAt:x=>a.y+(x-a.x)*slope,dy:c.y-a.y};
}

function paintChannel(coords,size,opts) {
  if (!coords[2]) {
    line(...coords);
    return;
  }
  const bounds=opts.showFill && channelBounds(coords,size,opts.extend);
  if (bounds) {
    const {left,right,yAt,dy}=bounds;
    const y1=yAt(left),y2=yAt(right);
    ctx.fillStyle=objectColor(opts,'fill',opts.fillOpacity/100);
    ctx.beginPath();
    ctx.moveTo(left,y1);
    ctx.lineTo(right,y2);
    ctx.lineTo(right,y2+dy);
    ctx.lineTo(left,y1+dy);
    ctx.closePath();
    ctx.fill();
  }
  for (const ratio of channelRatios) {
    const level=channelLevel(opts,ratio);
    if (!level.enabled || !level.opacity) continue;
    const segment=annotationSegment('channel',...channelLevelPoints(coords,level.ratio),size,opts.extend);
    if (!segment) continue;
    ctx.strokeStyle=alphaColor(level.color,level.opacity/100);
    ctx.lineWidth=level.width;
    ctx.setLineDash(drawingDash(level.dash));
    line(...segment);
  }
}

function hitChannel(coords,size,opts,x,y) {
  if (!coords[2]) return false;
  const bounds=opts.showFill && opts.fillOpacity && channelBounds(coords,size,opts.extend);
  if (bounds && x>=bounds.left && x<=bounds.right) {
    const offset=y-bounds.yAt(x);
    if (offset>=Math.min(0,bounds.dy) && offset<=Math.max(0,bounds.dy)) return true;
  }
  return channelRatios.some(ratio=>{
    const level=channelLevel(opts,ratio);
    if (!level.enabled || !level.opacity) return false;
    const segment=annotationSegment('channel',...channelLevelPoints(coords,level.ratio),size,opts.extend);
    return segment && distanceToSegment(x,y,...segment)<7;
  });
}

function channelTextSegment(coords,size,opts,vertical) {
  if (!coords[2]) return null;
  const otherAbove=coords[2].y<coords[0].y;
  const ratio=vertical==='inside' ? .5 : Number((vertical==='top')===otherAbove);
  return annotationSegment('channel',...channelLevelPoints(coords,ratio),size,opts.extend);
}

function renderChannelStyle(item,fields,field) {
  const opts=item.settings;
  field(fields,'ชื่อช่อง','text',item.name ?? '',value=>{
    item.name=value.trim();
    $('object-title').textContent=item.name || tools.channel.label;
  },{maxlength:60,placeholder:tools.channel.label});
  const levels=drawingSettingsSection(fields,'ระดับเส้น');

  for (const ratio of channelRatios) {
    const border=ratio===0 || ratio===1;
    const level=channelLevel(opts,ratio);
    const save=()=>{
      opts.channelLevels={...opts.channelLevels,[ratio]:{...level}};
      schedule();
    };
    const row=document.createElement('div');
    row.className=border ? 'channel-level channel-border' : 'channel-level';
    const controls=document.createElement('fieldset');
    controls.className='channel-level-fields';
    controls.disabled=!level.enabled;
    if (border) {
      const edge=document.createElement('span');
      edge.className='channel-boundary';
      edge.textContent=String(ratio);
      edge.title='ขอบของช่อง';
      row.append(edge);
    } else {
      field(row,'แสดงระดับ '+ratio,'checkbox',level.enabled,value=>{
        level.enabled=value;
        controls.disabled=!value;
        save();
      });
      field(controls,'อัตราส่วน '+ratio,'number',level.ratio,value=>{
        level.ratio=value;
        save();
      },{required:'',step:'any',min:-20,max:20});
    }
    const style=field(controls,'รูปแบบเส้น '+ratio,'select',level.dash,value=>{
      level.dash=value;
      save();
    },{solid:'Solid',dash:'Dashed',dot:'Dotted'});
    style.title='รูปแบบเส้น '+ratio;
    const width=field(controls,'ความหนาเส้น '+ratio,'number',level.width,value=>{
      level.width=value;
      save();
    },{required:'',step:1,min:1,max:6});
    width.title='ความหนาเส้น '+ratio;
    controls.prepend(colorControl('ระดับ '+ratio,level.color,level.opacity,(hex,opacity)=>{
      level.color=hex;
      level.opacity=opacity;
      save();
    }));
    row.append(controls);
    levels.append(row);
  }

  renderDrawingExtend(fields,opts,field);
  const fill=drawingSettingsSection(fields,'Background');
  const controls=document.createElement('fieldset');
  controls.className='rectangle-style-fields';
  controls.disabled=!opts.showFill;
  field(fill,'แสดง Background','checkbox',opts.showFill,value=>{
    opts.showFill=value;
    controls.disabled=!value;
  });
  const row=document.createElement('div');
  row.className='object-row';
  const label=document.createElement('span');
  label.textContent='สีและความทึบ';
  row.append(label,colorControl('Background',opts.fill,Math.round(opts.fillOpacity*(opts.colorOpacity?.fill ?? 100)/100),(hex,opacity)=>{
    opts.fill=hex;
    opts.fillOpacity=opacity;
    opts.colorOpacity={...opts.colorOpacity,fill:100};
    schedule();
  }));
  controls.append(row);
  fill.append(controls);
  field(fields,'Overall opacity (%)','number',opts.opacity,value=>{opts.opacity=value;},
    {min:0,max:100,step:1,required:''});
}

function renderChannelCoordinates(item,fields,field) {
  const points=item.points;
  let offset=channelPriceOffset(points);
  renderDrawingCoordinates(points.slice(0,2),fields,field,()=>setChannelOffset(points,offset));
  field(fields,'Price offset','number',Number(offset.toFixed(assets[symbol].digits+3)),
    value=>{offset=value;setChannelOffset(points,offset);},{required:'',min:-1e12,max:1e12,step:'any'});
}
