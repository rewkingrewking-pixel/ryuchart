'use strict';

const positionDefaults = {
  positionAccountSize:1000,
  positionRiskMode:'percent',
  positionRiskPercent:1,
  positionRiskAmount:10,
  positionPointValue:1,
  positionQtyStep:.01,
  positionLotSize:1,
  positionLeverage:10000,
  positionQtyPrecision:'default',
  positionCurrency:'default',
  positionTextColor:'#ffffff',
  positionTextSize:'12',
  positionPriceLabels:true,
  positionCompact:false,
  color:'#667891',
  rewardColor:'#197a72',
  riskColor:'#bc5361',
  fillOpacity:19
};

function isPositionTool(type) {
  return type==='long' || type==='short';
}

function positionTarget([entry,stop,target]) {
  return target ?? {time:stop.time,price:3*entry.price-2*stop.price};
}

function positionMetrics(type,points,settings,latestPrice) {
  const direction=type==='long' ? 1 : -1;
  const entry=points[0].price;
  const stop=points[1].price;
  const target=positionTarget(points).price;
  const risk=(entry-stop)*direction;
  const reward=(target-entry)*direction;
  if (entry<=0 || stop<=0 || target<=0 || !Number.isFinite(risk) || !Number.isFinite(reward) || risk<=0 || reward<=0) return null;

  const account=settings.positionAccountSize;
  const riskBudget=settings.positionRiskMode==='amount' ? settings.positionRiskAmount : account*settings.positionRiskPercent/100;
  const pointValue=settings.positionPointValue;
  const step=settings.positionQtyStep;
  const steps=riskBudget/(risk*pointValue*step);
  const lotSize=settings.positionLotSize ?? 1;
  const leverage=settings.positionLeverage ?? 10000;
  // Existing drawings can keep their original quantity step. New sizing uses lots with display-only precision.
  const legacy=settings.positionSizing!=='lots';
  const quantity=legacy ? Math.floor(steps*(1+Number.EPSILON))*step
    : Math.min(riskBudget/risk,Math.abs(account*leverage/entry))/(pointValue*lotSize);
  const exposure=quantity*pointValue*(legacy ? 1 : lotSize);
  return {
    entry, risk, reward, ratio:reward/risk, quantity,
    stopAmount:account-risk*exposure,
    targetAmount:account+reward*exposure,
    pnl:Number.isFinite(latestPrice) ? (latestPrice-entry)*direction*exposure : null
  };
}

const positionAmountFormat = new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const positionTickFormat = new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const positionStats = {distance:'Price offset',percent:'Percent offset',ticks:'Ticks',amount:'Account after exit',pnl:'PnL',qty:'Quantity',ratio:'Risk/reward'};
const positionVisibilityUnits = {s:'Seconds',m:'Minutes',h:'Hours',D:'Days',W:'Weeks',M:'Months'};

function positionFormatQuantity(quantity,precision) {
  const digits=Number(precision==='default' ? 0 : precision) || 0;
  return quantity.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits});
}

function positionLabelRows(metrics,tickSize,digits,opts={},result) {
  const stats=opts.positionStats ?? {};
  function enabled(key) {return stats[key]!==false;}
  function distanceLabel(type,distance,amount) {
    const pieces=[];
    if (enabled('distance')) pieces.push(distance.toFixed(digits));
    if (enabled('percent')) pieces.push('('+(100*distance/Math.abs(metrics.entry)).toFixed(3)+'%)');
    if (enabled('ticks')) pieces.push(positionTickFormat.format(distance/tickSize)+' ticks');
    const lines=pieces.length ? [type+' · '+pieces.join('  ')] : [];
    if (enabled('amount')) {
      const value=positionAmountFormat.format(amount);
      const currency=opts.positionCurrency && opts.positionCurrency!=='default'?' '+opts.positionCurrency:'';
      lines.push((lines.length?'':type+' · ')+'Amount: '+value+currency);
    }
    return lines;
  }
  const pnl=result ? result.pnl : metrics.pnl;
  const middle=[];
  if (enabled('pnl')) middle.push((result?.closed?'Closed PnL':'Open PnL')+': '+(pnl===null?'—':positionAmountFormat.format(pnl || 0)));
  if (enabled('qty')) middle.push('Qty: '+positionFormatQuantity(metrics.quantity,opts.positionSizing==='lots' || opts.positionQtyPrecision!=='default' ? opts.positionQtyPrecision : '2'));
  const entry=middle.length ? [middle.join('  ·  ')] : [];
  if (enabled('ratio')) entry.push('R/R '+metrics.ratio.toFixed(2).replace(/0$/,'').replace(/\.$/,''));
  return {
    target:distanceLabel('Target',metrics.reward,metrics.targetAmount),
    entry,
    stop:distanceLabel('Stop',metrics.risk,metrics.stopAmount)
  };
}

