'use strict';

const angleDrawingTools = new Set(['trend','rayLine','extendedLine','infoLine','angle','arrow']);
let drawingPointer = null;
let drawingPress = null;
let suppressDrawingContextMenu = false;

function effectiveSnap(modifiers) {
  return modifiers?.ctrlKey || modifiers?.metaKey ? snapStrength : 'off';
}

function alignDrawingPoint(anchor, point, raw, type) {
  const origin = coord(anchor);
  const target = coord(point);
  const dx = raw.x-origin.x;
  const dy = raw.y-origin.y;
  if (!dx && !dy) return {...anchor};

  const square = type==='rectangle';
  const octant = Math.round(Math.atan2(dy,dx)/(Math.PI/4));
  const dirX = square ? Math.sign(dx || 1) : Math.round(Math.cos(octant*Math.PI/4));
  const dirY = square ? Math.sign(dy || 1) : Math.round(Math.sin(octant*Math.PI/4));
  if (!dirY) return {time:point.time, price:anchor.price};
  if (!dirX) return {time:anchor.time, price:point.price};

  const width = (target.x-origin.x)*dirX;
  const height = (target.y-origin.y)*dirY;
  // When both modifiers are held, keep the candle's time if it lies in the chosen direction.
  const size = point!==raw.point && width>0 ? width : square
    ? Math.max(Math.abs(dx),Math.abs(dy)) : Math.max(0,(width+height)/2);
  const aligned = pointAt(origin.x+size*dirX, origin.y+size*dirY);
  if (!aligned) return point;
  if (point!==raw.point && width>0) aligned.time=point.time;
  return aligned;
}

function drawingPointAt(x,y,modifiers,type,anchor) {
  const point = pointAt(x,y);
  if (!point) return null;
  if (isProfile(type)) return {...point,time:nearestBar(point.time)};

  const snapped = placementPoint(point,y,effectiveSnap(modifiers));
  if (!anchor || !modifiers.shiftKey || (type!=='rectangle' && !angleDrawingTools.has(type))) return snapped;
  return alignDrawingPoint(anchor,snapped,{point,x,y},type);
}

function movePoint(point,dx,dy) {
  const {x,y} = coord(point);
  const moved = pointAt(x+dx,y+dy);
  if (!moved) return point;
  return {time:dx ? moved.time : point.time, price:dy ? moved.price : point.price};
}

function drawingPointerState(event,x,y) {
  return {x,y,id:event.pointerId,altKey:event.altKey,shiftKey:event.shiftKey,ctrlKey:event.ctrlKey,metaKey:event.metaKey};
}

function refreshDrawingModifier(event) {
  if (!['Shift','Control','Meta'].includes(event.key)) return false;
  if (!drawingPointer || (!drag && isCursor(tool))) return true;
  drawingPointer = {...drawingPointer,shiftKey:event.shiftKey,ctrlKey:event.ctrlKey,metaKey:event.metaKey};
  updateDrawingPointer(drawingPointer);
  return true;
}
