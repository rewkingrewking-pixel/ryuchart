'use strict';

const paletteHues = ['#f22c43','#ff9800','#ffe937','#45a84e','#009988','#00b8cf','#2a62ff','#6439ae','#a22cb0','#ed195a'];
function mixColor(hex,other,fraction) {
  const components = colorComponents(hex);
  return toHex(components.map((component,index) => component+(colorComponents(other)[index]-component)*fraction));
}
function colorComponents(hex) {
  return hex.slice(1,7).match(/../g).map(value=>parseInt(value,16));
}
function toHex(values) {
  return '#'+values.map(value=>Math.round(value).toString(16).padStart(2,'0')).join('');
}
function hsvColor(h,s,v) {
  const channel = n => {
    const k = (n+h/60)%6;
    return (v-v*s*Math.max(0,Math.min(k,4-k,1)))*255;
  };
  return toHex([channel(5),channel(3),channel(1)]);
}
function toHsv(hex) {
  const [r,g,b] = colorComponents(hex).map(value=>value/255);
  const v = Math.max(r,g,b), distance = v-Math.min(r,g,b);
  const hue = distance===0?0:v===r?(g-b)/distance:v===g?2+(b-r)/distance:4+(r-g)/distance;
  return {h:(hue*60+360)%360,s:v===0?0:distance/v,v};
}
const colorPalette = [
  ...Array.from({length:10},(_,i)=>toHex(Array(3).fill(255*(9-i)/9))),
  ...paletteHues,
  ...[.74,.55,.36,.16].flatMap(fraction=>paletteHues.map(hex=>mixColor(hex,'#ffffff',fraction))),
  ...[.24,.49].flatMap(fraction=>paletteHues.map(hex=>mixColor(hex,'#000000',fraction)))
];
function parsePaletteValue(value,format,opacity) {
  const text = value.trim();
  if (format==='HEX') {
    return /^#?[0-9a-f]{6}$/i.test(text)?{hex:'#'+text.replace('#','').toLowerCase(),opacity}:null;
  }
  const components = text.replace(/^rgba?\(/i,'').replace(/\)$/,'').split(',').map(value=>value.trim());
  if (components.length!==(format==='RGB'?3:4) || components.some(value=>!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value))) return null;
  const values = components.map(Number);
  if (values.slice(0,3).some(n=>n>255) || (format==='RGBA' && values[3]>1)) return null;
  return {hex:toHex(values.slice(0,3)),opacity:format==='RGBA'?Math.round(values[3]*100):opacity};
}

