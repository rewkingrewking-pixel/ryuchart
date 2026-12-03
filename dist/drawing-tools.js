'use strict';

const moreTools = {
  Cursor:[
    ['dotCursor','Dot','•',0],['arrowCursor','Arrow','↖',0],['eraser','Eraser','⌫',0]
  ],
  Lines:[
    ['rayLine','Ray','↗',2],['infoLine','Info line','↗',2],['extendedLine','Extended line','⟋',2],['angle','Trend angle','∠',2],
    ['crossLine','Crossline','＋',1],['regression','Regression trend','⫽',2],['pitchfork','Pitchfork','⋔',3],['insideFork','Inside pitchfork','⋔',3]
  ],
  Fibonacci:[
    ['fibExtension','Trend-based fib extension','≡',3],['fibChannel','Fib channel','⫽',3],['fibTime','Fib time zone','Ⅱ',2],
    ['fibFan','Fib speed resistance fan','⋔',2],['fibTrendTime','Trend-based fib time','Ⅱ',3],['fibCircles','Fib circles','◎',2],
    ['fibSpiral','Fib spiral','◉',2],['fibArcs','Fib speed resistance arcs','◠',2],['fibWedge','Fib wedge','◔',3],['pitchfan','Pitchfan','⋔',3],
    ['gannBox','Gann box','▦',2],['gannFixed','Gann square fixed','▦',2],['gannSquare','Gann square','▦',2],['gannFan','Gann fan','⋔',2]
  ],
  Patterns:[
    ['xabcd','XABCD pattern','⌁',5],['cypher','Cypher pattern','⌁',5],['head','Head and shoulders','⌁',5],
    ['abcd','ABCD pattern','⌁',4],['drives','Three drives pattern','⌁',6],
    ['elliottImpulse','Elliott impulse wave','⌁',6],['elliottCorrection','Elliott correction wave','⌁',4],
    ['elliottTriangle','Elliott triangle wave','△',6],['elliottDouble','Elliott double combo wave','⌁',4],['elliottTriple','Elliott triple combo wave','⌁',6],
    ['cyclicLines','Cyclic lines','Ⅱ',2],['timeCycles','Time cycles','∿',2]
  ],
  'Position & Volume':[
    ['forecast','Position forecast','↗',2],['barsPattern','Bars pattern','▮',3],['ghostFeed','Ghost feed','▮',2],
    ['vwap','Anchored VWAP','∿',1],['anchoredProfile','Anchored volume profile','▤',1]
  ],
  Shapes:[
    ['brush','Brush','✎',2],['highlighter','Highlighter','✎',2],['arrowMarker','Arrow marker','⬈',1],['arrow','Arrow','↗',2],
    ['arrowUp','Arrow mark up','↑',1],['arrowDown','Arrow mark down','↓',1],['arrowLeft','Arrow mark left','←',1],['arrowRight','Arrow mark right','→',1],
    ['rotatedRect','Rotated rectangle','◇',3],['path','Path','⌁',2],['circle','Circle','○',2],['ellipse','Ellipse','⬭',2],
    ['polyline','Polyline','⬡',3],['triangleShape','Triangle','△',3],['arc','Arc','◠',3],['curve','Curve','∿',3],['doubleCurve','Double curve','∿',4]
  ],
  Notes:[
    ['anchoredText','Anchored text','T',1],['sticky','Note','▣',1],['priceNote','Price note','▣',1],['pin','Pin','◆',1],
    ['table','Table','▦',1],['callout','Callout','▣',2],['comment','Comment','▣',1],['priceLabel','Price label','◈',1],
    ['signpost','Signpost','⚑',1],['flag','Flag mark','⚑',1]
  ],
  Measure:[['priceRange','Price range','↕',2],['dateRange','Date range','↔',2]]
};
const freehandTools = new Set(['brush','highlighter']);
const highlighterDefaults={color:'#f22c43',colorOpacity:{color:48},highlighterThickness:20};

function highlighterOptions(opts) {
  if (opts.highlighterThickness!==undefined) return opts;
  // Older markings added 11 px to the selected weight and applied a .33 alpha multiplier.
  const alpha=Math.round((opts.colorOpacity?.color ?? 100)*.33*opts.opacity/100);
  return {...opts,highlighterThickness:opts.weight+11,opacity:100,colorOpacity:{...opts.colorOpacity,color:alpha}};
}

