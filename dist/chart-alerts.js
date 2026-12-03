'use strict';

const alertConditions = {crossing:'Crossing',up:'Crossing Up',down:'Crossing Down'};
let alertAudio = null;
let alertWorker;
let alertEdit = null;
let alertSerial = 0;
let expiryTime = null;
let expiryTimer = null;
let selectedChartAlert = null;
let chartAlertPress = null;
let chartAlertTag = null;

function alertsFor(market=symbol) {
  return priceAlerts[market] ?? [];
}
function alertPriceText(price) {
  return price.toLocaleString('en-US',{minimumFractionDigits:chartDigits(),maximumFractionDigits:Math.max(8,chartDigits())});
}
function alertCaption(market,alert) {
  return market+' '+alertConditions[alert.condition]+' '+alertPriceText(alert.price);
}
function alertExpired(alert,now=Date.now()) {
  return alert.expiresAt !== null && alert.expiresAt <= now;
}
function chartAlertAt(y) {
  let match = null;
  let distance = 6;
  for (const alert of alertsFor()) {
    if (alertExpired(alert)) continue;
    const position = series.priceToCoordinate(alert.price);
    if (position===null) continue;
    const gap = Math.abs(position-y);
    if (gap<distance) {
      match=alert;
      distance=gap;
    }
  }
  return match;
}

function selectChartAlert(id=null) {
  if (selectedChartAlert===id) return;
  selectedChartAlert=id;
  schedule();
}

function beginChartAlertDrag(event,x,y) {
  const canSelect = isCursor(tool) && tool!=='eraser' && !event.ctrlKey && !event.metaKey && !event.shiftKey;
  const alert = canSelect ? chartAlertAt(y) : null;
  if (!alert || selectedChartAlert!==alert.id) selectChartAlert();
  if (!alert) return false;
  chartAlertPress = {market:symbol,id:alert.id,pointerId:event.pointerId,x,y,price:alert.price,draftPrice:null};
  block(event);
  stage.setPointerCapture(event.pointerId);
  return true;
}

function moveChartAlertDrag(event,y) {
  const press = chartAlertPress;
  if (!press || press.pointerId!==event.pointerId) return false;
  block(event);
  const delta = y-press.y;
  if (press.draftPrice===null && Math.abs(delta)<6) return true;
  const origin = series.priceToCoordinate(press.price);
  if (origin===null) return true;
  const target = Math.max(1,Math.min(pane().height-1,origin+delta));
  const price = series.coordinateToPrice(target);
  if (Number.isFinite(price) && price>0) {
    const rounded = delta===0 ? press.price : Number(price.toFixed(chartDigits()));
    if (rounded>0) press.draftPrice=rounded;
  }
  schedule();
  return true;
}

function cancelChartAlertDrag() {
  if (!chartAlertPress) return;
  const {pointerId} = chartAlertPress;
  chartAlertPress = null;
  if (stage.hasPointerCapture(pointerId)) stage.releasePointerCapture(pointerId);
  schedule();
}

function finishChartAlertDrag(event,cancelled=false) {
  const press = chartAlertPress;
  if (!press || press.pointerId!==event.pointerId) return false;
  if (cancelled) {
    cancelChartAlertDrag();
    return true;
  }
  const {x,y} = eventPoint(event);
  moveChartAlertDrag(event,y);
  cancelChartAlertDrag();
  const items = alertsFor(press.market);
  const alert = items.find(item=>item.id===press.id);
  if (press.market!==symbol || !alert || alertExpired(alert)) return true;
  if (press.draftPrice!==null) {
    if (press.draftPrice!==alert.price) {
      const next = {...alert,price:press.draftPrice,lastTriggeredAt:null};
      priceAlerts[press.market] = items.map(item=>item===alert?next:item);
      const savedOk = persist();
      showChartMessage(savedOk?'ย้ายการแจ้งเตือนไปที่ '+alertPriceText(next.price):'ย้ายการแจ้งเตือนแล้ว แต่เบราว์เซอร์บันทึกไว้ครั้งถัดไปไม่ได้');
    }
  } else if (inPane(x,y) && Math.hypot(x-press.x,y-press.y)<6 && chartAlertAt(y)?.id===press.id) {
    selectChartAlert(alert.id);
  }
  return true;
}