function colorControl(name,initial,initialOpacity,onChange,options={}) {
  const wrapper = document.createElement('span');
  wrapper.className = 'color-control';
  const trigger = button('',()=>openPalette(),'color-trigger');
  const panel = document.createElement('div');
  panel.className = 'color-popover';
  panel.setAttribute('popover','auto');
  panel.setAttribute('aria-label','เลือกสี '+name);
  trigger.setAttribute('aria-label','เลือกสี '+name);
  trigger.setAttribute('aria-haspopup','dialog');
  if (options.icon) {
    const badge = document.createElement('span');
    badge.className = 'color-badge';
    trigger.className = 'toolbar-icon quick-color-trigger';
    trigger.append(options.icon,badge);
  }
  panel.setAttribute('role','dialog');
  panel.addEventListener('toggle',event=>{if (event.newState==='closed' && !panel.matches(':popover-open')) panel.replaceChildren();});
  wrapper.append(trigger,panel);
  let hex = initial, opacity = initialOpacity;
  let customColors = [];
  try { customColors = JSON.parse(localStorage.getItem('planner-custom-colors')) ?? []; } catch {}
  function apply(next,alpha) {
    hex = next;
    opacity = alpha;
    trigger.style.setProperty('--swatch',alphaColor(hex,opacity/100));
    onChange(hex,opacity);
  }
  trigger.style.setProperty('--swatch',alphaColor(hex,opacity/100));

  function input(type,label) {
    const el = document.createElement('input');
    el.type = type;
    el.setAttribute('aria-label',label);
    return el;
  }
  function details(label) {
    const el = document.createElement('div');
    el.className = 'color-caption';
    el.textContent = label;
    return el;
  }
  function position() {
    const bounds = trigger.getBoundingClientRect();
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    panel.style.left = Math.max(8,Math.min(innerWidth-width-8,bounds.right-width))+'px';
    panel.style.top = Math.max(8,Math.min(innerHeight-height-8,bounds.bottom+6))+'px';
  }
  function openPalette() {
    if (panel.matches(':popover-open')) { panel.hidePopover(); return; }
    options.onOpen?.();
    presets();
    panel.showPopover();
    position();
  }
  function presets() {
    const grid = document.createElement('div');
    grid.className = 'color-grid';
    for (const color of [...colorPalette,...customColors]) {
      const control = button('',() => {
        apply(color,opacity);
        grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
        control.setAttribute('aria-pressed','true');
      },'color-chip');
      control.style.setProperty('--swatch',color);
      control.title = color;
      control.setAttribute('aria-label',color);
      control.setAttribute('aria-pressed',hex===color);
      grid.append(control);
    }
    const row = document.createElement('div');
    row.className = 'alpha-row';
    const slider = input('range','ความทึบ');
    const number = input('number','ความทึบ (%)');
    for (const el of [slider,number]) {
      el.min=0; el.max=100; el.step=1; el.value=opacity;
      el.addEventListener('input',() => {
        if (!el.value || !el.validity.valid) return;
        slider.value=el.value;
        number.value=el.value;
        apply(hex,Number(el.value));
      });
    }
    row.append(slider,number);
    panel.replaceChildren(grid,button('＋ สีที่กำหนดเอง',custom,'color-custom'),details('ความทึบ (%)'),row);
  }
  function custom() {
    let state = toHsv(hex);
    let customOpacity = opacity;
    let format = 'HEX';
    const square = document.createElement('div');
    square.className = 'sv-square';
    square.setAttribute('aria-hidden','true');
    const pointer = document.createElement('span');
    square.append(pointer);
    const hue = input('range','เฉดสี');
    hue.className = 'hue-slider';
    hue.min=0; hue.max=359; hue.step=1;
    const entry = input('text','ค่าสี');
    const preview = document.createElement('span');
    preview.className = 'color-chip';
    const textRow = document.createElement('div');
    textRow.className = 'color-entry';
    textRow.append(preview,entry);
    const modes = document.createElement('div');
    modes.className = 'color-formats';
    function selectFormat(value) {
      if (!entry.reportValidity()) return;
      format = value;
      for (const control of modes.children) control.setAttribute('aria-pressed',control.textContent===format);
      refresh(true);
    }
    for (const value of ['HEX','RGB','RGBA']) {
      const control = button(value,()=>selectFormat(value),'outline');
      control.setAttribute('aria-pressed',value===format);
      modes.append(control);
    }
    function refresh(writeValue) {
      hue.value=state.h;
      square.style.setProperty('--hue',hsvColor(state.h,1,1));
      pointer.style.left=(state.s*100)+'%';
      pointer.style.top=((1-state.v)*100)+'%';
      const color = hsvColor(state.h,state.s,state.v);
      preview.style.setProperty('--swatch',alphaColor(color,customOpacity/100));
      if (writeValue) {
        const rgb = colorComponents(color);
        entry.value = format==='HEX'?color:format==='RGB'?rgb.join(', '):[...rgb,customOpacity/100].join(', ');
        entry.setCustomValidity('');
      }
    }
    function pick(event) {
      const bounds = square.getBoundingClientRect();
      state.s=Math.max(0,Math.min(1,(event.clientX-bounds.left)/bounds.width));
      state.v=1-Math.max(0,Math.min(1,(event.clientY-bounds.top)/bounds.height));
      refresh(true);
    }
    square.addEventListener('pointerdown',event=>{square.setPointerCapture(event.pointerId);pick(event);});
    square.addEventListener('pointermove',event=>{if (square.hasPointerCapture(event.pointerId)) pick(event);});
    hue.addEventListener('input',()=>{state.h=Number(hue.value);refresh(true);});
    entry.addEventListener('input',()=>{
      const parsed=parsePaletteValue(entry.value,format,customOpacity);
      entry.setCustomValidity(parsed?'':'ตรวจรูปแบบ '+format);
      if (!parsed) return;
      state=toHsv(parsed.hex);
      customOpacity=parsed.opacity;
      refresh(false);
    });
    const back = button('กลับไปพาเล็ต',()=>{presets();position();},'color-custom');
    const add = button('ใช้สีนี้',()=>{
      if (!entry.reportValidity()) return;
      const next = hsvColor(state.h,state.s,state.v);
      customColors = [...new Set([next,...customColors])].slice(0,10);
      try { localStorage.setItem('planner-custom-colors',JSON.stringify(customColors)); } catch {}
      apply(next,customOpacity);
      panel.hidePopover();
      trigger.focus();
    },'primary');
    entry.addEventListener('keydown',event=>{
      if (event.key==='Enter') {event.preventDefault();add.click();}
    });
    panel.replaceChildren(details('สีที่กำหนดเอง'),square,hue,textRow,modes,add,back);
    refresh(true);
    position();
  }
  return wrapper;
}