function highlighterWidths(current) {
  return [...new Set([4,8,12,16,20,24,32,40,current])].sort((a,b)=>a-b);
}
const multiTools = new Set(['path','polyline']);
const noteTools = new Set(['note','anchoredText','sticky','priceNote','table','callout','comment','signpost']);
const patternMarks = {
  xabcd:['X','A','B','C','D'],cypher:['X','A','B','C','D'],head:['','LS','Head','RS',''],
  abcd:['A','B','C','D'],drives:['','1','','2','','3'],
  elliottImpulse:['0','1','2','3','4','5'],elliottCorrection:['0','A','B','C'],
  elliottTriangle:['0','A','B','C','D','E'],elliottDouble:['0','W','X','Y'],elliottTriple:['0','W','X','Y','X','Z']
};
const markerText = {arrowUp:'↑',arrowDown:'↓',arrowLeft:'←',arrowRight:'→',arrowMarker:'↗',pin:'◆',flag:'⚑'};
function isProfile(type) { return type==='profile' || type==='anchoredProfile' || type==='profileDelta'; }
function isCursor(type) { return tools[type].points===0; }

function extraGeometry(item,points,width,height) {
  const type = item.type;
  const [a,b,c,d] = points;
  const result = [];
  const segment = (start,end) => result.push({kind:'path',points:[start,end]});
  const path = (points,closed=false,fill=false) => result.push({kind:'path',points,closed,fill});
  const text = (value,x,y) => result.push({kind:'label',value,x,y});
  const mix = (p,q,f) => ({x:p.x+(q.x-p.x)*f,y:p.y+(q.y-p.y)*f});
  const at = (x,y) => ({x,y});
  const length = (p,q) => Math.hypot(q.x-p.x,q.y-p.y);
  const reach = (p,q) => 1+(width+height+Math.abs(p.x)+Math.abs(p.y))/Math.max(1,length(p,q));
  const guide = (p,q,start,end) => segment(mix(p,q,start),mix(p,q,end));
  const levels = optionsFor(item).fibLevels;
  const samples = (fn,count=36) => Array.from({length:count+1},(_,i)=>fn(i/count));
  const startIndex = point => Math.max(0,Math.min(data.length-1,Math.round(timeLogical(point.time))));
  const ellipse = (center,rx,ry,from=0,to=Math.PI*2) => path(samples(t=>at(center.x+rx*Math.cos(from+t*(to-from)),center.y+ry*Math.sin(from+t*(to-from)))));
  const arrow = (start,end) => {
    segment(start,end);
    const angle = Math.atan2(end.y-start.y,end.x-start.x);
    path([at(end.x-12*Math.cos(angle-.45),end.y-12*Math.sin(angle-.45)),end,at(end.x-12*Math.cos(angle+.45),end.y-12*Math.sin(angle+.45))]);
  };
  if (patternMarks[type]) {
    path(points);
    patternMarks[type].forEach((value,index) => {
      if (value && points[index]) text(value,points[index].x+3,points[index].y-24);
    });
    if (type==='cypher' && d && points[4]) path([a,b,c,d,points[4]],true,true);
  } else if (markerText[type]) {
    text(markerText[type],a.x,a.y-14);
  } else if (type==='priceLabel') {
    text(priceText(item.points[0].price),a.x,a.y);
  } else if (noteTools.has(type)) {
    if (type==='callout' && b) { segment(a,b); text(item.text ?? 'ข้อความ',b.x,b.y); }
    else if (type==='priceNote') text(priceText(item.points[0].price)+' · '+item.text,a.x,a.y);
    else if (type==='table') {
      const grid=(item.text ?? '').split(';').map(row=>row.split('|').map(cell=>cell.trim()));
      const columns=Math.max(...grid.map(row=>row.length));
      const cellWidth=Math.min(185,Math.max(46,...grid.flat().map(cell=>cell.length*7+13)));
      const left=Math.min(a.x,Math.max(0,width-columns*cellWidth));
      const top=Math.min(a.y,Math.max(0,height-grid.length*22));
      for (let row=0;row<=grid.length;row++) segment(at(left,top+row*22),at(left+columns*cellWidth,top+row*22));
      for (let col=0;col<=columns;col++) segment(at(left+col*cellWidth,top),at(left+col*cellWidth,top+grid.length*22));
      grid.forEach((row,i)=>row.forEach((cell,j)=>text(cell,left+j*cellWidth+1,top+i*22+1)));
    }
    else if (type==='signpost') { segment(a,at(a.x,a.y-26));text(item.text ?? 'ข้อความ',a.x,a.y-44);}
    else text(item.text ?? 'ข้อความ',a.x,a.y);
  } else if (type==='crossLine') {
    segment(at(0,a.y),at(width,a.y)); segment(at(a.x,0),at(a.x,height));
  } else if (type==='vwap') {
    let weighted=0, total=0;
    const bars = data.slice(startIndex(item.points[0]));
    path(bars.map(bar=>{
      weighted+=(bar.high+bar.low+bar.close)/3*bar.volume;
      total+=bar.volume;
      return coord({time:bar.time,price:weighted/Math.max(total,1)});
    }));
  } else if (!b) {
    return result;
  } else if (type==='rayLine' || type==='extendedLine') {
    const extension=reach(a,b);
    guide(a,b,type==='extendedLine'?-extension:0,extension);
  } else if (type==='infoLine' || type==='angle' || type==='forecast') {
    if (type==='forecast') arrow(a,b);
    else segment(a,b);
    const gain=item.points[1].price-item.points[0].price;
    const angle=Math.atan2(a.y-b.y,Math.abs(b.x-a.x))*180/Math.PI;
    text(type==='angle'?angle.toFixed(1)+'°':priceText(gain)+' · '+(gain/item.points[0].price*100).toFixed(2)+'%',b.x,b.y-22);
  } else if (type==='regression') {
    const left=Math.min(...item.points.map(startIndex)),right=Math.max(...item.points.map(startIndex));
    const bars=data.slice(left,right+1);
    const mean=bars.reduce((sum,bar)=>sum+bar.close,0)/bars.length;
    const center=(bars.length-1)/2;
    const variance=bars.reduce((sum,_,i)=>sum+(i-center)**2,0);
    const slope=bars.reduce((sum,bar,i)=>sum+(i-center)*(bar.close-mean),0)/(variance||1);
    const std=Math.sqrt(bars.reduce((sum,bar,i)=>sum+(bar.close-(mean+slope*(i-center)))**2,0)/bars.length);
    for (const offset of [-std,0,std]) segment(coord({time:bars[0].time,price:mean-slope*center+offset}),
      coord({time:bars.at(-1).time,price:mean+slope*center+offset}));
  } else if (['pitchfork','insideFork','pitchfan'].includes(type) && c) {
    const origin=type==='insideFork'?mix(a,b,.5):a;
    const median=mix(b,c,.5);
    const vector=at(median.x-origin.x,median.y-origin.y);
    for (const p of [origin,b,c]) guide(p,at(p.x+vector.x,p.y+vector.y),0,reach(origin,median));
    if (type==='pitchfan') {guide(a,b,0,reach(a,b));guide(a,c,0,reach(a,c));}
  } else if (type==='fibExtension' && c) {
    for (const level of [...new Set([...levels,1.272,1.618])]) {
      const y=c.y+(b.y-a.y)*level;
      segment(at(c.x,y),at(width,y));text(String(level),c.x,y-19);
    }
  } else if (type==='fibChannel' && c) {
    for (const level of levels) {
      const delta=c.y-(a.y+(b.y-a.y)*(c.x-a.x)/(b.x-a.x||1));
      segment(at(a.x,a.y+delta*level),at(b.x,b.y+delta*level));
    }
  } else if (['fibTime','fibTrendTime','cyclicLines','timeCycles'].includes(type)) {
    const origin=type==='fibTrendTime' && c ? c.x:a.x;
    const spacing=b.x-a.x;
    if (Math.abs(spacing)>=2) {
      const offsets=type.startsWith('fib')?[0,1,2,3,5,8,13,21,34,55]:Array.from({length:100},(_,i)=>i);
      for (const i of offsets) {
        const x=origin+i*spacing;
        if (x<0 || x>width) continue;
        if (type==='timeCycles') {
          const center=x+spacing/2;
          ellipse(at(center,Math.min(a.y,b.y)),Math.abs(spacing)/2,Math.min(26,Math.abs(spacing)/3),Math.PI,Math.PI*2);
        } else {
          segment(at(x,0),at(x,height));
          if (type.startsWith('fib')) text(String(i),x,12);
        }
      }
    }
  } else if (type==='fibFan' || type==='gannFan') {
    const ratios=type==='gannFan'?[.125,.25,.333,.5,1,2,3,4,8]:levels;
    for (const r of ratios) {
      const end=at(b.x,a.y+(b.y-a.y)*r);
      guide(a,end,0,reach(a,end));
    }
  } else if (type==='fibCircles' || type==='fibArcs' || type==='fibWedge') {
    const radius=length(a,b);
    const start=type==='fibWedge'?Math.atan2(b.y-a.y,b.x-a.x):0;
    let end=type==='fibWedge' && c ? Math.atan2(c.y-a.y,c.x-a.x):type==='fibCircles'?Math.PI*2:Math.PI;
    if (end<start) end+=Math.PI*2;
    for (const r of levels.filter(level=>level>0)) ellipse(a,radius*r,radius*r,start,end);
    if (type==='fibWedge') {segment(a,b);if(c)segment(a,c);}
  } else if (type==='fibSpiral') {
    const radius=length(a,b),angle=Math.atan2(b.y-a.y,b.x-a.x);
    path(samples(t=>{
      const phase=angle+(t-1)*Math.PI*4;
      const r=radius*1.618**((t-1)*8);
      return at(a.x+r*Math.cos(phase),a.y+r*Math.sin(phase));
    },96));
  } else if (['gannBox','gannSquare','gannFixed'].includes(type)) {
    const end=type==='gannFixed'?at(b.x,a.y+Math.sign(b.y-a.y||1)*Math.abs(b.x-a.x)):b;
    for (const t of [0,.25,.5,.75,1]) {
      const x=mix(a,end,t).x,y=mix(a,end,t).y;
      segment(at(x,a.y),at(x,end.y));segment(at(a.x,y),at(end.x,y));
    }
    if (type!=='gannBox') {segment(a,end);segment(at(end.x,a.y),at(a.x,end.y));}
  } else if (type==='barsPattern' || type==='ghostFeed') {
    const ia=startIndex(item.points[0]),ib=startIndex(item.points[1]);
    const source=type==='barsPattern'?data.slice(Math.min(ia,ib),Math.max(ia,ib)+1):data.slice(Math.max(0,ia-10),ia+1);
    const anchor=type==='barsPattern'?c:b;
    if (!anchor) return result;
    const stepSize=Math.max(2,Math.abs(timeScale.logicalToCoordinate(1)-timeScale.logicalToCoordinate(0)));
    const start=source[0].close;
    const anchorPrice=item.points[type==='barsPattern'?2:1].price;
    source.slice(0,300).forEach((bar,index)=>{
      const x=anchor.x+index*stepSize;
      if (x<0 || x>width+stepSize) return;
      const y=key=>series.priceToCoordinate(anchorPrice+bar[key]-start);
      segment(at(x,y('high')),at(x,y('low')));
      const half=Math.max(1,stepSize*.24);
      path([at(x-half,y('open')),at(x+half,y('open')),at(x+half,y('close')),at(x-half,y('close'))],true,true);
    });
  } else if (type==='priceRange' || type==='dateRange') {
    if (type==='priceRange') {
      arrow(at(a.x,a.y),at(a.x,b.y));segment(at(a.x-10,b.y),at(b.x,b.y));
      const delta=item.points[1].price-item.points[0].price;
      text(priceText(delta)+' · '+(delta/item.points[0].price*100).toFixed(2)+'%',a.x+7,(a.y+b.y)/2);
    } else {
      arrow(a,at(b.x,a.y));
      text(Math.round(Math.abs(timeLogical(item.points[1].time)-timeLogical(item.points[0].time)))+' แท่ง',Math.min(a.x,b.x),(a.y)-21);
    }
  } else if (type==='arrow') {
    arrow(a,b);
  } else if (type==='rotatedRect' && c) {
    const dx=b.x-a.x,dy=b.y-a.y,n=Math.hypot(dx,dy)||1;
    const offset=((c.x-b.x)*(-dy)+(c.y-b.y)*dx)/n;
    const shift=point=>at(point.x-dy/n*offset,point.y+dx/n*offset);
    path([a,b,shift(b),shift(a)],true,true);
  } else if (type==='ellipse') {
    ellipse(mix(a,b,.5),Math.abs(b.x-a.x)/2,Math.abs(b.y-a.y)/2);
  } else if (type==='arc' && c) {
    const cross=2*(a.x*(b.y-c.y)+b.x*(c.y-a.y)+c.x*(a.y-b.y));
    if (Math.abs(cross)<.001) path([a,b,c]);
    else {
      const norm = p=>p.x*p.x+p.y*p.y;
      const center=at((norm(a)*(b.y-c.y)+norm(b)*(c.y-a.y)+norm(c)*(a.y-b.y))/cross,
        (norm(a)*(c.x-b.x)+norm(b)*(a.x-c.x)+norm(c)*(b.x-a.x))/cross);
      const angle=p=>(Math.atan2(p.y-center.y,p.x-center.x)+2*Math.PI)%(2*Math.PI);
      const start=angle(a), middle=(angle(b)-start+2*Math.PI)%(2*Math.PI), end=(angle(c)-start+2*Math.PI)%(2*Math.PI);
      ellipse(center,length(center,a),length(center,a),start,start+(middle>end?end-2*Math.PI:end));
    }
  } else if ((type==='curve' || type==='doubleCurve') && c) {
    path(samples(t=>d?mix(mix(mix(a,b,t),mix(b,c,t),t),mix(mix(b,c,t),mix(c,d,t),t),t):mix(mix(a,b,t),mix(b,c,t),t)));
  } else if (type==='triangleShape') {
    path(points,true,true);
  } else if (type==='path') {
    path(points); if (points.length>1) arrow(points.at(-2),points.at(-1));
  } else {
    path(points,type==='polyline',type==='polyline');
  }
  return result;
}
function drawExtra(item,points,opts,size) {
  if (item.type==='highlighter') {
    ctx.lineWidth=opts.highlighterThickness;
    if (points.length===1) {
      const [point]=points;
      ctx.fillStyle=ctx.strokeStyle;
      ctx.beginPath();
      ctx.arc(point.x,point.y,opts.highlighterThickness/2,0,Math.PI*2);
      ctx.fill();
      return;
    }
  }
  if (freehandTools.has(item.type)) {ctx.lineCap='round';ctx.lineJoin='round';}
  for (const shape of extraGeometry(item,points,size.width,size.height)) {
    if (shape.kind==='label') {
      label(shape.value,shape.x,shape.y,opts.color,objectColor(opts,'fill',opts.fillOpacity/100));
    } else if (shape.points.length) {
      ctx.beginPath();
      ctx.moveTo(shape.points[0].x,shape.points[0].y);
      for (const point of shape.points.slice(1)) ctx.lineTo(point.x,point.y);
      if (shape.closed) ctx.closePath();
      if (shape.fill) {
        ctx.fillStyle=objectColor(opts,'fill',opts.fillOpacity/100);
        ctx.fill();
      }
      ctx.stroke();
    }
  }
}
function hitExtra(item,points,x,y,size) {
  const tolerance=item.type==='highlighter' ? Math.max(7,optionsFor(item).highlighterThickness/2+3) : 7;
  if (item.type==='highlighter' && points.length===1) {
    return Math.hypot(x-points[0].x,y-points[0].y)<tolerance;
  }
  return extraGeometry(item,points,size.width,size.height).some(shape=>{
    if (shape.kind==='label') return x>=shape.x-5 && x<=shape.x+Math.max(20,shape.value.length*7) && y>=shape.y-3 && y<=shape.y+22;
    const vertices = shape.closed?[...shape.points,shape.points[0]]:shape.points;
    return vertices.some((point,index)=>index>0 && distanceToSegment(x,y,vertices[index-1],point)<tolerance);
  });
}