function alertDeleteButton(market,alert,className) {
  const remove = button('',()=>removeChartAlert(market,alert.id),className);
  remove.title = 'ลบการแจ้งเตือน '+alertCaption(market,alert);
  remove.setAttribute('aria-label',remove.title);
  remove.append(plannerIcon('remove'));
  return remove;
}

function renderChartAlertTag(alert,y) {
  const layer = $('chart-alert-labels');
  if (!alert) {
    if (chartAlertTag) layer.replaceChildren();
    chartAlertTag=null;
    return;
  }
  const caption = alertCaption(symbol,alert);
  if (chartAlertTag?.alert!==alert || chartAlertTag.caption!==caption) {
    const row = document.createElement('div');
    row.className = 'chart-alert-tag';
    const edit = button(caption,()=>openPriceAlert(alert.price,alert.id),'chart-alert-edit');
    edit.title = caption;
    row.append(edit,alertDeleteButton(symbol,alert,'chart-alert-remove'));
    chartAlertTag = {row,alert,caption};
    layer.replaceChildren(row);
  }
  chartAlertTag.row.style.top = y+'px';
}

function renderChartAlerts() {
  const active = alertsFor().filter(alert=>!alertExpired(alert));
  let selected = null;
  let selectedY;
  const {width,height} = pane();
  ctx.save();
  ctx.strokeStyle = themeSwatches[workspaceTheme].text;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = 1;
  ctx.setLineDash([5,5]);
  for (const alert of active) {
    const draft = chartAlertPress?.market===symbol && chartAlertPress.id===alert.id ? chartAlertPress.draftPrice : null;
    const y = series.priceToCoordinate(draft ?? alert.price);
    if (!Number.isFinite(y) || y<0 || y>=height) continue;
    line({x:0,y},{x:width,y});
    ctx.beginPath();
    ctx.moveTo(width-6,y-4);
    ctx.lineTo(width,y);
    ctx.lineTo(width-6,y+4);
    ctx.closePath();
    ctx.fill();
    if (alert.id===selectedChartAlert && draft===null) {
      selected = alert;
      selectedY = y;
    }
  }
  ctx.restore();
  renderChartAlertTag(selected,selectedY);
  watchAlertExpiration(active);
}

function watchAlertExpiration(active) {
  const nearest = active.reduce((next,alert)=>alert.expiresAt===null ? next : Math.min(next,alert.expiresAt),Infinity);
  const next = Number.isFinite(nearest) ? nearest : null;
  if (next===expiryTime) return;
  clearTimeout(expiryTimer);
  expiryTime = next;
  if (next===null) return;
  expiryTimer = setTimeout(()=>{
    expiryTime=null;
    if ($('alert-dialog').open) paintAlerts();
    schedule();
  },Math.max(1,Math.min(2147483647,next-Date.now())));
}

function paintAlerts() {
  const market = alertEdit?.market ?? symbol;
  const alerts = alertsFor(market);
  $('alert-items').hidden = !alerts.length;
  $('alert-list').replaceChildren(...alerts.map(alert=>{
    const row = document.createElement('div');
    row.className = 'object-list-row';
    const caption = alertCaption(market,alert)+(alertExpired(alert)?' · หมดอายุ':'');
    row.append(document.createTextNode(caption),alertDeleteButton(market,alert,'outline chart-alert-remove'));
    return row;
  }));
}

