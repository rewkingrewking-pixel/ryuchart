'use strict';

function renderLineStyle(item,fields,field,setting) {
  const title=tools[item.type].label;
  const opts=item.settings;
  const appearance=drawingSettingsSection(fields,'Line');
  field(appearance,'ชื่อเส้น','text',item.name ?? '',value=>{
    item.name=value.trim();
    $('object-title').textContent=item.name || title;
  },{maxlength:60,placeholder:title});

  const color=document.createElement('div');
  color.className='object-row';
  const caption=document.createElement('span');
  caption.textContent='สีและความทึบ';
  color.append(caption,colorControl(title,opts.color,opts.colorOpacity?.color ?? 100,(hex,opacity)=>{
    opts.color=hex;
    opts.colorOpacity={...opts.colorOpacity,color:opacity};
    schedule();
  }));
  appearance.append(color);
  field(appearance,'Line width','number',opts.weight,value=>{opts.weight=value;},{required:'',min:1,max:6,step:1});
  field(appearance,'Line style','select',opts.dash,value=>{opts.dash=value;},{solid:'Solid',dash:'Dashed',dot:'Dotted'});
  field(appearance,'Overall opacity (%)','number',opts.opacity,value=>{opts.opacity=value;},{required:'',min:0,max:100,step:1});
  if (item.type==='vertical') {
    setting('extendPanes','Extend','checkbox');
    setting('timeLabel','Time label','checkbox');
    return;
  }
  for (const [key,label] of [['trendStart','Start cap'],['trendEnd','End cap']]) {
    field(appearance,label,'select',opts[key] ?? 'normal',value=>{opts[key]=value;},{normal:'Normal',arrow:'Arrow'});
  }
  renderDrawingExtend(fields,opts,field);
  setting('trendMiddle','Middle point','checkbox');
  setting('trendPriceLabels','Price labels','checkbox');

  const info=drawingSettingsSection(fields,'Statistics');
  field(info,'Stats','select',opts.trendStats,value=>{opts.trendStats=value;},{
    hidden:'Hidden',price:'Price change',time:'Bars and elapsed time',angle:'Angle',all:'All'
  });
  field(info,'Stats position','select',opts.trendStatsPosition,value=>{opts.trendStatsPosition=value;},{
    left:'Left',center:'Center',right:'Right'
  });
  field(info,'Always show stats','checkbox',opts.trendAlwaysStats,value=>{opts.trendAlwaysStats=value;});
}

const trendlineDefaults={
  trendStart:'normal',trendEnd:'normal',trendMiddle:false,trendPriceLabels:false,
  trendStats:'hidden',trendStatsPosition:'right',trendAlwaysStats:false
};

function trendlineStats(item,[a,b],mode) {
  const [start,end]=item.points;
  const change=end.price-start.price;
  const signed=value=>value>0?'+'+value:String(value);
  const values=[];
  if (mode==='price' || mode==='all') {
    const percent=start.price ? ' ('+signed(Number((100*change/start.price).toFixed(2)))+'%)' : '';
    const ticks=Math.round(change*10**assets[symbol].digits);
    values.push('Δ '+(change>0?'+':'')+priceText(change)+percent+' · '+signed(ticks)+' ticks');
  }
  if (mode==='time' || mode==='all') {
    let seconds=Math.round(Math.abs(end.time-start.time));
    const duration=[];
    for (const [unit,name] of [[86400,'d'],[3600,'h'],[60,'m'],[1,'s']]) {
      if (seconds>=unit) duration.push(Math.floor(seconds/unit)+name);
      seconds%=unit;
    }
    const bars=Math.abs(Math.round(timeLogical(end.time))-Math.round(timeLogical(start.time)));
    values.push(bars+' bars · '+(duration.join(' ') || '0s'));
  }
  if (mode==='angle' || mode==='all') {
    const [left,right]=a.x<=b.x?[a,b]:[b,a];
    values.push('Angle '+(Math.atan2(left.y-right.y,right.x-left.x)*180/Math.PI).toFixed(1)+'°');
  }
  return values;
}

