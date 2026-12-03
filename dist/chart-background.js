'use strict';

const backgroundFormats = ['image/jpeg','image/png','image/webp'];
const backgroundMaxBytes = 20*1024*1024;
let chartBackground = null;
let backgroundDraft = null;
let backgroundDirty = false;
let backgroundReading = false;
let backgroundLoading = false;
let backgroundWriteVersion = 0;
let backgroundSaving = false;
let backgroundSelection = 0;
let backdropPaint = null;
let backgroundDb;

function openBackgroundDb() {
  if (!backgroundDb) backgroundDb=new Promise((resolve,reject)=>{
    const open=indexedDB.open('trade-planner-chart-images',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('backgrounds');
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
    open.onblocked=()=>reject(new Error('Image storage is busy'));
  }).catch(error=>{
    backgroundDb=null;
    throw error;
  });
  return backgroundDb;
}

async function backgroundTransaction(mode,action) {
  const db=await openBackgroundDb();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction('backgrounds',mode);
    const request=action(transaction.objectStore('backgrounds'));
    transaction.oncomplete=()=>resolve(request.result);
    transaction.onabort=()=>reject(transaction.error ?? request.error ?? new Error('Image storage was interrupted'));
  });
}

async function decodeChartImage(blob) {
  const url=URL.createObjectURL(blob);
  try {
    const image=new Image();
    image.src=url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty image');
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function prepareChartBackground(file) {
  const image=await decodeChartImage(file);
  const scale=Math.min(1,2400/Math.max(image.naturalWidth,image.naturalHeight));
  if (scale===1) return {blob:file,image};
  const resized=document.createElement('canvas');
  resized.width=Math.max(1,Math.round(image.naturalWidth*scale));
  resized.height=Math.max(1,Math.round(image.naturalHeight*scale));
  resized.getContext('2d').drawImage(image,0,0,resized.width,resized.height);
  const blob=await new Promise(resolve=>resized.toBlob(resolve,'image/webp',.9));
  if (!blob) throw new Error('Image cannot be resized');
  return {blob,image:resized};
}

function backgroundImageRect(sourceWidth,sourceHeight,width,height,fit) {
  const scale=fit==='contain' ? Math.min(width/sourceWidth,height/sourceHeight) : Math.max(width/sourceWidth,height/sourceHeight);
  const w=sourceWidth*scale;
  const h=sourceHeight*scale;
  return [(width-w)/2,(height-h)/2,w,h];
}

function drawBackdrop(pen,background,width,height) {
  if (width<=0 || height<=0) return;
  const {image,fit,opacity}=background;
  const rect=backgroundImageRect(image.naturalWidth ?? image.width,image.naturalHeight ?? image.height,width,height,fit);
  pen.save();
  pen.beginPath();
  pen.rect(0,0,width,height);
  pen.clip();
  pen.globalAlpha=opacity/100;
  pen.drawImage(image,...rect);
  pen.restore();
}

function mainChartBackgroundColor() {
  return chartBackground ? 'rgba(0, 0, 0, 0)' : chartColor('background');
}

function paintChartBackdrop() {
  const layer=$('chart-background');
  const hidden=!chartBackground;
  if (layer.hidden!==hidden) layer.hidden=hidden;
  if (!chartBackground) {
    if (backdropPaint) {layer.width=0;layer.height=0;backdropPaint=null;}
    return;
  }
  const {width:plotWidth,height:plotHeight}=pane();
  const width=stage.clientWidth, height=stage.clientHeight;
  const scale=window.devicePixelRatio || 1;
  const color=chartColor('background');
  const base=themeSwatches[workspaceTheme].background;
  const left=plotLeft();
  const key=[width,height,plotWidth,plotHeight,left,scale,base,color].join(':');
  if (backdropPaint?.key===key && backdropPaint.image===chartBackground) return;
  layer.width=Math.round(width*scale);
  layer.height=Math.round(height*scale);
  const pen=layer.getContext('2d');
  pen.setTransform(scale,0,0,scale,0,0);
  pen.fillStyle=base;
  pen.fillRect(0,0,width,height);
  pen.fillStyle=color;
  pen.fillRect(0,0,width,height);
  pen.translate(left,0);
  drawBackdrop(pen,chartBackground,plotWidth,plotHeight);
  backdropPaint={key,image:chartBackground};
}

function setBackgroundStatus(message) {
  $('chart-background-status').textContent=message;
}

function syncBackgroundForm() {
  $('chart-settings-save').disabled=backgroundReading || backgroundSaving;
  for (const id of ['chart-settings-close','chart-settings-cancel','chart-settings-reset']) {
    $(id).disabled=backgroundSaving;
  }
}

function beginBackgroundEdit() {
  backgroundDraft=chartBackground ? {...chartBackground} : null;
  backgroundDirty=false;
  backgroundReading=false;
  setBackgroundStatus('');
  syncBackgroundForm();
}

function discardBackgroundEdit() {
  backgroundSelection++;
  backgroundReading=false;
  backgroundDirty=false;
  backgroundDraft=null;
  setBackgroundStatus('');
  syncBackgroundForm();
}

function clearDraftBackground() {
  discardBackgroundEdit();
  backgroundDirty=!!chartBackground || backgroundLoading;
}

async function selectChartBackground(file) {
  if (!file || backgroundSaving) return;
  if ((!backgroundFormats.includes(file.type) && (file.type || !/\.(png|jpe?g|webp)$/i.test(file.name))) ||
      file.size>backgroundMaxBytes || !file.size) {
    setBackgroundStatus('เลือกรูป PNG, JPG หรือ WebP ขนาดไม่เกิน 20 MB');
    return;
  }
  const operation=++backgroundSelection;
  backgroundReading=true;
  syncBackgroundForm();
  setBackgroundStatus('กำลังอ่านรูป…');
  try {
    const prepared=await prepareChartBackground(file);
    if (operation!==backgroundSelection || !chartDraft) return;
    backgroundDraft={...prepared,name:file.name,fit:backgroundDraft?.fit ?? 'cover',opacity:backgroundDraft?.opacity ?? 40};
    backgroundDirty=true;
    setBackgroundStatus('');
    renderChartFields();
  } catch {
    if (operation===backgroundSelection) setBackgroundStatus('เปิดรูปนี้ไม่ได้ ลองเลือกไฟล์ PNG, JPG หรือ WebP ไฟล์อื่น');
  } finally {
    if (operation===backgroundSelection) {
      backgroundReading=false;
      syncBackgroundForm();
    }
  }
}

function backgroundField() {
  const field=document.createElement('div');
  field.className='background-field';
  const label=document.createElement('label');
  label.htmlFor='chart-background-file';
  label.textContent='รูปพื้นหลัง';
  const input=document.createElement('input');
  input.type='file';
  input.id='chart-background-file';
  input.accept=backgroundFormats.join(',');
  input.addEventListener('change',()=>selectChartBackground(input.files[0]));
  const help=document.createElement('small');
  help.textContent='PNG, JPG หรือ WebP · สูงสุด 20 MB';
  field.append(label,input,help);
  if (!backgroundDraft) return field;

  const name=document.createElement('span');
  name.className='background-file-name';
  name.textContent=backgroundDraft.name;
  const preview=document.createElement('canvas');
  preview.width=480;
  preview.height=170;
  preview.className='background-preview';
  preview.setAttribute('aria-label','ตัวอย่างรูปพื้นหลัง');
  const pen=preview.getContext('2d');
  const update=()=>{
    pen.clearRect(0,0,preview.width,preview.height);
    pen.fillStyle=themeSwatches[workspaceTheme].background;
    pen.fillRect(0,0,preview.width,preview.height);
    const swatch=chartSwatch('background',chartDraft);
    pen.fillStyle=alphaColor(swatch.hex,swatch.opacity/100);
    pen.fillRect(0,0,preview.width,preview.height);
    drawBackdrop(pen,backgroundDraft,preview.width,preview.height);
  };

  const fit=document.createElement('select');
  fit.setAttribute('aria-label','การจัดรูปพื้นหลัง');
  for (const [value,text] of [['cover','เต็มกราฟ'],['contain','เห็นทั้งรูป']]) {
    const option=document.createElement('option');
    option.value=value;
    option.textContent=text;
    fit.append(option);
  }
  fit.value=backgroundDraft.fit;
  fit.addEventListener('change',()=>{
    backgroundDraft.fit=fit.value;
    backgroundDirty=true;
    update();
  });
  const opacity=document.createElement('input');
  opacity.type='range';
  opacity.min=0;
  opacity.max=100;
  opacity.value=backgroundDraft.opacity;
  opacity.setAttribute('aria-label','ความทึบของรูป');
  const amount=document.createElement('output');
  amount.value=opacity.value+'%';
  opacity.addEventListener('input',()=>{
    backgroundDraft.opacity=Number(opacity.value);
    amount.value=opacity.value+'%';
    backgroundDirty=true;
    update();
  });
  const layout=document.createElement('div');
  layout.className='background-image-options';
  layout.append(fit,opacity,amount);
  const remove=button('เอารูปออก',()=>{
    clearDraftBackground();
    renderChartFields();
    $('chart-background-file').focus({preventScroll:true});
  },'outline');
  field.append(name,preview,layout,remove);
  update();
  return field;
}

async function saveChartBackground() {
  backgroundSaving=true;
  backgroundWriteVersion++;
  syncBackgroundForm();
  setBackgroundStatus('กำลังบันทึกรูป…');
  try {
    if (backgroundDraft) {
      const {blob,name,fit,opacity}=backgroundDraft;
      await backgroundTransaction('readwrite',store=>store.put({blob,name,fit,opacity},'main'));
    } else await backgroundTransaction('readwrite',store=>store.delete('main'));
    chartBackground=backgroundDraft;
    return true;
  } catch {
    setBackgroundStatus('เบราว์เซอร์บันทึกรูปพื้นหลังไม่ได้ ลองอีกครั้ง');
    return false;
  } finally {
    backgroundSaving=false;
    syncBackgroundForm();
  }
}

function initChartBackground() {
  if (typeof indexedDB==='undefined') return;
  backgroundLoading=true;
  const version=backgroundWriteVersion;
  backgroundTransaction('readonly',store=>store.get('main')).then(async record=>{
    if (!record?.blob) return;
    const image=await decodeChartImage(record.blob);
    if (backgroundWriteVersion!==version || chartBackground) return;
    chartBackground={...record,image};
    chart.applyOptions({layout:{background:{color:mainChartBackgroundColor()}}});
    schedule();
    if (chartDraft && !backgroundReading && !backgroundDirty) {
      beginBackgroundEdit();
      renderChartFields();
    }
  }).catch(()=>{}).finally(()=>{backgroundLoading=false;});
}
