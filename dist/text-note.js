'use strict';

const noteMetrics=new WeakMap();
const noteWords=new Intl.Segmenter(undefined,{granularity:'word'});
const noteGraphemes=new Intl.Segmenter(undefined,{granularity:'grapheme'});

function noteFont(opts) {
  return (opts.textItalic?'italic ':'')+(opts.textBold?'700 ':'400 ')+opts.textSize+'px Inter, system-ui, sans-serif';
}

function wrapNoteLine(text,limit) {
  const lines=[];
  let current='';
  for (const {segment} of noteWords.segment(text)) {
    if (current && ctx.measureText(current+segment).width>limit) {
      lines.push(current.trimEnd());
      current='';
      if (!segment.trim()) continue;
    }
    if (ctx.measureText(segment).width<=limit) {
      current+=segment;
    } else {
      for (const {segment:letter} of noteGraphemes.segment(segment)) {
        if (current && ctx.measureText(current+letter).width>limit) {
          lines.push(current);
          current='';
        }
        current+=letter;
      }
    }
  }
  lines.push(current);
  return lines;
}

function noteBox(item,anchor,opts,size) {
  const font=noteFont(opts);
  const limit=opts.textWrap?Math.max(1,Math.min(220,size.width-12)):0;
  let metrics=noteMetrics.get(item);
  if (!metrics || metrics.text!==item.text || metrics.font!==font || metrics.limit!==limit) {
    ctx.save();
    ctx.font=font;
    const paragraphs=(item.text ?? '').split(/\r?\n/);
    const lines=limit?paragraphs.flatMap(line=>wrapNoteLine(line,limit)):paragraphs;
    const width=Math.ceil(Math.max(...lines.map(line=>ctx.measureText(line).width)))+12;
    const lineHeight=Math.ceil(opts.textSize*1.3);
    metrics={text:item.text,font,limit,lines,width,lineHeight,height:lines.length*lineHeight+6};
    noteMetrics.set(item,metrics);
    ctx.restore();
  }
  return {...metrics,x:anchor.x,y:anchor.y};
}

function paintTextNote(item,anchor,opts,size) {
  const box=noteBox(item,anchor,opts,size);
  if (opts.noteBackground) {
    ctx.fillStyle=objectColor(opts,'fill',opts.fillOpacity/100);
    ctx.fillRect(box.x,box.y,box.width,box.height);
  }
  if (opts.noteBorder) {
    ctx.lineWidth=1;
    ctx.setLineDash([]);
    ctx.strokeStyle=objectColor(opts,'noteBorderColor');
    ctx.strokeRect(box.x+.5,box.y+.5,box.width-1,box.height-1);
  }
  ctx.font=box.font;
  ctx.fillStyle=objectColor(opts,'color');
  ctx.textAlign='left';
  ctx.textBaseline='middle';
  box.lines.forEach((line,i)=>ctx.fillText(line,box.x+6,box.y+3+(i+.5)*box.lineHeight));
}

function renderTextNoteOptions(fields,opts,field,setting) {
  for (const [title,enabled,key] of [['Background','noteBackground','fill'],['Border','noteBorder','noteBorderColor']]) {
    const row=document.createElement('div');
    row.className='note-color-row';
    const toggle=field(row,title,'checkbox',opts[enabled],value=>{
      opts[enabled]=value;
      swatch.disabled=!value;
    });
    const opacity=opts.colorOpacity?.[key] ?? 100;
    const picker=colorControl(title,opts[key],key==='fill'?Math.round(opacity*opts.fillOpacity/100):opacity,(hex,alpha)=>{
      opts[key]=hex;
      if (key==='fill') opts.fillOpacity=100;
      opts.colorOpacity={...opts.colorOpacity,[key]:alpha};
      schedule();
    });
    const swatch=picker.querySelector('button');
    swatch.disabled=!toggle.checked;
    row.append(picker);
    fields.append(row);
  }
  setting('textWrap','Text wrap','checkbox');
}

let noteEntry=null;
function placeTextNote(item) {
  setTool('cursor');
  const input=document.createElement('textarea');
  const opts=optionsFor(item);
  input.className='chart-widget inline-text-note';
  input.rows=1;
  input.cols=1;
  input.placeholder='Add text';
  input.setAttribute('aria-label','Add text');
  input.maxLength=400;
  input.wrap=opts.textWrap?'soft':'off';
  input.style.font=noteFont(opts);
  input.style.color=objectColor(opts,'color');
  stage.append(input);
  noteEntry={item,input,market:symbol,tf:interval};
  function finish(save) {
    if (noteEntry?.input!==input) return;
    noteEntry=null;
    document.removeEventListener('pointerdown',outside,true);
    const text=input.value;
    input.remove();
    if (save && text.trim() && symbol===market && interval===tf) {
      item.text=text;
      commitDrawing(item);
    }
  }
  function outside(event) {
    if (event.target!==input) finish(true);
  }
  const {market,tf}=noteEntry;
  noteEntry.cancel=()=>finish(false);
  input.addEventListener('keydown',event=>{
    if (event.isComposing || event.keyCode===229) return;
    if (event.key==='Escape' || (event.key==='Enter' && !event.shiftKey)) {
      event.preventDefault();
      event.stopPropagation();
      finish(event.key==='Enter');
      stage.focus({preventScroll:true});
    }
  });
  input.addEventListener('blur',()=>finish(true));
  document.addEventListener('pointerdown',outside,true);
  positionTextEntry();
  input.focus({preventScroll:true});
}

function positionTextEntry() {
  if (!noteEntry) return;
  const {item,input,market,tf}=noteEntry;
  if (symbol!==market || interval!==tf || !data.length) {noteEntry.cancel();return;}
  const point=coord(item.points[0]);
  const size=pane();
  const x=Math.max(0,Math.min(point.x,size.width-80));
  input.style.left=(plotLeft()+x)+'px';
  input.style.top=Math.max(0,Math.min(point.y,size.height-26))+'px';
  input.style.maxWidth=Math.max(60,Math.min(size.width-x,item.settings?.textWrap?232:size.width))+'px';
}