function trendlineDecorations(item,coords,segment,opts,selected,size) {
  const [a,b]=coords;
  const length=Math.hypot(b.x-a.x,b.y-a.y);
  if (!length) return;
  ctx.save();
  ctx.setLineDash([]);
  for (const [kind,tip,other] of [[opts.trendStart,a,b],[opts.trendEnd,b,a]]) {
    if (kind!=='arrow' || tip.x<0 || tip.x>size.width || tip.y<0 || tip.y>size.height) continue;
    const dx=(other.x-tip.x)/length;
    const dy=(other.y-tip.y)/length;
    const arm=Math.min(length*.45,8+opts.weight);
    const base={x:tip.x+arm*dx,y:tip.y+arm*dy};
    ctx.beginPath();
    ctx.moveTo(base.x-arm*.5*dy,base.y+arm*.5*dx);
    ctx.lineTo(tip.x,tip.y);
    ctx.lineTo(base.x+arm*.5*dy,base.y-arm*.5*dx);
    ctx.stroke();
  }
  if (opts.trendMiddle) {
    ctx.fillStyle=objectColor(opts,'color');
    ctx.beginPath();
    ctx.arc((a.x+b.x)/2,(a.y+b.y)/2,3+opts.weight/2,0,Math.PI*2);
    ctx.fill();
  }
  ctx.restore();
  if (opts.trendStats==='hidden' || (!selected && !opts.trendAlwaysStats)) return;
  const rows=trendlineStats(item,coords,opts.trendStats);
  if (!rows.length) return;
  const fraction={left:.10,center:.5,right:.90}[opts.trendStatsPosition] ?? .9;
  // Prefer the drawn section and fall back to the visible extension.
  const [start,end]=clipAnnotationLine(...coords,size) ?? segment;
  const [left,right]=start.x<=end.x?[start,end]:[end,start];
  const anchor={x:left.x+(right.x-left.x)*fraction,y:left.y+(right.y-left.y)*fraction};

  ctx.save();
  ctx.font='11px system-ui';
  ctx.textBaseline='middle';
  const width=Math.min(size.width-8,Math.max(...rows.map(row=>ctx.measureText(row).width))+16);
  const height=rows.length*16+8;
  if (width<=16 || height>size.height) {ctx.restore();return;}
  const x=Math.max(4,Math.min(anchor.x-width/2,size.width-width-4));
  const top=anchor.y+10+height<=size.height ? anchor.y+10 : Math.max(0,anchor.y-height-10);
  ctx.fillStyle=chartSwatch('background').hex;
  ctx.strokeStyle=objectColor(opts,'color');
  ctx.lineWidth=1;
  ctx.beginPath();
  ctx.roundRect(x,top,width,height,5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle=chartSwatch('text').hex;
  ctx.textAlign='left';
  rows.forEach((row,i)=>ctx.fillText(row,x+8,top+12+16*i,width-16));
  ctx.restore();
}

function trendlinePriceLabels(item,opts) {
  return item.points.map(point=>({y:series.priceToCoordinate(point.price),price:priceText(point.price),color:opts.color}));
}

function paintTrendlinePrices(labels,plotOffset,size,stageWidth) {
  const left=assetScaleSide()==='left';
  const width=left ? plotOffset : stageWidth-plotOffset-size.width;
  if (!labels.length || width<20) return;
  const x=left ? 0 : stageWidth-width;
  const ordered=labels.filter(label=>Number.isFinite(label.y) && label.y>=0 && label.y<size.height)
    .sort((a,b)=>a.y-b.y);
  ctx.save();
  ctx.font='11px system-ui';
  ctx.textAlign=left?'right':'left';
  ctx.textBaseline='middle';
  let bottom=0;
  const shown=new Set();
  for (const label of ordered) {
    if (shown.has(label.price)) continue;
    const top=Math.max(bottom,Math.min(label.y-8,size.height-16));
    if (top+16>size.height) break;
    ctx.fillStyle=mixColor(label.color,'#121923',.65);
    ctx.fillRect(x,top,width,16);
    ctx.fillStyle='#fff';
    ctx.fillText(label.price,left?x+width-5:x+5,top+8,width-10);
    shown.add(label.price);
    bottom=top+17;
  }
  ctx.restore();
}
