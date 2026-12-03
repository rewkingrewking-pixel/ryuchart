'use strict';

const periodSections = [
  ['SECONDS', 's', [1,5,10,15,30,45]],
  ['MINUTES', 'm', [1,2,3,5,10,15,30,45]],
  ['HOURS', 'h', [1,2,3,4,12]],
  ['DAYS', 'DWM', ['1D','1W','1M','3M','6M','12M']]
];
const defaultTimeframeFavorites = ['5s','1m','5m','15m','1h','4h','1D'];
const periodUnits = {
  s:{name:'second',seconds:1,max:59},
  m:{name:'minute',seconds:60,max:1440},
  h:{name:'hour',seconds:3600,max:24},
  D:{name:'day',seconds:86400,max:365},
  W:{name:'week',seconds:604800,max:52},
  M:{name:'month',seconds:null,max:12}
};
const intervals = Object.create(null);
const presetTimeframes = new Set();
let customTimeframes = [];
let favoriteTimeframes = [...defaultTimeframeFavorites];
const collapsedPeriods = new Set();
const monday = Date.UTC(1970,0,5)/1000;

function addTimeframe(code) {
  if (typeof code !== 'string') return false;
  if (Object.hasOwn(intervals,code)) return true;
  const match = /^([1-9]\d{0,3})([smhDWM])$/.exec(code);
  if (!match) return false;
  const count = Number(match[1]);
  const unit = match[2];
  const spec = periodUnits[unit];
  if (count > spec.max) return false;
  intervals[code] = {count,unit,seconds:spec.seconds === null ? null : count*spec.seconds};
  return true;
}

for (const [,unit,values] of periodSections) {
  for (const value of values) {
    const code = typeof value === 'number' ? value+unit : value;
    addTimeframe(code);
    presetTimeframes.add(code);
  }
}

function registerCustomTimeframe(code) {
  if (!addTimeframe(code)) return false;
  if (!presetTimeframes.has(code) && !customTimeframes.includes(code)) customTimeframes.push(code);
  return true;
}

function restoreTimeframes(state, requested) {
  if (Array.isArray(state.customTimeframes)) {
    for (const code of state.customTimeframes) registerCustomTimeframe(code);
  }
  registerCustomTimeframe(state.interval);
  registerCustomTimeframe(requested);
  if (Array.isArray(state.favoriteTimeframes)) {
    favoriteTimeframes = [...new Set(state.favoriteTimeframes.filter(code => Object.hasOwn(intervals, code)))];
  }
}

function monthIndex(time) {
  const date = new Date(time*1000);
  return (date.getUTCFullYear()-1970)*12+date.getUTCMonth();
}
function monthTime(index) {
  return Date.UTC(1970,index,1)/1000;
}
function periodStart(time,tf) {
  const {count,unit,seconds} = intervals[tf];
  if (unit==='M') return monthTime(Math.floor(monthIndex(time)/count)*count);
  const offset = unit==='W' ? monday : 0;
  return offset + Math.floor((time-offset)/seconds)*seconds;
}
function nextBarTime(time,tf,steps=1) {
  const {unit,count,seconds} = intervals[tf];
  if (unit==='M') return monthTime(monthIndex(time)+steps*count);
  return time+steps*seconds;
}
function timeLogical(time,bars=data,tf=interval) {
  if (isLiveMarket() && time>bars[0].time && time<=bars.at(-1).time) {
    let first=0,last=bars.length-1;
    while (last-first>1) {
      const middle=Math.floor((first+last)/2);
      if (bars[middle].time<time) first=middle;
      else last=middle;
    }
    return first+(time-bars[first].time)/(bars[last].time-bars[first].time);
  }
  const afterLast = isLiveMarket() && time>bars.at(-1).time;
  const origin = afterLast ? bars.at(-1).time : bars[0].time;
  const originIndex = afterLast ? bars.length-1 : 0;
  const {unit,count,seconds} = intervals[tf];
  if (unit!=='M') return originIndex+(time-origin)/seconds;
  const left = periodStart(time,tf);
  const whole = (monthIndex(left)-monthIndex(origin))/count;
  return originIndex+whole+(time-left)/(nextBarTime(left,tf)-left);
}
function logicalTime(index,bars=data,tf=interval) {
  const whole=Math.floor(index);
  if (isLiveMarket() && whole>=0 && whole<bars.length-1) {
    const left=bars[whole].time;
    return left+(index-whole)*(bars[whole+1].time-left);
  }
  const afterLast = isLiveMarket() && index>=bars.length-1;
  const origin = afterLast ? bars.at(-1).time : bars[0].time;
  const originIndex = afterLast ? bars.length-1 : 0;
  const {unit,seconds} = intervals[tf];
  if (unit!=='M') return origin+(index-originIndex)*seconds;
  const start = nextBarTime(origin,tf,whole-originIndex);
  return start+(index-whole)*(nextBarTime(start,tf)-start);
}

function aggregateCandles(bars,tf) {
  const result = [];
  for (const bar of bars) {
    const last = result.at(-1);
    if (!last || bar.time >= nextBarTime(last.time,tf)) {
      result.push({...bar,time:periodStart(bar.time,tf)});
    } else {
      last.high=Math.max(last.high,bar.high);
      last.low=Math.min(last.low,bar.low);
      last.close=bar.close;
      last.volume=last.volume==null || bar.volume==null ? null : last.volume+bar.volume;
    }
  }
  return result;
}
function timeframeLabel(code) {
  const {unit,count}=intervals[code];
  return count+' '+periodUnits[unit].name+(count===1?'':'s');
}
function sortTimeframes(a,b) {
  const units=Object.keys(periodUnits);
  const first=intervals[a];
  const second=intervals[b];
  return units.indexOf(first.unit)-units.indexOf(second.unit) || first.count-second.count;
}

