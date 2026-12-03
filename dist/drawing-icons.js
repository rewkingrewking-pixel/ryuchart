'use strict';

const drawingIconGroups = {
  cross: 'cursor crossLine',
  dot: 'dotCursor',
  pointer: 'arrowCursor',
  eraser: 'eraser',
  trendLine: 'trend regression',
  rayLine: 'rayLine extendedLine arrow',
  info: 'infoLine priceNote',
  angle: 'angle fibWedge',
  horizontalLine: 'horizontal',
  horizontalRay: 'ray',
  verticalLine: 'vertical',
  parallel: 'channel fibChannel',
  fan: 'pitchfork insideFork fibFan pitchfan gannFan',
  fibLevels: 'fib fibExtension',
  timeZones: 'fibTime fibTrendTime cyclicLines',
  rings: 'fibCircles',
  spiral: 'fibSpiral',
  arcs: 'fibArcs arc timeCycles',
  grid: 'gannBox gannFixed gannSquare table',
  nodes: 'xabcd cypher abcd drives',
  head: 'head',
  wave: 'elliottImpulse elliottCorrection elliottDouble elliottTriple',
  triangle: 'triangle triangleShape elliottTriangle',
  longPosition: 'long forecast',
  shortPosition: 'short',
  bars: 'barsPattern ghostFeed',
  lineChart: 'vwap',
  profile: 'profile anchoredProfile',
  profileDelta: 'profileDelta',
  brush: 'brush',
  highlighter: 'highlighter',
  arrowUpRight: 'arrowMarker',
  arrowUp: 'arrowUp',
  arrowDown: 'arrowDown',
  arrowLeft: 'arrowLeft',
  arrowRight: 'arrowRight',
  rectangle: 'rectangle',
  rotatedRectangle: 'rotatedRect',
  pathNodes: 'path',
  circle: 'circle',
  ellipse: 'ellipse',
  polygon: 'polyline',
  curve: 'curve doubleCurve',
  labelText: 'note anchoredText',
  sticky: 'sticky',
  pin: 'pin',
  callout: 'callout comment',
  tag: 'priceLabel',
  flag: 'signpost flag',
  priceRange: 'priceRange',
  dateRange: 'dateRange',
  ruler: 'measure'
};
const drawingIcons = Object.fromEntries(Object.entries(drawingIconGroups).flatMap(([name,ids]) =>
  ids.split(' ').map(id => [id,name])
));
const railIcons = {
  Cursor:'cross',Lines:'trendLine',Fibonacci:'fibLevels',Patterns:'nodes',
  'Position & Volume':'longPosition',Shapes:'brush',Notes:'labelText',Measure:'ruler',Favorites:'Favorites'
};

function drawingIconFor(def) { return drawingIcons[def.id] ?? railIcons[def.group]; }

