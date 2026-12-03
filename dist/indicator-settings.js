'use strict';

const indicatorSchemas = {
  sessions:{
    label:'Trading Sessions',inputs:[['labels','แสดงชื่อ Session',true]],
    plots:marketSessions.map(s=>({label:s.name,kind:'band',colors:[['สีพื้น',s.color,10]]}))
  },
  volume:{
    label:'Vol', inputs:[['length','MA Length',20],['previousClose','Color based on previous close',false]],
    plots:[
      {label:'Volume',kind:'histogram',visible:true,colors:[['Growing','#167f41',45],['Falling','#b43839',45]]},
      {label:'Volume MA',kind:'line',visible:false,colors:[['MA color','#79a9ed',100]]}
    ]
  },
  sma:{label:'SMA',inputs:[['length','Length',20]],plots:[{label:'Moving average',kind:'line',colors:[['Color','#39a9e0',100]]}]},
  ema:{label:'EMA',inputs:[['length','Length',20]],plots:[{label:'Moving average',kind:'line',colors:[['Color','#ecab48',100]]}]},
  bands:{
    label:'BB',inputs:[['length','Length',20],['deviation','StdDev',2,.1,20,.1]],
    plots:[
      {label:'Upper',kind:'line',colors:[['Color','#7499ed',100]]},
      {label:'Basis',kind:'line',colors:[['Color','#a1bafb',100]]},
      {label:'Lower',kind:'line',colors:[['Color','#7499ed',100]]}
    ]
  },
  rsi:{label:'RSI',inputs:[['length','RSI Length',14]],plots:[{label:'RSI',kind:'line',colors:[['Color','#a98af0',100]]}]},
  macd:{
    label:'MACD',inputs:[['fast','Fast Length',12],['slow','Slow Length',26],['signal','Signal Length',9]],
    plots:[
      {label:'MACD',kind:'line',colors:[['Color','#5badef',100]]},
      {label:'Signal',kind:'line',colors:[['Color','#ecab48',100]]},
      {label:'Histogram',kind:'histogram',colors:[['Color','#6b91ca',100]]}
    ]
  }
};
const indicatorUnits={s:'Seconds',m:'Minutes',h:'Hours',D:'Days',W:'Weeks',M:'Months'};
const plotTypes={histogram:'Columns',line:'Line',area:'Area'};
const indicatorPreferences={};
const defaultIndicatorPreferences=Object.fromEntries(Object.keys(indicatorSchemas).map(id=>[id,indicatorDefaults(id)]));
let indicatorEditor=null;
let legendBarTime=null;

function indicatorDefaults(id) {
  const schema=indicatorSchemas[id];
  return {
    inputs:Object.fromEntries(schema.inputs.map(([key,,value])=>[key,value])),
    plots:schema.plots.map(plot=>({visible:plot.visible ?? true,kind:plot.kind,width:1,colors:plot.colors.map(([,hex,opacity])=>({hex,opacity}))})),
    output:{precision:'auto',labels:false,values:false,inputs:false},
    units:id==='sessions'?['s','m','h']:Object.keys(indicatorUnits)
  };
}

function indicatorSettings(id) {
  return indicatorPreferences[id] ?? defaultIndicatorPreferences[id];
}

function indicatorAvailable(id) {
  if (id==='sessions') return ['s','m','h'].includes(intervals[interval].unit) && intervals[interval].seconds<86400;
  return id!=='volume' || marketHasVolume();
}

function indicatorIsVisible(id) {
  return indicatorAvailable(id) && !mutedIndicators.has(id) && indicatorSettings(id).units.includes(intervals[interval].unit);
}

function formatIndicatorValue(id,value,prefs=indicatorSettings(id)) {
  if (!Number.isFinite(value)) return '—';
  if (prefs.output.precision==='auto' && id==='volume') return formatter.format(value);
  const precision=prefs.output.precision==='auto'?2:Number(prefs.output.precision);
  return formatDecimal(value,precision);
}

function indicatorHeader(id) {
  const {inputs,output}=indicatorSettings(id);
  const title=indicatorSchemas[id].label;
  const params=indicatorSchemas[id].inputs.filter(([, ,value])=>typeof value==='number').map(([key])=>inputs[key]);
  return title+(output.inputs?' · '+params.join(' / '):'');
}

function valuesAtTime(rows,time) {
  let left=0,right=rows.length-1;
  while (left<=right) {
    const middle=(left+right)>>>1;
    if (rows[middle].time===time) return rows[middle].value;
    if (rows[middle].time<time) left=middle+1;
    else right=middle-1;
  }
  return undefined;
}

