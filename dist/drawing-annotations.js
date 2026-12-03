'use strict';

const annotatedDrawings = new Set(['rectangle','circle','trend','channel','horizontal','ray','vertical','rayLine','extendedLine']);
const annotationSizes = [8,9,10,11,12,14,16,18,20,24,28,32,40];

function annotationOptions(item,opts) {
  const legacy = item.type==='rectangle' && item.text && opts.textVertical==null;
  return {
    color:opts.textColor ?? (legacy || ['circle','channel'].includes(item.type) ? opts.color : chartSwatch('text').hex),
    alpha:opts.colorOpacity?.textColor ?? (legacy ? (opts.colorOpacity?.color ?? 100)*opts.opacity/100 : 100),
    size:opts.textSize ?? (['circle','channel'].includes(item.type)?14:12),
    bold:opts.textBold ?? !!legacy,
    italic:opts.textItalic ?? false,
    vertical:opts.textVertical ?? (legacy?'insideTop':item.type==='rectangle'?'inside':'top'),
    horizontal:item.type==='vertical' && (opts.textHorizontal==null || opts.textHorizontal==='center')
      ? 'auto' : opts.textHorizontal ?? (legacy || item.type==='channel'?'left':['rectangle','trend'].includes(item.type)?'center':'right')
  };
}

function rectangleBounds(a,b,size,extend) {
  return {
    left:extend==='left' || extend==='both' ? 0 : Math.min(a.x,b.x),
    right:extend==='right' || extend==='both' ? size.width : Math.max(a.x,b.x),
    top:Math.min(a.y,b.y),
    bottom:Math.max(a.y,b.y)
  };
}

function clipAnnotationLine(a,b,size,from=0,to=1) {
  for (const [key,limit] of [['x',size.width],['y',size.height]]) {
    const delta=b[key]-a[key];
    if (!delta) {
      if (a[key]<0 || a[key]>limit) return null;
      continue;
    }
    const t1=-a[key]/delta;
    const t2=(limit-a[key])/delta;
    from=Math.max(from,Math.min(t1,t2));
    to=Math.min(to,Math.max(t1,t2));
  }
  if (from>to) return null;
  const point=t=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  return [point(from),point(to)];
}

function annotationSegment(type,a,b,size,extend) {
  if (type==='vertical') return clipAnnotationLine({x:a.x,y:0},{x:a.x,y:size.height},size);
  if (type==='horizontal') return clipAnnotationLine({x:0,y:a.y},{x:size.width,y:a.y},size);
  if (type==='ray') return clipAnnotationLine(a,{x:a.x+1,y:a.y},size,0,Infinity);
  if (!b) return null;
  if (a.x===b.x && a.y===b.y) {
    return a.x>=0 && a.x<=size.width && a.y>=0 && a.y<=size.height ? [a,b] : null;
  }
  if (type==='extendedLine') return clipAnnotationLine(a,b,size,-Infinity,Infinity);
  if (type==='rayLine') return clipAnnotationLine(a,b,size,0,Infinity);
  if (a.x>b.x || (a.x===b.x && a.y>b.y)) [a,b]=[b,a];
  return clipAnnotationLine(a,b,size,extend==='left' || extend==='both' ? -Infinity : 0,
    extend==='right' || extend==='both' ? Infinity : 1);
}

function paintAnnotationLine(segment,layout,weight) {
  if (!layout?.onLine || layout.alpha===0) {
    line(...segment);
    return;
  }
  const [start,end]=segment;
  const {left,width}=drawingTextSpan(layout);
  const padding=5+weight/2;
  const rotated=layout.angle!==0;
  const gapStart=layout.y+(rotated ? -left-width : layout.offsetY)-padding;
  const gapEnd=layout.y+(rotated ? -left : layout.offsetY+layout.height)+padding;
  if (gapStart>start.y) line(start,{x:start.x,y:gapStart});
  if (gapEnd<end.y) line({x:end.x,y:gapEnd},end);
}

function drawingDash(style) {
  return style==='dash'?[7,5]:style==='dot'?[2,4]:[];
}

function paintStyledRectangle(a,b,size,opts) {
  const {left,right,top,bottom}=rectangleBounds(a,b,size,opts.extend);
  if (right<left) return;
  const width=right-left,height=bottom-top;
  if (opts.showFill) {
    ctx.fillStyle=objectColor(opts,'fill',opts.fillOpacity/100);
    ctx.fillRect(left,top,width,height);
  }
  if (opts.showBorder) ctx.strokeRect(left,top,width,height);
  if (opts.showMidline) {
    const y=(top+bottom)/2;
    ctx.strokeStyle=objectColor(opts,'midColor');
    ctx.lineWidth=opts.midWeight;
    ctx.setLineDash(drawingDash(opts.midDash));
    line({x:left,y},{x:right,y});
  }
}