function positionResult(item) {
  const [entry,stop]=item.points;
  const target=positionTarget(item.points);
  const direction=item.type==='long'?1:-1;
  const from=Math.min(entry.time,stop.time);
  const to=Math.max(entry.time,stop.time);
  const nearest=Math.floor(timeLogical(from));
  const end=Math.min(data.length-1,Math.floor(timeLogical(to)));
  let activated=false;
  for (let i=Math.max(0,nearest);i<=end;i++) {
    const bar=data[i];
    activated ||= bar.low<=entry.price && entry.price<=bar.high;
    if (!activated) continue;
    const stopped=direction===1 ? bar.low<=stop.price : bar.high>=stop.price;
    const reached=direction===1 ? bar.high>=target.price : bar.low<=target.price;
    // On a candle spanning both exit levels, assume the stop first.
    if (stopped || reached) return {closed:true,pnl:((stopped?stop:target).price-entry.price)*direction};
  }
  const mark=data[Math.max(0,end)]?.close;
  return {closed:false,pnl:mark==null?null:(mark-entry.price)*direction};
}

function paintPositionLabels(item,{entry,stop,target},opts,{width,height}) {
  const left=Math.min(entry.x,stop.x);
  const right=Math.max(entry.x,stop.x);
  if (right<0 || left>width || width<56 || height<24) return;
  const metrics=positionMetrics(item.type,item.points,opts,data.at(-1)?.close);
  if (!metrics) return;
  const digits=assets[symbol].digits;
  const result=positionResult(item);
  const rows=positionLabelRows(metrics,10**-digits,digits,opts,result);
  const center=(Math.max(0,left)+Math.min(width,right))/2;
  const fontSize=Number(opts.positionTextSize) || 12;
  const lineHeight=fontSize+3;
  const margin=4;
  const gap=5;
  const maxWidth=width-2*margin;
  ctx.save();
  ctx.font=fontSize+'px Inter, system-ui, sans-serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';

  const labels=[
    {y:target.y,above:target.y<entry.y,lines:rows.target,color:mixColor(opts.rewardColor,'#121923',.55)},
    {y:entry.y,above:item.type==='long',stacked:!opts.positionCompact,lines:rows.entry,color:result.pnl<0?'#922f47':'#264963'},
    {y:stop.y,above:stop.y<entry.y,lines:rows.stop,color:mixColor(opts.riskColor,'#121923',.55)}
  ].filter(label=>label.lines.length && (!opts.positionCompact || label.y===entry.y) && label.y>=0 && label.y<=height).sort((a,b)=>a.y-b.y);

  const layout=labels.map(label=>{
    let lines=label.lines;
    const joined=lines.join(', ');
    if (!label.stacked && ctx.measureText(joined).width<=maxWidth-12) lines=[joined];
    const boxHeight=lines.length*lineHeight+8;
    const boxWidth=Math.min(maxWidth,Math.max(...lines.map(line=>ctx.measureText(line).width))+12);
    const x=Math.max(margin,Math.min(center-boxWidth/2,width-margin-boxWidth));
    const ideal=label.y+(label.above?-boxHeight-gap:gap);
    return {...label,lines,boxHeight,boxWidth,x,ideal};
  });
  // Keep the three labels readable when the position spans only a few pixels.
  let nextY=margin;
  for (const label of layout) {
    label.top=Math.max(nextY,label.ideal);
    nextY=label.top+label.boxHeight+gap;
  }
  nextY=height-margin;
  for (const label of layout.slice().reverse()) {
    label.top=Math.min(label.top,nextY-label.boxHeight);
    nextY=label.top-gap;
  }
  for (const label of layout) {
    if (label.top<margin) continue;
    ctx.fillStyle=label.color;
    ctx.beginPath();
    ctx.roundRect(label.x,label.top,label.boxWidth,label.boxHeight,4);
    ctx.fill();
    ctx.fillStyle=objectColor(opts,'positionTextColor');
    label.lines.forEach((line,index)=>ctx.fillText(line,label.x+label.boxWidth/2,
      label.top+4+(index+.5)*lineHeight,label.boxWidth-12));
  }
  ctx.restore();
}


function estimatedPositionPrices(item) {
  const [entry,stop]=item.points;
  return [entry,stop,positionTarget(item.points)];
}