function openPriceAlert(price,id=null) {
  const dialog = $('alert-dialog');
  if (!data.length || dialog.open) return;
  const alert = alertsFor().find(entry=>entry.id===id);
  alertEdit = {market:symbol,id:alert?.id ?? null,zoneOffset:chartZone().offset};
  $('alert-symbol').textContent = symbol;
  $('alert-condition').value = alert?.condition ?? 'crossing';
  $('alert-price').value = String(alert?.price ?? price);
  $('alert-trigger').value = alert?.trigger ?? 'once';
  $('alert-expires').value = alert?.expiresAt ? chartDateInput(alert.expiresAt/1000) : '';
  $('alert-zone').textContent = 'ไม่ระบุวันหมดอายุได้ · '+chartZone().label;
  $('alert-message').value = alert?.message ?? '';
  $('alert-message').placeholder = alertCaption(symbol,{condition:$('alert-condition').value,price});
  $('alert-toast').checked = alert?.toast ?? true;
  $('alert-system').checked = alert ? alert.system===true : true;
  $('alert-test-result').textContent = '';
  $('alert-sound-enabled').checked = alert ? alert.sound ?? alertSound : true;
  $('alert-error').textContent = '';
  $('alert-feed-note').textContent = symbol===binanceMarket
    ? 'ตรวจราคาซื้อขายจาก Binance Spot ขณะเปิดกราฟสด'
    : symbol===derivMarket ? 'ตรวจราคา XAU/USD จาก Deriv ขณะเปิดกราฟสด'
    : isPepperstoneMarket() ? 'ตรวจราคา Bid ของ cTrader ขณะเปิดกราฟสด'
    : 'แจ้งเตือนระหว่างเล่น Bar Replay ในเดโมนี้';
  $('alert-submit').textContent = alert ? 'บันทึกการแจ้งเตือน' : 'สร้างการแจ้งเตือน';
  paintAlerts();
  dialog.showModal();
}

function removeChartAlert(market,id) {
  const items = alertsFor(market);
  priceAlerts[market] = items.filter(alert=>alert.id!==id);
  if (market===symbol && selectedChartAlert===id) selectChartAlert();
  persist();
  if (alertEdit?.market===market && alertEdit.id===id) $('alert-dialog').close();
  else if ($('alert-dialog').open) paintAlerts();
  schedule();
  showChartMessage('ลบการแจ้งเตือนแล้ว');
}

function saveChartAlert(event) {
  event.preventDefault();
  if (!alertEdit) return;
  const {market,id,zoneOffset} = alertEdit;
  const price = $('alert-price').valueAsNumber;
  const condition = $('alert-condition').value;
  if (!Number.isFinite(price) || price<=0 || !Object.hasOwn(alertConditions,condition)) return;
  const until = $('alert-expires').value;
  const expiresAt = until ? Date.parse(until+'Z')-zoneOffset*3600000 : null;
  if (until && (!Number.isFinite(expiresAt) || expiresAt<=Date.now())) {
    $('alert-error').textContent = 'เลือกวันและเวลาหมดอายุในอนาคต';
    return;
  }
  const toast = $('alert-toast').checked;
  const sound = $('alert-sound-enabled').checked;
  const system = $('alert-system').checked;
  if (!toast && !sound && !system) {
    $('alert-error').textContent = 'เลือกวิธีแจ้งเตือนอย่างน้อยหนึ่งแบบ';
    return;
  }
  const items = alertsFor(market);
  const previous = items.find(alert=>alert.id===id);
  const next = {
    id:id ?? Date.now()+'-'+(++alertSerial),price,condition,expiresAt,toast,sound,system,
    trigger:$('alert-trigger').value,message:$('alert-message').value.trim(),
    lastTriggeredAt:previous?.price===price && previous.condition===condition ? previous.lastTriggeredAt : null
  };
  priceAlerts[market] = previous ? items.map(alert=>alert===previous?next:alert) : [...items,next];
  alertSound = sound;
  const savedOk = persist();
  if (sound) enableAlertAudio();
  if (system) {
    requestAlertPermission().then(status=>{
      if (status!=='granted') showChartMessage(alertPermissionMessage(status));
    });
  }
  $('alert-dialog').close();
  schedule();
  showChartMessage(savedOk?'บันทึกการแจ้งเตือน '+alertCaption(market,next):'เพิ่มการแจ้งเตือนแล้ว แต่เบราว์เซอร์บันทึกไว้ครั้งถัดไปไม่ได้');
}

