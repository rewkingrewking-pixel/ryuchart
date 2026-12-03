'use strict';

const marketSessions = [
  {name:'Tokyo', zone:'Asia/Tokyo', open:9, close:18, color:'#4b9ce2'},
  {name:'London', zone:'Europe/London', open:8, close:17, color:'#38b49b'},
  {name:'New York', zone:'America/New_York', open:8, close:17, color:'#ec9d50'}
];
const sessionHours = marketSessions.map(s=>new Intl.DateTimeFormat('en-GB',{
  timeZone:s.zone,hour:'2-digit',hourCycle:'h23'
}));
const sessionCalendar = new Map();

function sessionsOnDay(day) {
  const cached=sessionCalendar.get(day);
  if (cached) return cached;
  const weekday=new Date(day*1000).getUTCDay();
  // All three trading windows fall within one UTC calendar day. At UTC noon
  // their local dates match, including during the US/UK DST transition weeks.
  const windows=weekday===0 || weekday===6 ? [] : marketSessions.map((s,i)=>{
    const offset=Number(sessionHours[i].format((day+43200)*1000))-12;
    return {start:day+(s.open-offset)*3600,end:day+(s.close-offset)*3600};
  });
  if (sessionCalendar.size>=512) sessionCalendar.delete(sessionCalendar.keys().next().value);
  sessionCalendar.set(day,windows);
  return windows;
}

// Return a position along a candle, collapsing closed-market gaps between candles.
function sessionBarEdge(time,bars,seconds) {
  let lo=0,hi=bars.length;
  while (lo<hi) {
    const mid=(lo+hi)>>>1;
    if (bars[mid].time<=time) lo=mid+1;
    else hi=mid;
  }
  if (!lo) return -.5;
  const i=lo-1;
  const span=Math.min(seconds,(bars[lo]?.time ?? Infinity)-bars[i].time);
  return i-.5+Math.min(1,(time-bars[i].time)/span);
}

function drawMarketSessions() {
  if (!activeIndicators.includes('sessions') || !indicatorIsVisible('sessions')) return;
  const range=timeScale.getVisibleLogicalRange();
  if (!range) return;
  const seconds=intervals[interval].seconds;
  const first=Math.max(0,Math.floor(range.from)-1), last=Math.min(data.length-1,Math.ceil(range.to)+1);
  if (first>last) return;
  const {width,height}=pane();
  const prefs=indicatorSettings('sessions');
  const lastTime=data[last].time+seconds;
  ctx.save();
  ctx.font='11px system-ui,sans-serif';
  for (let day=Math.floor(data[first].time/86400)*86400;day<lastTime;day+=86400) {
    sessionsOnDay(day).forEach(({start,end},i)=>{
      const plot=prefs.plots[i];
      if (!plot.visible || end<=data[first].time || start>=lastTime) return;
      const left=logicalX(sessionBarEdge(start,data,seconds)),right=logicalX(sessionBarEdge(end,data,seconds));
      const x=Math.max(0,left),w=Math.min(width,right)-x;
      if (w<=0) return;
      const {hex,opacity}=plot.colors[0];
      ctx.fillStyle=alphaColor(hex,opacity/100);
      ctx.fillRect(x,0,w,height);
      if (left>=0 && left<width && opacity>0) {
        ctx.fillStyle=alphaColor(hex,Math.min(1,opacity/28));
        ctx.fillRect(left,0,1,height);
      }
      const name=marketSessions[i].name;
      if (prefs.inputs.labels && w>ctx.measureText(name).width+8) {
        ctx.fillStyle=hex;
        ctx.fillText(name,x+4,height-7-i*13);
      }
    });
  }
  ctx.restore();
}