function paintPositionPrices(item,plotOffset,plotSize,stageWidth) {
  const opts=optionsFor(item);
  if (!opts.positionPriceLabels) return;
  const [entry,stop]=drawingCoords(item);
  if (Math.max(entry.x,stop.x)<0 || Math.min(entry.x,stop.x)>plotSize.width) return;
  const scaleLeft=assetScaleSide()==='left';
  const width=scaleLeft ? plotOffset : stageWidth-plotOffset-plotSize.width;
  if (width<20) return;
  const x=scaleLeft ? 0 : stageWidth-width;
  const labels=estimatedPositionPrices(item).map((point,index)=>({
    y:series.priceToCoordinate(point.price),price:priceText(point.price),
    color:[opts.color,opts.riskColor,opts.rewardColor][index]
  })).filter(label=>Number.isFinite(label.y) && label.y>=0 && label.y<plotSize.height).sort((a,b)=>a.y-b.y);
  ctx.save();
  ctx.font='11px Inter, system-ui, sans-serif';
  ctx.textAlign=scaleLeft?'right':'left';
  ctx.textBaseline='middle';
  let next=0;
  for (const label of labels) {
    const top=Math.max(next,Math.min(label.y-8,plotSize.height-16));
    if (top+16>plotSize.height) break;
    ctx.fillStyle=mixColor(label.color,'#121923',.65);
    ctx.fillRect(x,top,width,16);
    ctx.fillStyle='#fff';
    ctx.fillText(label.price,scaleLeft?x+width-5:x+5,top+8,width-10);
    next=top+17;
  }
  ctx.restore();
}

function positionSection(fields,title) {
  const section=document.createElement('fieldset');
  section.className='position-section';
  const legend=document.createElement('legend');
  legend.textContent=title;
  section.append(legend);
  fields.append(section);
  return section;
}

function renderPositionInputs(item,fields,field,setting) {
  const opts=item.settings;
  const [entry,stop,target]=item.points;
  const direction=item.type==='long'?1:-1;
  const digits=assets[symbol].digits;
  const tick=10**-digits;
  const positive={required:'',min:0.00000001,max:1e12,step:'any'};
  setting('positionAccountSize','Account size','number',positive);
  setting('positionCurrency','Account currency','select',{
    default:'Default',USD:'USD',EUR:'EUR',GBP:'GBP',JPY:'JPY',THB:'THB',AUD:'AUD',CAD:'CAD'
  });
  field(fields,'Lot size','number',opts.positionLotSize,value=>{
    opts.positionLotSize=value;
    opts.positionSizing='lots';
  },positive);
  const riskMode=setting('positionRiskMode','Risk unit','select',{percent:'% of account',amount:'Account currency'});
  const riskPercent=setting('positionRiskPercent','Risk (%)','number',{...positive,max:100});
  const riskAmount=setting('positionRiskAmount','Risk amount','number',positive);
  function syncRiskFields() {
    const percent=opts.positionRiskMode==='percent';
    riskPercent.disabled=!percent;
    riskAmount.disabled=percent;
    riskPercent.parentElement.hidden=!percent;
    riskAmount.parentElement.hidden=percent;
  }
  riskMode.addEventListener('input',syncRiskFields);
  syncRiskFields();
  const levels=[];
  field(fields,'Entry price','number',entry.price,value=>{
    const change=value-entry.price;
    entry.price=value;
    for (const {point,price,ticks} of levels) {
      point.price=Number((point.price+change).toFixed(digits+3));
      price.value=point.price;
      ticks.value=Math.round(Math.abs(point.price-value)/tick);
    }
  },positive);
  field(fields,'Leverage','number',opts.positionLeverage,value=>{
    opts.positionLeverage=value;
    opts.positionSizing='lots';
  },{...positive,min:1});
  for (const [name,point,sign] of [['Profit level',target,direction],['Stop level',stop,-direction]]) {
    const box=positionSection(fields,name);
    const ticks=field(box,'Ticks','number',Math.round(Math.abs(point.price-entry.price)/tick),(value,input)=>{
      const level=Number((entry.price+sign*value*tick).toFixed(digits+3));
      if (level<=0) {
        input.setCustomValidity('ระดับราคาต้องมากกว่า 0');
        return;
      }
      point.price=level;
      price.value=level;
    },{required:'',min:1,max:1e12,step:1,'aria-label':name+' ticks'});
    const price=field(box,'Price','number',point.price,(value,input)=>{
      if ((value-entry.price)*sign<tick*(1-1e-7)) {
        input.setCustomValidity('ระดับราคาต้องอยู่ฝั่งที่ถูกต้องและห่างจาก Entry อย่างน้อย 1 tick');
        return;
      }
      point.price=value;
      ticks.value=Math.round(Math.abs(value-entry.price)/tick);
    },{...positive,'aria-label':name+' price'});
    levels.push({point,price,ticks});
  }
  setting('positionQtyPrecision','Qty precision','select',{
    default:'Default',0:'0 decimals',1:'1 decimal',2:'2 decimals',3:'3 decimals',4:'4 decimals',5:'5 decimals',6:'6 decimals',7:'7 decimals',8:'8 decimals'
  });
  const precisionNote=document.createElement('p');
  precisionNote.className='object-note';
  precisionNote.textContent='Qty precision ปรับจำนวนทศนิยมที่แสดงในป้าย ค่า Amount ใช้จำนวนก่อนปัดเศษ';
  fields.append(precisionNote);
  const advanced=positionSection(fields,'Contract and time');
  field(advanced,'Point value','number',opts.positionPointValue,value=>{opts.positionPointValue=value;},positive);
  if (opts.positionSizing!=='lots') {
    field(advanced,'Qty step (เดิม)','number',opts.positionQtyStep,value=>{opts.positionQtyStep=value;},positive);
  }
  const offset=chartZone().offset*3600;
  for (const [title,point] of [['Start time',entry],['End time',stop]]) {
    const time=new Date((Math.floor(point.time)+offset)*1000).toISOString().slice(0,19);
    field(advanced,title,'datetime-local',time,value=>{
      point.time=Date.parse(value+'Z')/1000-offset;
      target.time=stop.time;
    },{required:'',step:1});
  }
}