function syncLegendValues(time=legendBarTime ?? data.at(-1)?.time) {
  for (const element of $('indicator-legend').querySelectorAll('.legend-values')) {
    const id=element.dataset.indicator;
    const prefs=indicatorSettings(id);
    const plots=indicatorData[id] ?? [];
    const values=prefs.plots.flatMap((plot,i)=>plot.visible && plots[i] ? [formatIndicatorValue(id,valuesAtTime(plots[i],time),prefs)] : []);
    element.textContent=values.join(' · ');
  }
}

function updateIndicatorReadout(time) {
  legendBarTime=time;
  syncLegendValues(time);
}

function renderVolumeScaleLabels() {
  const visible=indicatorIsVisible('volume') && activeIndicators.includes('volume');
  const prefs=indicatorSettings('volume');
  const labels=$('volume-scale-labels');
  if (!visible || !prefs.output.labels) {
    labels.hidden=true;
    return;
  }
  const {width,height}=pane();
  labels.hidden=false;
  for (const [i,element] of Array.from(labels.children).entries()) {
    const bar=indicatorData.volume?.[i]?.at(-1);
    const y=bar ? indicatorSeries.get('volume')?.[i]?.priceToCoordinate(bar.value) : null;
    element.hidden=!prefs.plots[i].visible || y==null || y<8 || y>height-8;
    if (!element.hidden) {
      element.style.left=assetScaleSide()==='left' ? '2px' : (width+2)+'px';
      const previous=labels.children[0];
      const previousY=Number(previous.dataset.y);
      const adjusted=i && !previous.hidden && Math.abs(y-previousY)<15
        ? Math.max(8,Math.min(height-8,previousY+(previousY>height-24?-15:15))) : y;
      element.dataset.y=adjusted;
      element.style.top=adjusted+'px';
      element.style.borderColor=bar.color ?? prefs.plots[i].colors[0].hex;
      element.textContent=formatIndicatorValue('volume',bar.value,prefs);
    }
  }
}

function settingRow(label,control) {
  const row=document.createElement('label');
  row.className='indicator-field';
  const caption=document.createElement('span');
  caption.textContent=label;
  row.append(caption,control);
  if (control.type==='checkbox') row.classList.add('indicator-check');
  return row;
}

function indicatorNumber(value,change,min=1,max=1000,step=1) {
  const input=document.createElement('input');
  input.type='number';
  input.value=value;
  input.min=min;
  input.max=max;
  input.step=step;
  input.required=true;
  input.addEventListener('input',()=>{
    if (input.validity.valid) change(input.valueAsNumber);
    $('indicator-settings-error').textContent='';
  });
  return input;
}

function indicatorCheckbox(value,change) {
  const input=document.createElement('input');
  input.type='checkbox';
  input.checked=value;
  input.addEventListener('change',()=>change(input.checked));
  return input;
}

function indicatorSelect(choices,value,change) {
  const select=document.createElement('select');
  for (const [key,label] of Object.entries(choices)) {
    const option=document.createElement('option');
    option.value=key;
    option.textContent=label;
    select.append(option);
  }
  select.value=value;
  select.addEventListener('change',()=>change(select.value));
  return select;
}

function renderIndicatorStyle(id,draft,form) {
  for (const [i,schema] of indicatorSchemas[id].plots.entries()) {
    const plot=draft.plots[i];
    const group=document.createElement('fieldset');
    group.className='indicator-plot';
    group.append(settingRow(schema.label,indicatorCheckbox(plot.visible,value=>{plot.visible=value;})));
    for (const [j,[label]] of schema.colors.entries()) {
      const color=plot.colors[j];
      const row=document.createElement('div');
      row.className='indicator-field';
      const caption=document.createElement('span');
      caption.textContent=label;
      row.append(caption,colorControl(schema.label+' · '+label,color.hex,color.opacity,(hex,opacity)=>{
        plot.colors[j]={hex,opacity};
      }));
      group.append(row);
    }
    if (id==='volume') group.append(settingRow('Plot type',indicatorSelect(plotTypes,plot.kind,value=>{
      plot.kind=value;
      renderIndicatorSettings();
    })));
    if (id!=='sessions' && plot.kind!=='histogram') group.append(settingRow('Line width',indicatorNumber(plot.width,value=>{plot.width=value;},1,4)));
    form.append(group);
  }
  if (id==='sessions') return;
  const precision={'auto':'Default',...Object.fromEntries(Array.from({length:9},(_,i)=>[i,String(i)]))};
  const title=document.createElement('h3');
  title.className='indicator-section-title';
  title.textContent='Output values';
  form.append(title,
    settingRow('Precision',indicatorSelect(precision,draft.output.precision,value=>{draft.output.precision=value;})),
    settingRow('Labels on price scale',indicatorCheckbox(draft.output.labels,value=>{draft.output.labels=value;})),
    settingRow('Values in status line',indicatorCheckbox(draft.output.values,value=>{draft.output.values=value;})),
    settingRow('Inputs in status line',indicatorCheckbox(draft.output.inputs,value=>{draft.output.inputs=value;})));
}