function drawingTextLayout(item,coords,size,opts) {
  if (!item.text?.trim() || !annotatedDrawings.has(item.type)) return null;
  const text=annotationOptions(item,opts);
  const lines=item.text.slice(0,400).split(/\r?\n/);
  const lineHeight=Math.ceil(text.size*1.3);
  const height=lines.length*lineHeight;
  const font=(text.italic?'italic ':'')+(text.bold?'700 ':'400 ')+text.size+'px Inter, system-ui, sans-serif';
  const gap=5;
  let x,y,angle=0,alignment=text.horizontal,offsetY,maxWidth;
  const onLine=item.type==='vertical' && text.horizontal==='onLine';
  const [a,b]=coords;
  if (item.type==='circle') {
    const radius=Math.hypot(b.x-a.x,b.y-a.y);
    x=a.x;
    y=a.y;
    alignment='center';
    offsetY=-height/2;
    maxWidth=Math.max(0,2*radius-2*gap);
  } else if (item.type==='rectangle') {
    const bounds=rectangleBounds(a,b,size,opts.extend);
    const left=Math.max(0,bounds.left);
    const right=Math.min(size.width,bounds.right);
    maxWidth=right-left-2*gap;
    x=alignment==='left'?left+gap:alignment==='right'?right-gap:(left+right)/2;
    y=({top:bounds.top-height-gap,insideTop:bounds.top+gap,inside:(bounds.top+bounds.bottom-height)/2,bottom:bounds.bottom+gap})[text.vertical];
    offsetY=0;
  } else {
    const segment=item.type==='channel' ? channelTextSegment(coords,size,opts,text.vertical)
      : annotationSegment(item.type,a,b,size,opts.extend);
    if (!segment) return null;
    let [start,end]=segment;
    if (item.type==='vertical') {
      x=start.x;
      y=text.vertical==='top'?gap:text.vertical==='bottom'?size.height-gap:size.height/2;
      if (opts.textOrientation==='horizontal') {
        const side=text.horizontal==='auto' ? (x<size.width/2?'right':'left') : text.horizontal;
        alignment=onLine?'center':side==='left'?'right':'left';
        x+=onLine?0:side==='left'?-gap:gap;
        offsetY=text.vertical==='top'?0:text.vertical==='bottom'?-height:-height/2;
        maxWidth=onLine?size.width-2*gap:side==='left'?x:size.width-x;
      } else {
        angle=-Math.PI/2;
        alignment=text.vertical==='top'?'right':text.vertical==='bottom'?'left':'center';
        const clearance=gap+(opts.weight ?? 1)/2;
        const leftSpace=x;
        const rightSpace=size.width-x;
        const onLeft=text.horizontal==='left'
          ? leftSpace>=height+clearance || leftSpace>=rightSpace
          : rightSpace<height+clearance && leftSpace>rightSpace;
        offsetY=onLine ? -height/2 : onLeft ? -height-clearance : clearance;
        maxWidth=size.height-2*gap;
      }
    } else {
      if (start.x>end.x || (start.x===end.x && start.y>end.y)) [start,end]=[end,start];
      angle=Math.atan2(end.y-start.y,end.x-start.x);
      const length=Math.hypot(end.x-start.x,end.y-start.y);
      const distance=alignment==='left'?gap:alignment==='right'?length-gap:length/2;
      x=start.x+distance*Math.cos(angle);
      y=start.y+distance*Math.sin(angle);
      offsetY=text.vertical==='top'?-height-gap:text.vertical==='bottom'?gap:-height/2;
      maxWidth=length-2*gap;
    }
  }
  if (maxWidth<=0 || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {font,lines,lineHeight,height,x,y,angle,alignment,offsetY,maxWidth,onLine,alpha:text.alpha,
    color:alphaColor(text.color,text.alpha/100)};
}

function paintDrawingText(layout) {
  if (!layout) return;
  const {x,y,angle,font,color,alignment,lines,lineHeight,offsetY,maxWidth}=layout;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.font=font;
  ctx.fillStyle=color;
  ctx.textAlign=alignment;
  ctx.textBaseline='top';
  lines.forEach((text,index)=>ctx.fillText(text,0,offsetY+index*lineHeight,maxWidth));
  ctx.restore();
}

function drawingTextSpan(layout) {
  ctx.save();
  ctx.font=layout.font;
  const width=Math.min(layout.maxWidth,Math.max(...layout.lines.map(text=>ctx.measureText(text).width)));
  ctx.restore();
  const left=layout.alignment==='left'?0:layout.alignment==='right'?-width:-width/2;
  return {left,width};
}

function hitDrawingText(item,coords,size,opts,x,y) {
  const layout=drawingTextLayout(item,coords,size,opts);
  if (!layout) return false;
  const dx=x-layout.x,dy=y-layout.y;
  const localX=dx*Math.cos(layout.angle)+dy*Math.sin(layout.angle);
  const localY=-dx*Math.sin(layout.angle)+dy*Math.cos(layout.angle);
  if (localY<layout.offsetY-3 || localY>layout.offsetY+layout.height+3) return false;
  const {left,width}=drawingTextSpan(layout);
  return localX>=left-4 && localX<=left+width+4;
}

function renderDrawingTextFields(item,opts,fields,setting) {
  const text=annotationOptions(item,opts);
  const colorKey=item.type==='note'?'color':'textColor';
  opts[colorKey] ??= text.color;
  if (opts.colorOpacity?.[colorKey]==null) opts.colorOpacity={...opts.colorOpacity,[colorKey]:text.alpha};
  opts.textVertical ??= text.vertical;
  opts.textHorizontal ??= text.horizontal;
  opts.textSize ??= text.size;
  opts.textBold ??= text.bold;
  opts.textItalic ??= text.italic;

  const toolbar=document.createElement('div');
  toolbar.className='annotation-text-tools';
  toolbar.append(colorControl('สีข้อความ',opts[colorKey],opts.colorOpacity[colorKey],(hex,opacity)=>{
    opts[colorKey]=hex;
    opts.colorOpacity={...opts.colorOpacity,[colorKey]:opacity};
    schedule();
  }));
  const fontSize=document.createElement('select');
  fontSize.setAttribute('aria-label','ขนาดตัวอักษร');
  for (const size of annotationSizes) {
    const option=document.createElement('option');
    option.value=size;
    option.textContent=size+' px';
    fontSize.append(option);
  }
  fontSize.value=opts.textSize;
  fontSize.addEventListener('change',()=>{opts.textSize=Number(fontSize.value);schedule();});
  toolbar.append(fontSize);
  for (const [key,letter,title] of [['textBold','B','ตัวหนา'],['textItalic','I','ตัวเอียง']]) {
    const toggle=button(letter,()=>{
      opts[key]=!opts[key];
      toggle.setAttribute('aria-pressed',opts[key]);
      schedule();
    },'outline annotation-'+key);
    toggle.setAttribute('aria-label',title);
    toggle.title=title;
    toggle.setAttribute('aria-pressed',opts[key]);
    toolbar.append(toggle);
  }
  const input=document.createElement('textarea');
  input.setAttribute('aria-label','ข้อความบนวัตถุ');
  input.placeholder=['circle','vertical','note'].includes(item.type)?'Add text':'พิมพ์ข้อความบนวัตถุ';
  input.rows=item.type==='note'?6:4;
  input.maxLength=400;
  input.value=item.text ?? '';
  input.addEventListener('input',()=>{item.text=input.value;schedule();});
  fields.append(toolbar,input);

  if (item.type==='circle' || item.type==='note') return;
  const position={top:'Top',inside:['rectangle','channel'].includes(item.type)?'Inside':item.type==='vertical'?'Middle':'On line',bottom:'Bottom'};
  if (opts.textVertical==='insideTop') position.insideTop='Inside top';
  setting('textVertical','ตำแหน่งแนวตั้ง','select',position);
  if (item.type==='vertical') opts.textHorizontal=text.horizontal;
  setting('textHorizontal','แนวจัดข้อความ','select',item.type==='vertical'
    ? {auto:'Auto',left:'Left',onLine:'Center · กึ่งกลางเส้น',right:'Right'} : {left:'Left',center:'Center',right:'Right'});
  if (item.type==='vertical') setting('textOrientation','Text orientation','select',{vertical:'Vertical',horizontal:'Horizontal'});
}

function verticalBarTime(index) {
  return data[index]?.time ?? logicalTime(index);
}

function paintVerticalLineAxis(item,size,stageHeight) {
  const opts=optionsFor(item);
  const x=logicalX(timeLogical(item.points[0].time));
  if (!Number.isFinite(x) || x<0 || x>size.width) return;
  const axisHeight=timeScale.height();
  const axisTop=stageHeight-axisHeight;
  ctx.save();
  ctx.globalAlpha=opts.opacity/100*(opts.colorOpacity?.color ?? 100)/100;
  if (opts.extendPanes && axisTop>size.height) {
    ctx.strokeStyle=opts.color;
    ctx.lineWidth=opts.weight;
    ctx.setLineDash(drawingDash(opts.dash));
    line({x,y:size.height},{x,y:axisTop});
  }
  if (opts.timeLabel && axisHeight>0 && size.width>12) {
    const text=timeFormats.verticalLabel.format(new Date(item.points[0].time*1000));
    ctx.font='12px system-ui';
    const width=Math.min(size.width,Math.ceil(ctx.measureText(text).width)+12);
    const left=Math.max(0,Math.min(size.width-width,x-width/2));
    ctx.fillStyle=opts.color;
    ctx.fillRect(left,axisTop,width,axisHeight);
    const [red,green,blue]=colorComponents(opts.color);
    ctx.fillStyle=.299*red+.587*green+.114*blue>150?'#10151c':'#fff';
    ctx.textBaseline='middle';
    ctx.textAlign='center';
    ctx.fillText(text,left+width/2,axisTop+axisHeight/2,width-8);
  }
  ctx.restore();
}