function matchesAlert(alert,bar,previousClose) {
  if (alert.condition==='up') return previousClose<alert.price && bar.high>=alert.price;
  if (alert.condition==='down') return previousClose>alert.price && bar.low<=alert.price;
  return alert.price>=Math.min(bar.low,previousClose) && alert.price<=Math.max(bar.high,previousClose);
}

function checkReplayAlerts(previous,current) {
  if (isLiveMarket()) return;
  const alerts = alertsFor();
  if (!alerts.length) return;
  const now = Date.now();
  const triggered = new Map();
  for (let i=previous+1;i<=current;i++) {
    const bar = fullData[i];
    const close = fullData[i-1]?.close ?? bar.open;
    for (const alert of alerts) {
      if (alertExpired(alert,now) || bar.time<=alert.lastTriggeredAt || (alert.trigger==='once' && triggered.has(alert))) continue;
      if (matchesAlert(alert,bar,close)) {
        triggered.set(alert,bar.time);
      }
    }
  }
  fireChartAlerts(alerts,triggered);
}
function checkLivePriceAlerts(previous,price,time) {
  if (previous===price) return;
  const alerts=alertsFor();
  const now=Date.now();
  const candleStart=periodStart(time,interval);
  const triggered=new Map();
  for (const alert of alerts) {
    if (alertExpired(alert,now) || alert.lastTriggeredAt!==null && alert.lastTriggeredAt>=candleStart) continue;
    const crossUp=previous<alert.price && price>=alert.price;
    const crossDown=previous>alert.price && price<=alert.price;
    if ((crossUp && alert.condition!=='down') || (crossDown && alert.condition!=='up')) triggered.set(alert,time);
  }
  if (triggered.size) fireChartAlerts(alerts,triggered);
}
function fireChartAlerts(alerts,triggered) {
  if (!triggered.size) return;
  priceAlerts[symbol] = alerts.filter(alert=>alert.trigger!=='once' || !triggered.has(alert)).map(alert=>
    triggered.has(alert) ? {...alert,lastTriggeredAt:triggered.get(alert)} : alert);
  persist();
  let soundPlayed=false;
  for (const alert of triggered.keys()) {
    const caption=alertCaption(symbol,alert);
    const sound=alert.sound ?? alertSound;
    const preferSystemSound=alert.system && (!!window.tradePlannerDesktop || document.hidden || alertAudio?.state!=='running');
    if (sound && !preferSystemSound && !soundPlayed) soundPlayed=playAlertSound();
    const notice=alert.toast || alert.system
      ? showAlertNotice(caption,alert.message)
      : null;
    if (alert.system) {
      sendSystemAlert('Trade Planner',alert.message ? caption+' · '+alert.message : caption,sound && preferSystemSound)
        .then(sent=>{
          if (sound && preferSystemSound && !sent && !soundPlayed) soundPlayed=playAlertSound();
          if (sound && !soundPlayed && (!sent || !preferSystemSound) && notice) addAlertSoundButton(notice);
        });
    } else if (sound && !soundPlayed) {
      addAlertSoundButton(notice ?? showAlertNotice(caption,alert.message));
    }
  }
  schedule();
}

function showAlertNotice(caption,message) {
  const list=$('alert-notices');
  const card=document.createElement('article');
  card.className='alert-notice';
  const title=document.createElement('strong');
  title.textContent=caption;
  const close=button('×',()=>{
    card.remove();
    list.hidden=!list.children.length;
  },'icon-button alert-notice-close');
  close.setAttribute('aria-label','ปิดการแจ้งเตือน');
  card.append(title,close);
  if (message) {
    const detail=document.createElement('p');
    detail.textContent=message;
    card.append(detail);
  }
  list.append(card);
  if (list.children.length>5) list.firstElementChild.remove();
  list.hidden=false;
  return card;
}