function renderPositionStyle(fields,opts,field,setting) {
  setting('color','Entry line','color');
  setting('weight','Line width','number',{required:'',min:1,max:6,step:1});
  setting('dash','Line style','select',{solid:'Solid',dash:'Dashed',dot:'Dotted'});
  setting('riskColor','Stop color','color');
  setting('rewardColor','Target color','color');
  setting('fillOpacity','Zone opacity (%)','number',{required:'',min:0,max:100,step:1});
  setting('positionTextColor','Stats text','color');
  setting('positionTextSize','Text size','select',{10:'10 px',11:'11 px',12:'12 px',14:'14 px',16:'16 px',18:'18 px'});
  setting('positionPriceLabels','Price labels','checkbox');
  const stats=positionSection(fields,'Statistics');
  field(stats,'Show stats','checkbox',opts.label,value=>{opts.label=value;});
  field(stats,'Compact stats mode','checkbox',opts.positionCompact,value=>{opts.positionCompact=value;});
  const details=document.createElement('details');
  const summary=document.createElement('summary');
  summary.textContent='เลือกข้อมูลในป้ายกำกับ';
  details.append(summary);
  stats.append(details);
  for (const [key,title] of Object.entries(positionStats)) {
    field(details,title,'checkbox',opts.positionStats?.[key]!==false,value=>{
      opts.positionStats={...opts.positionStats,[key]:value};
    });
  }
}

function renderPositionVisibility(item,fields,field) {
  const opts=item.settings;
  const modes=positionSection(fields,'Timeframe visibility');
  if (item.timeframes) {
    const previous=document.createElement('p');
    previous.className='object-note';
    previous.textContent='กำลังใช้ TF ที่บันทึกไว้เดิม เมื่อแก้ช่วงด้านล่าง จะใช้ช่วงที่ตั้งใหม่นี้';
    modes.append(previous);
  }
  const header=document.createElement('div');
  header.className='position-timeframe position-timeframe-header';
  for (const title of ['Timeframe','From','To']) {
    const heading=document.createElement('span');
    heading.textContent=title;
    header.append(heading);
  }
  modes.append(header);
  for (const [unit,name] of Object.entries(positionVisibilityUnits)) {
    const maxCount=periodUnits[unit].max;
    const existing=opts.positionVisibility?.[unit] ?? {enabled:true,min:1,max:maxCount};
    const range={...existing};
    const box=document.createElement('div');
    box.className='position-timeframe';
    modes.append(box);
    function update() {
      delete item.timeframes;
      opts.positionVisibility={...opts.positionVisibility,[unit]:{...range}};
    }
    const toggle=field(box,name,'checkbox',range.enabled,value=>{
      range.enabled=value;
      min.disabled=max.disabled=!value;
      update();
    });
    const min=field(box,'From','number',range.min,value=>{
      range.min=value;
      max.min=String(value);
      update();
    },{min:1,max:range.max,step:1,required:'','aria-label':name+' from'});
    const max=field(box,'To','number',range.max,value=>{
      range.max=value;
      min.max=String(value);
      update();
    },{min:range.min,max:maxCount,step:1,required:'','aria-label':name+' to'});
    min.disabled=max.disabled=!toggle.checked;
  }
  field(fields,'Lock position','checkbox',!!item.locked,value=>{item.locked=value;});
}