function renderIndicatorSettings() {
  const {id,tab,draft}=indicatorEditor;
  const panes={inputs:'Inputs',style:'Style',visibility:'Visibility'};
  $('indicator-settings-tabs').replaceChildren(...Object.entries(panes).map(([key,label])=>{
    const el=button(label,()=>{
      if (!$('indicator-settings-form').reportValidity()) return;
      indicatorEditor.tab=key;
      renderIndicatorSettings();
      $('indicator-settings-tabs').querySelector('[aria-pressed="true"]')?.focus();
    });
    el.setAttribute('aria-pressed',tab===key);
    return el;
  }));
  const form=$('indicator-settings-fields');
  form.replaceChildren();
  if (tab==='inputs') {
    if (id==='sessions') {
      const hours=document.createElement('p');
      hours.className='object-note';
      hours.textContent='จันทร์–ศุกร์ ตามเวลาท้องถิ่น · Tokyo 09:00–18:00 · London และ New York 08:00–17:00';
      form.append(hours);
    }
    for (const [key,label,defaultValue,min,max,step] of indicatorSchemas[id].inputs) {
      const update=value=>{draft.inputs[key]=value;};
      form.append(settingRow(label,typeof defaultValue==='boolean'
        ? indicatorCheckbox(draft.inputs[key],update)
        : indicatorNumber(draft.inputs[key],update,min,max,step)));
    }
  } else if (tab==='style') renderIndicatorStyle(id,draft,form);
  else {
    const note=document.createElement('p');
    note.className='object-note';
    note.textContent='เลือกกรอบเวลาที่ต้องการแสดงอินดิเคเตอร์';
    form.append(note,...Object.entries(indicatorUnits).filter(([key])=>id!=='sessions' || ['s','m','h'].includes(key)).map(([key,label])=>settingRow(label,
      indicatorCheckbox(draft.units.includes(key),on=>{
        draft.units=on?[...draft.units,key]:draft.units.filter(unit=>key!==unit);
      }))));
  }
}

function openIndicatorSettings(id,defaults=false) {
  if (!activeIndicators.includes(id) || !indicatorAvailable(id) || indicatorEditor) return;
  const draft=defaults?indicatorDefaults(id):structuredClone(indicatorSettings(id));
  indicatorEditor={id,tab:'inputs',draft};
  $('indicator-settings-title').textContent=indicatorSchemas[id].label;
  $('indicator-settings-error').textContent='';
  renderIndicatorSettings();
  $('indicator-settings').showModal();
}

function initIndicatorSettings() {
  for (const id of Object.keys(indicatorSchemas)) {
    const prefs=saved.indicatorPreferences?.[id];
    if (prefs?.inputs && Array.isArray(prefs.plots) && prefs.output && Array.isArray(prefs.units)) indicatorPreferences[id]=prefs;
  }
  const dialog=$('indicator-settings');
  $('indicator-settings-close').addEventListener('click',()=>dialog.close());
  $('indicator-settings-cancel').addEventListener('click',()=>dialog.close());
  $('indicator-settings-defaults').addEventListener('click',()=>{
    indicatorEditor.draft=indicatorDefaults(indicatorEditor.id);
    $('indicator-settings-error').textContent='';
    renderIndicatorSettings();
  });
  $('indicator-settings-form').addEventListener('submit',event=>{
    event.preventDefault();
    if (!indicatorEditor) return;
    const {id,draft}=indicatorEditor;
    if (id==='macd' && draft.inputs.fast>=draft.inputs.slow) {
      $('indicator-settings-error').textContent='Fast Length ต้องน้อยกว่า Slow Length';
      return;
    }
    indicatorPreferences[id]=draft;
    persist();
    refreshIndicators(true);
    dialog.close();
  });
  dialog.addEventListener('close',()=>{indicatorEditor=null;});
}