function addAlertSoundButton(notice) {
  const listen=button('เปิดเสียง',async ()=>{
    await enableAlertAudio();
    if (playAlertSound()) listen.remove();
    else listen.textContent='ลองเปิดเสียงอีกครั้ง';
  },'outline alert-notice-sound');
  notice.append(listen);
}

function playAlertTone() {
  const start=alertAudio.currentTime;
  for (const [offset,frequency] of [[0,740],[.22,990]]) {
    const tone=alertAudio.createOscillator();
    const gain=alertAudio.createGain();
    const when=start+offset;
    tone.frequency.value=frequency;
    gain.gain.setValueAtTime(.001,when);
    gain.gain.exponentialRampToValueAtTime(.25,when+.02);
    gain.gain.exponentialRampToValueAtTime(.001,when+.2);
    tone.connect(gain);
    gain.connect(alertAudio.destination);
    tone.addEventListener('ended',()=>{tone.disconnect();gain.disconnect();},{once:true});
    tone.start(when);
    tone.stop(when+.21);
  }
}

function waitForAlertDelivery(promise,ms) {
  let timer;
  const deadline=new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(new Error('Alert delivery timed out')),ms);
  });
  return Promise.race([promise,deadline]).finally(()=>clearTimeout(timer));
}

async function enableAlertAudio() {
  const Audio=window.AudioContext || window.webkitAudioContext;
  if (!Audio) return false;
  try {
    alertAudio ??= new Audio();
    if (alertAudio.state!=='running') await waitForAlertDelivery(alertAudio.resume(),1000);
    return alertAudio.state==='running';
  } catch {
    return false;
  }
}

function playAlertSound() {
  if (alertAudio?.state!=='running') return false;
  try {
    playAlertTone();
    return true;
  } catch {
    return false;
  }
}

async function requestAlertPermission() {
  if (window.tradePlannerDesktop) return 'granted';
  if (!window.Notification) return 'unsupported';
  try {
    return Notification.permission==='default' ? await Notification.requestPermission() : Notification.permission;
  } catch {
    return 'unsupported';
  }
}

function alertPermissionMessage(status) {
  if (status==='denied') return 'เปิดสิทธิ์การแจ้งเตือนของเว็บไซต์นี้ในการตั้งค่าเบราว์เซอร์ แล้วลองใหม่';
  if (status==='granted') return window.tradePlannerDesktop
    ? 'ตรวจสิทธิ์ Trade Planner ใน System Settings → Notifications'
    : 'เบราว์เซอร์อนุญาตแล้ว แต่ส่งป๊อปอัปบนเครื่องไม่ได้';
  if (status==='default') return 'กดอนุญาตเมื่อเบราว์เซอร์ถามสิทธิ์การแจ้งเตือน';
  return 'เปิดลิงก์กราฟใน Chrome หรือ Safari แล้วกดทดสอบอีกครั้ง เบราว์เซอร์นี้ยังส่งป๊อปอัปบนเครื่องไม่ได้';
}

async function sendSystemAlert(title,body,sound=false) {
  if (window.tradePlannerDesktop) {
    try {
      if (await window.tradePlannerDesktop.notify(body,sound)) return true;
    } catch {
      // If the desktop channel is unavailable, try the regular web delivery path.
    }
  }
  if (window.Notification?.permission!=='granted') return false;
  try {
    // The service worker API supports desktop and mobile browsers that disallow the Notification constructor.
    alertWorker ??= navigator.serviceWorker.register('/alert-notifications.js').catch(error=>{
      alertWorker=undefined;
      throw error;
    });
    const registration=await waitForAlertDelivery(alertWorker,2500);
    const active=registration.active ? registration : await waitForAlertDelivery(navigator.serviceWorker.ready,2500);
    await active.showNotification(title,{body,silent:!sound,data:{url:window.location.pathname+window.location.search}});
    return true;
  } catch {
    try {
      new Notification(title,{body,silent:!sound});
      return true;
    } catch {
      return false;
    }
  }
}