function supportsSecondTimeframes(market=symbol) {
  return market===derivMarket || isPepperstoneMarket(market);
}

function timeframeAvailable(code,market=symbol) {
  const tf=intervals[code];
  return !!tf && (tf.unit!=='s' || supportsSecondTimeframes(market));
}

function selectTimeframe(code) {
  if (!timeframeAvailable(code)) return;
  $('tf-menu').hidePopover();
  if (code!==interval) changeMarket(symbol,code);
  $('all-timeframes').focus({preventScroll:true});
}

let renderedTabsKey;
function renderTabs() {
  const quick = [...new Set([...favoriteTimeframes,interval])].filter(code=>timeframeAvailable(code)).sort(sortTimeframes);
  const key = interval + '|' + quick.join(',');
  if (key === renderedTabsKey) return;
  renderedTabsKey = key;
  $('intervals').replaceChildren(...quick.map(code => {
    const el = button(code, () => selectTimeframe(code));
    el.setAttribute('aria-pressed',code===interval);
    el.title=timeframeLabel(code);
    return el;
  }));
  const active = $('intervals').querySelector('[aria-pressed="true"]');
  if (active) $('intervals').scrollLeft=Math.max(0,active.offsetLeft-$('intervals').offsetLeft-$('intervals').clientWidth+active.offsetWidth);
}

function renderTimeframeMenu() {
  const menu = $('tf-menu');
  const offset = menu.scrollTop;
  const add = button('เพิ่มกรอบเวลาเอง…', () => {
    menu.hidePopover();
    $('timeframe-custom-count').value= '';
    const canUseSeconds=supportsSecondTimeframes();
    const secondsOption=$('timeframe-custom-seconds');
    secondsOption.hidden=!canUseSeconds;
    secondsOption.disabled=!canUseSeconds;
    if (!canUseSeconds && $('timeframe-custom-unit').value==='s') $('timeframe-custom-unit').value='m';
    updateCustomTimeframeLimit();
    $('timeframe-dialog').showModal();
  }, 'tf-custom-button');
  add.prepend(plannerIcon('plus'));
  const sections = periodSections.flatMap(([label,units]) => {
    const rows = Object.keys(intervals).filter(code => units.includes(intervals[code].unit) && timeframeAvailable(code)).sort(sortTimeframes);
    if (!rows.length) return [];
    const section = document.createElement('details');
    section.open = !collapsedPeriods.has(label);
    const heading = document.createElement('summary');
    heading.textContent = label;
    heading.append(plannerIcon('chevronDown'));
    heading.addEventListener('click', () => {
      if (section.open) collapsedPeriods.add(label);
      else collapsedPeriods.delete(label);
    });
    const content = rows.map(code => {
      const row = document.createElement('div');
      row.className = 'tf-row';
      const name = timeframeLabel(code);
      const choose = button(name, () => selectTimeframe(code), 'tf-choice');
      choose.setAttribute('aria-pressed', code===interval);
      const favorite = favoriteTimeframes.includes(code);
      const star = button(favorite ? '★' : '☆', () => {
        favoriteTimeframes = favorite ? favoriteTimeframes.filter(entry => entry!==code) : [...favoriteTimeframes,code];
        if (!persist()) showChartMessage('เบราว์เซอร์นี้บันทึกรายการโปรดไม่ได้');
        renderTabs();
        renderTimeframeMenu();
        menu.querySelector('[data-timeframe-star="'+code+'"]')?.focus({preventScroll:true});
      }, 'tf-star');
      star.dataset.timeframeStar=code;
      star.setAttribute('aria-pressed',favorite);
      star.setAttribute('aria-label',(favorite?'นำออกจากรายการโปรด ':'เพิ่มในรายการโปรด ')+name);
      row.classList.toggle('selected',code===interval);
      row.append(choose,star);
      return row;
    });
    section.append(heading,...content);
    return section;
  });
  menu.replaceChildren(add,...sections);
  menu.scrollTop=offset;
}

function updateCustomTimeframeLimit() {
  const unit = $('timeframe-custom-unit').value;
  const field = $('timeframe-custom-count');
  field.max = periodUnits[unit]?.max ?? periodUnits.m.max;
  $('timeframe-custom-limit').textContent = 'ใส่จำนวนเต็มตั้งแต่ 1 ถึง '+field.max;
}

function initTimeframes() {
  const trigger=$('all-timeframes');
  const menu=$('tf-menu');
  anchorMenu(menu,trigger);
  menu.addEventListener('beforetoggle', event => {
    if (event.newState==='open') renderTimeframeMenu();
  });
  const dialog=$('timeframe-dialog');
  $('timeframe-custom-cancel').addEventListener('click',() => {dialog.close();trigger.focus();});
  $('timeframe-custom-unit').addEventListener('change',updateCustomTimeframeLimit);
  $('timeframe-custom-form').addEventListener('submit',event => {
    event.preventDefault();
    const code=$('timeframe-custom-count').valueAsNumber+$('timeframe-custom-unit').value;
    if (code.endsWith('s') && !supportsSecondTimeframes()) return;
    if (!registerCustomTimeframe(code)) return;
    dialog.close();
    selectTimeframe(code);
  });
}
