'use strict';

const fibLevelPresets = [
  [0,'#787b86'],[.236,'#f22c43'],[.382,'#ff9800'],[.5,'#45a84e'],[.618,'#009988'],[.786,'#00b8cf'],
  [1,'#787b86'],[1.618,'#2a62ff'],[2.618,'#f22c43'],[3.618,'#a22cb0'],[4.236,'#ed195a'],[1.272,'#ff9800'],
  [1.414,'#f22c43'],[2.272,'#ff9800'],[2.414,'#45a84e'],[2,'#009988'],[3,'#00b8cf'],[3.272,'#787b86'],
  [3.414,'#2a62ff'],[4,'#f22c43'],[4.272,'#a22cb0'],[4.414,'#ed195a'],[4.618,'#ff9800'],[4.764,'#009988']
];
const fibStyleDefaults = {
  fibTrend:false,fibTrendColor:'#787b86',fibTrendDash:'dash',fibOneColor:false,fibBackground:0,
  fibReverse:false,fibPrices:false,fibShowLevels:true,fibLabelFormat:'values',fibLabelX:'left',fibLabelY:'middle',
  fibShowText:true,fibTextX:'center',fibTextY:'middle',fibFontSize:12,fibLog:false
};

function fibRows(enabled) {
  const presets = new Set(fibLevelPresets.map(([value])=>value));
  return [...fibLevelPresets,...enabled.filter(value=>!presets.has(value)).map(value=>[value,'#787b86'])]
    .map(([value,color])=>({value,color,enabled:enabled.includes(value),opacity:100,text:''}));
}

function freshFibSettings() {
  return {
    fibRows:fibRows(fibLevelPresets.slice(0,11).map(([value])=>value)),
    weight:2,fibTrend:true,fibTrendWeight:2,fibBackground:20,fibPrices:true,fibLabelX:'outsideLeft'
  };
}

function fibOptions(opts) {
  const legacy = Array.isArray(opts.fibRows) ? {} : {
    fibRows:fibRows(opts.fibLevels),fibOneColor:true,fibLabelX:'outside',fibLabelY:'top',
    fibPrices:opts.label,fibShowLevels:opts.label
  };
  return {
    ...fibStyleDefaults,...legacy,...opts,
    fibTrendWeight:opts.fibTrendWeight ?? opts.weight,
    fibBackgroundEnabled:opts.fibBackgroundEnabled ?? (opts.fibBackground>0)
  };
}

function fibLevelPrice(points,value,reverse,logarithmic) {
  const [zero,one] = (reverse ? points : [points[1],points[0]]).map(point=>point.price);
  if (value===0) return zero;
  if (value===1) return one;
  if (logarithmic && zero>0 && one>0) return Math.exp(Math.log(zero)+(Math.log(one)-Math.log(zero))*value);
  return zero+(one-zero)*value;
}

function retracementGeometry(item,a,b,opts,width) {
  const anchorLeft = Math.min(a.x,b.x), anchorRight = Math.max(a.x,b.x);
  const left = ['left','both'].includes(opts.extend) ? 0 : anchorLeft;
  const right = ['right','both'].includes(opts.extend) ? width : anchorRight;
  if (![left,right].every(Number.isFinite) || right<0 || left>width || left>right) return null;
  const levels = opts.fibRows.filter(row=>row.enabled).flatMap(row=>{
    const price = fibLevelPrice(item.points,row.value,opts.fibReverse,opts.fibLog && chartValue('logScale'));
    if (!Number.isFinite(price)) return [];
    const y = series.priceToCoordinate(price);
    return Number.isFinite(y) ? [{...row,price,y}] : [];
  }).sort((first,second)=>first.y-second.y);
  return {left:Math.max(left,0),right:Math.min(right,width),levels};
}