async function testChartAlert() {
  const result=$('alert-test-result');
  const system=$('alert-system').checked;
  const sound=$('alert-sound-enabled').checked;
  if (!system && !sound && !$('alert-toast').checked) {
    result.textContent='เลือกวิธีแจ้งเตือนอย่างน้อยหนึ่งแบบ';
    return;
  }
  const testButton=$('alert-test');
  testButton.disabled=true;
  const nativeSound=system && sound && !!window.tradePlannerDesktop;
  const audio=sound && !nativeSound ? enableAlertAudio().then(ready=>ready && playAlertSound()) : Promise.resolve(false);
  const status=system ? await requestAlertPermission() : null;
  const sent=status==='granted' && await sendSystemAlert('Trade Planner','ทดสอบการแจ้งเตือนราคา',nativeSound);
  const messages=[];
  if (system) messages.push(sent ? 'ส่งป๊อปอัปทดสอบแล้ว' : alertPermissionMessage(status));
  if (sound) messages.push(nativeSound ? (sent ? 'ขอเล่นเสียงผ่าน macOS แล้ว' : 'ตรวจสิทธิ์แจ้งเตือน Trade Planner ใน macOS')
    : await audio ? 'ส่งเสียงทดสอบแล้ว' : 'เบราว์เซอร์บล็อกเสียง คลิกทดสอบอีกครั้งหรือตรวจว่าแท็บเปิดเสียงอยู่');
  if ($('alert-toast').checked) messages.push('ข้อความทดสอบบนกราฟ');
  result.textContent=messages.join(' · ');
  testButton.disabled=false;
}

function unlockReplayAlertAudio() {
  if (alertsFor().some(alert=>!alertExpired(alert) && (alert.sound ?? alertSound))) enableAlertAudio();
}

function initChartAlerts() {
  for (const [market,items] of Object.entries(priceAlerts)) {
    if (!Array.isArray(items)) {delete priceAlerts[market];continue;}
    priceAlerts[market] = items.flatMap((entry,i)=>{
      if (Number.isFinite(entry) && entry>0) {
        return [{id:'legacy-'+i,price:entry,condition:'crossing',trigger:'once',expiresAt:null,message:'',toast:true,sound:null,lastTriggeredAt:null}];
      }
      return entry && Number.isFinite(entry.price) && entry.price>0 && Object.hasOwn(alertConditions,entry.condition) ? [entry] : [];
    });
  }
  const dialog = $('alert-dialog');
  // Browsers require a user gesture to unlock audio again after a reload.
  const unlock=()=>{
    if (Object.values(priceAlerts).some(items=>items.some(alert=>!alertExpired(alert) && (alert.sound ?? alertSound)))) {
      enableAlertAudio();
    }
  };
  for (const event of ['pointerdown','pointerup','keydown']) {
    document.addEventListener(event,unlock,{capture:true,once:true});
  }
  $('alert-test').addEventListener('click',testChartAlert);
  document.addEventListener('pointerdown',event=>{
    if (!event.target.closest('#stage, #alert-dialog')) selectChartAlert();
  });
  $('alert-open').addEventListener('click',()=>openPriceAlert(Number(data.at(-1)?.close.toFixed(chartDigits()))));
  for (const id of ['alert-cancel','alert-close']) $(id).addEventListener('click',()=>dialog.close());
  $('alert-form').addEventListener('submit',saveChartAlert);
  for (const id of ['alert-condition','alert-price']) $(id).addEventListener('input',()=>{
    if (!alertEdit) return;
    const price = $('alert-price').valueAsNumber;
    $('alert-message').placeholder = Number.isFinite(price) ? alertCaption(alertEdit.market,{condition:$('alert-condition').value,price}) : '';
  });
  dialog.addEventListener('close',()=>{if (!dialog.open) alertEdit=null;});
}