function drawDrawingIcon(name, pen, path, circle) {
  const nodes = (...points) => points.forEach(([x,y]) => circle(x,y,1.65));
  const ellipse = (x,y,rx,ry,from=0,to=Math.PI*2) => {
    pen.beginPath();
    pen.ellipse(x,y,rx,ry,0,from,to);
    pen.stroke();
  };
  const arrow = (from,to) => {
    path(from,to);
    const angle=Math.atan2(to[1]-from[1],to[0]-from[0]);
    path([to[0]-5*Math.cos(angle-.6),to[1]-5*Math.sin(angle-.6)],to,
      [to[0]-5*Math.cos(angle+.6),to[1]-5*Math.sin(angle+.6)]);
  };
  switch (name) {
    case 'profileDelta':
      path([11,3],[11,21]);
      for (const [y,left,right] of [[5,7,16],[9,3,21],[13,5,18],[17,8,15]]) path([left,y],[right,y]);
      break;
    case 'cross':
      path([12,3],[12,8]); path([12,16],[12,21]); path([3,12],[8,12]); path([16,12],[21,12]); circle(12,12,.8,true); break;
    case 'dot': circle(12,12,2.35,true); break;
    case 'pointer': path([4,3],[20,11],[13,13],[10,20],[4,3]); break;
    case 'eraser': path([4,14],[13,5],[21,13],[13,21],[10,21],[4,15],[4,14]); path([9,9],[17,17]); path([13,21],[21,21]); break;
    case 'trendLine': path([6,18],[18,6]); nodes([5,19],[19,5]); break;
    case 'rayLine': path([5,19],[20,4]); nodes([5,19],[13,11]); break;
    case 'info': path([5,19],[13,11]); nodes([4,20],[14,10]); pen.strokeRect(15,3,6,5); break;
    case 'angle': path([4,19],[20,19]); path([4,19],[18,5]); ellipse(4,19,8,8,-Math.PI/4,0); break;
    case 'horizontalLine': path([3,12],[9,12]); path([15,12],[21,12]); circle(12,12,2); break;
    case 'horizontalRay': circle(5,12,2);path([7,12],[21,12]); break;
    case 'verticalLine': path([12,3],[12,9]); path([12,15],[12,21]); circle(12,12,2); break;
    case 'parallel': path([4,15],[14,5]); path([10,20],[20,10]); nodes([4,15],[20,10]); break;
    case 'fan': path([5,19],[12,5],[20,19],[5,19],[16,3]); nodes([5,19],[12,5],[20,19]); break;
    case 'fibLevels':
      path([4,5],[20,5]); path([7,9],[20,9]); path([4,13],[19,13]); path([4,17],[17,17]);path([4,21],[20,21]);
      circle(5,9,1.45); circle(19,17,1.45); break;
    case 'timeZones':
      for (const x of [5,10,15,20]) path([x,4],[x,20]);
      circle(10,8,1.6); circle(15,16,1.6); break;
    case 'rings': circle(12,12,8); circle(12,12,5); circle(12,12,2); break;
    case 'spiral':
      pen.beginPath();
      for(let i=0;i<=40;i++){const a=i/4;const r=.75+a*.82;pen.lineTo(11+Math.cos(a)*r,12+Math.sin(a)*r);}
      pen.stroke(); break;
    case 'arcs': ellipse(12,10,8,8,0,Math.PI); ellipse(12,10,4,4,0,Math.PI);nodes([4,10],[20,10]); break;
    case 'grid':
      pen.strokeRect(4,4,16,16); for (const u of [9,15]) {path([u,4],[u,20]);path([4,u],[20,u]);} break;
    case 'nodes': path([4,19],[8,5],[14,14],[17,8],[21,20],[14,14],[4,19]); nodes([4,19],[8,5],[14,14],[17,8],[21,20]); break;
    case 'head': path([3,18],[6,11],[9,16],[12,5],[15,16],[18,11],[21,18]);path([4,18],[20,18]); break;
    case 'wave': path([3,18],[7,11],[11,15],[16,7],[19,11],[22,4]); nodes([7,11],[11,15],[16,7]); break;
    case 'triangle': path([4,19],[7,4],[20,19],[4,19]); nodes([4,19],[7,4],[20,19]); break;
    case 'longPosition':
    case 'shortPosition': {
      for(const y of [5,12,19]) path([8,y],[21,y]);
      nodes([5,5],[5,12],[5,19]);
      const y=name==='longPosition'?9:16;
      const delta=name==='longPosition'?2:-2;
      path([12,y+delta],[15,y],[18,y+delta]); break;
    }
    case 'brush':
      path([7,15],[16,5]); pen.beginPath(); pen.ellipse(17.5,6.5,2.5,3,-.8,0,Math.PI*2); pen.stroke();
      path([19,8],[10,17]); pen.beginPath();pen.moveTo(10,16);pen.quadraticCurveTo(13,20,7,21);pen.quadraticCurveTo(2,22,3,19);pen.quadraticCurveTo(6,19,6,16);pen.quadraticCurveTo(7,14,10,16);pen.stroke(); break;
    case 'highlighter': path([4,17],[14,5],[20,10],[12,20],[4,20],[4,17]); path([6,15],[12,20]); break;
    case 'arrowUpRight': arrow([5,19],[20,4]); break;
    case 'arrowUp': arrow([12,21],[12,3]); break;
    case 'arrowDown': arrow([12,3],[12,21]); break;
    case 'arrowLeft': arrow([21,12],[3,12]); break;
    case 'arrowRight': arrow([3,12],[21,12]); break;
    case 'rectangle': pen.strokeRect(5,6,14,12);nodes([5,6],[19,6],[5,18],[19,18]);break;
    case 'rotatedRectangle': path([3,12],[14,4],[21,13],[10,21],[3,12]);nodes([3,12],[14,4],[21,13],[10,21]);break;
    case 'pathNodes': path([3,17],[8,9],[13,13],[20,5]);nodes([8,9],[13,13]); break;
    case 'circle': circle(12,12,8);circle(12,12,1.5);break;
    case 'ellipse': ellipse(12,12,8,5);nodes([4,12],[20,12]); break;
    case 'polygon': path([5,7],[15,4],[21,13],[13,20],[4,17],[5,7]);nodes([5,7],[21,13],[13,20]);break;
    case 'curve': pen.beginPath();pen.moveTo(4,19);pen.bezierCurveTo(4,3,15,19,20,5);pen.stroke();nodes([4,19],[20,5]);break;
    case 'labelText': path([4,8],[4,5],[20,5],[20,8]);path([12,5],[12,20]);path([8,20],[16,20]);break;
    case 'sticky': path([5,4],[19,4],[19,14],[13,20],[5,20],[5,4]);path([13,20],[13,14],[19,14]);break;
    case 'pin':
      pen.beginPath(); pen.moveTo(12,21);pen.bezierCurveTo(-2,8,6,2,12,3);pen.bezierCurveTo(18,2,26,8,12,21);pen.stroke();circle(12,9,2.5);break;
    case 'callout': path([4,4],[20,4],[20,16],[10,16],[4,20],[4,4]);path([8,8],[16,8]);path([8,12],[14,12]);break;
    case 'tag': path([4,4],[12,4],[21,13],[13,21],[4,12],[4,4]);circle(8,8,1.4);break;
    case 'flag': path([5,21],[5,4],[18,4],[20,9],[17,13],[5,13]);break;
    case 'priceRange': path([4,5],[20,5]);path([4,19],[20,19]);arrow([12,16],[12,8]);break;
    case 'dateRange': path([5,4],[5,20]);path([19,4],[19,20]);arrow([8,12],[16,12]);break;
    case 'ruler': path([4,10],[10,4],[21,15],[15,21],[4,10]);path([7,7],[10,10]);path([11,11],[13,9]);path([15,15],[17,13]);break;
  }
}