function drawFibRetracement(item,a,b,opts,{width,height}) {
  const geometry = retracementGeometry(item,a,b,opts,width);
  if (!geometry) return;
  const {left,right,levels} = geometry;
  const color = (level,opacity=1)=>opts.fibOneColor ? objectColor(opts,'color',opacity) : alphaColor(level.color,level.opacity*opacity/100);
  if (opts.fibBackgroundEnabled && opts.fibBackground>0) {
    for (let i=1;i<levels.length;i++) {
      const y1=Math.max(0,levels[i-1].y), y2=Math.min(height,levels[i].y);
      if (y2<=y1) continue;
      ctx.fillStyle=color(levels[i-1],opts.fibBackground/100);
      ctx.fillRect(left,y1,right-left,y2-y1);
    }
  }
  if (opts.fibTrend) {
    ctx.strokeStyle=objectColor(opts,'fibTrendColor');
    ctx.lineWidth=opts.fibTrendWeight;
    ctx.setLineDash(drawingDash(opts.fibTrendDash));
    line(a,b);
  }
  ctx.lineWidth=opts.weight;
  ctx.setLineDash(drawingDash(opts.dash));
  ctx.font=opts.fibFontSize+'px system-ui';
  ctx.textAlign='left';
  for (const level of levels) {
    const {value,price,y,text} = level;
    if (y<0 || y>height) continue;
    const ratio=opts.fibLabelFormat==='percent' ? Number((value*100).toFixed(8))+'%' : String(value);
    const priceLabel=opts.fibPrices ? priceText(price) : '';
    const stats=opts.fibShowLevels ? ratio+(priceLabel ? ' ('+priceLabel+')' : '') : priceLabel;
    const labels = [];
    if (stats) labels.push(fibLabelLayout(stats,opts.fibLabelX,opts.fibLabelY,left,right,width));
    if (opts.fibShowText && text.trim()) labels.push(fibLabelLayout(text,opts.fibTextX,opts.fibTextY,left,right,width));

    ctx.strokeStyle=color(level);
    const gapPadding = Math.max(3,ctx.lineWidth/2+1);
    drawFibLevelLine(left,right,y,labels,gapPadding);
    ctx.fillStyle=color(level);
    const verticalGap = Math.max(4,ctx.lineWidth/2+2);
    for (const label of labels) {
      ctx.textBaseline={top:'bottom',middle:'middle',bottom:'top'}[label.vertical];
      const offset={top:-verticalGap,middle:0,bottom:verticalGap}[label.vertical];
      ctx.fillText(label.text,label.x,y+offset,label.width);
    }
  }
}

function fibLabelLayout(text,side,vertical,left,right,width) {
  const textWidth = Math.min(ctx.measureText(text).width,width-4);
  const outsideLeft=left-textWidth-6;
  const x = {
    left:left+5,center:(left+right-textWidth)/2,right:right-textWidth-5,outside:right+6,
    outsideLeft:outsideLeft>=2 ? outsideLeft : left+5
  }[side];
  return {text,x:Math.max(2,Math.min(x,width-textWidth-2)),width:textWidth,vertical};
}

function drawFibLevelLine(left,right,y,labels,padding) {
  const gaps = labels.filter(label=>label.vertical==='middle').sort((first,second)=>first.x-second.x);
  const dashOffset = ctx.lineDashOffset;
  let start = left;
  for (const label of gaps) {
    const end = Math.min(right,label.x-padding);
    if (end>start) {
      ctx.lineDashOffset=dashOffset+(start-left);
      line({x:start,y},{x:end,y});
    }
    start=Math.max(start,label.x+label.width+padding);
    if (start>=right) break;
  }
  if (start<right) {
    ctx.lineDashOffset=dashOffset+(start-left);
    line({x:start,y},{x:right,y});
  }
  ctx.lineDashOffset=dashOffset;
}

function hitFibRetracement(item,a,b,opts,x,y,width) {
  const geometry = retracementGeometry(item,a,b,opts,width);
  if (!geometry || x<geometry.left-5 || x>geometry.right+5) return false;
  const {levels} = geometry;
  if (levels.some(level=>Math.abs(level.y-y)<7)) return true;
  return opts.fibBackgroundEnabled && opts.fibBackground>0 && y>=levels[0]?.y && y<=levels.at(-1)?.y;
}

const fibLineStyles = {solid:'Solid',dash:'Dashed',dot:'Dotted'};
const fibHorizontal = {left:'Left',center:'Center',right:'Right'};
const fibVertical = {top:'Top',middle:'Middle',bottom:'Bottom'};

function renderFibStyle(item,fields,field) {
  const opts=item.settings;
  field(fields,'ชื่อ Fibonacci','text',item.name ?? '',value=>{
    item.name=value.trim();
    $('object-title').textContent=item.name || 'Fib Retracement';
  },{maxlength:60,placeholder:'Fib Retracement'});

  function row(title,key,value=false,onToggle) {
    const container = document.createElement('div');
    container.className='fib-option';
    const heading = document.createElement(key ? 'label' : 'span');
    heading.className='fib-option-title';
    if (key) {
      const toggle = document.createElement('input');
      toggle.type='checkbox';
      toggle.checked=value;
      toggle.addEventListener('input',()=>{
        opts[key]=toggle.checked;
        onToggle?.(toggle.checked);
        schedule();
      });
      heading.append(toggle);
    }
    heading.append(document.createTextNode(title));
    const actions = document.createElement('div');
    actions.className='fib-option-actions';
    container.append(heading,actions);
    fields.append(container);
    return actions;
  }
  const select = (parent,key,title,choices)=>field(parent,title,'select',opts[key],value=>{opts[key]=value;},choices);
  const swatch = (key,title)=>colorControl(title,opts[key],opts.colorOpacity?.[key] ?? 100,(hex,opacity)=>{
    opts[key]=hex;
    opts.colorOpacity={...opts.colorOpacity,[key]:opacity};
    schedule();
  });

  const widths=Object.fromEntries([1,2,3,4,5,6].map(n=>[n,n+' px']));
  const trend = row('Trend line','fibTrend',opts.fibTrend);
  trend.append(swatch('fibTrendColor','Trend line color'));
  field(trend,'Trend line width','select',opts.fibTrendWeight,value=>{opts.fibTrendWeight=Number(value);},widths);
  select(trend,'fibTrendDash','Trend line style',fibLineStyles);
  const lines = row('Levels line');
  field(lines,'Levels line width','select',opts.weight,value=>{opts.weight=Number(value);},widths);
  select(lines,'dash','Levels line style',fibLineStyles);
  renderDrawingExtend(fields,opts,field);

  const grid = document.createElement('div');
  grid.className='fib-level-grid';
  grid.setAttribute('role','group');
  grid.setAttribute('aria-label','Fibonacci levels');
  fields.append(grid);

  const oneColor = row('Use one color','fibOneColor',opts.fibOneColor);
  oneColor.append(swatch('color','Shared level color'));
  const background = row('Background','fibBackgroundEnabled',opts.fibBackgroundEnabled,enabled=>{
    opacity.disabled=!enabled;
    if (enabled && !opts.fibBackground) {
      opts.fibBackground=20;
      opacity.value=20;
      opacity.setAttribute('aria-valuetext','20%');
    }
  });
  const opacity = field(background,'Background opacity','range',opts.fibBackground,value=>{
    opts.fibBackground=Number(value);
    opacity.setAttribute('aria-valuetext',value+'%');
  },{min:0,max:100,step:1});
  opacity.setAttribute('aria-valuetext',opacity.value+'%');
  opacity.disabled=!opts.fibBackgroundEnabled;
  row('Reverse','fibReverse',opts.fibReverse);
  row('Prices','fibPrices',opts.fibPrices);
  select(row('Levels','fibShowLevels',opts.fibShowLevels),'fibLabelFormat','Level format',{values:'Values',percent:'Percent'});
  const labels = row('Labels');
  select(labels,'fibLabelX','Label horizontal position',{outsideLeft:'Left out',...fibHorizontal,left:'Left in',right:'Right in',outside:'Right out'});
  select(labels,'fibLabelY','Label vertical position',fibVertical);
  const text = row('Text','fibShowText',opts.fibShowText);
  select(text,'fibTextX','Text horizontal position',fibHorizontal);
  select(text,'fibTextY','Text vertical position',fibVertical);
  const textRow = row('Level text');
  textRow.classList.add('fib-text-actions');
  const selectedLevel = document.createElement('select');
  selectedLevel.setAttribute('aria-label','Level for custom text');
  const textInput = field(textRow,'Custom level text','text',opts.fibRows[0].text,value=>{
    opts.fibRows[Number(selectedLevel.value)].text=value;
  },{maxlength:80,placeholder:'Text on chart'});
  textRow.prepend(selectedLevel);
  selectedLevel.addEventListener('input',()=>{textInput.value=opts.fibRows[Number(selectedLevel.value)].text;});

  opts.fibRows.forEach((level,index)=>{
    const entry = document.createElement('div');
    entry.className='fib-level';
    const id = 'Level '+(index+1);
    const marker = document.createElement('option');
    marker.value=String(index);
    marker.textContent=level.value;
    selectedLevel.append(marker);
    field(entry,id+' visibility','checkbox',level.enabled,value=>{
      level.enabled=value;
      valueInput.disabled=colorButton.disabled=!value;
    });
    const valueInput=field(entry,id+' value','number',level.value,value=>{
      level.value=value;
      marker.textContent=value;
    },{required:'',min:-20,max:20,step:'any'});
    const color=colorControl(id+' color',level.color,level.opacity,(hex,alpha)=>{
      level.color=hex;
      level.opacity=alpha;
      schedule();
    });
    const colorButton=color.querySelector('button');
    valueInput.disabled=colorButton.disabled=!level.enabled;
    entry.append(color);
    grid.append(entry);
  });
  selectedLevel.value='0';

  field(row('Font size'),'Font size','select',opts.fibFontSize,value=>{opts.fibFontSize=Number(value);},
    Object.fromEntries([8,10,11,12,14,16,18,20,24,28,32].map(n=>[n,String(n)])));
  const log = field(fields,'Fib levels based on log scale','checkbox',opts.fibLog,value=>{opts.fibLog=value;});
  log.disabled=!chartValue('logScale');
  if (log.disabled) log.parentElement?.setAttribute('title','เปิด Logarithmic ในการตั้งค่าแกนราคาก่อน');
}
