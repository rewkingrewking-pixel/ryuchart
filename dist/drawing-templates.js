'use strict';

let drawingTemplates = [];
let savingEditorTemplate = false;

function applyDrawingTemplate(template) {
  const item = selectedObject();
  if (!item || drag || (template && template.type !== item.type)) return;
  record();
  item.settings = structuredClone(template?.settings ?? defaultToolSettings(item.type) ?? {});
  if (template && typeof template.text === 'string') item.text = template.text;
  else if (annotatedDrawings.has(item.type)) delete item.text;
  if (template) rememberDrawingSettings(item);
  else delete drawingSettings[item.type];
  toolbarItem = null;
  $('drawing-template-menu').hidePopover();
  $('drawing-templates').focus();
  syncControls();
  schedule();
  if (!persist()) showChartMessage('เบราว์เซอร์นี้บันทึกการเปลี่ยนแปลงไม่ได้');
}

function applyEditorTemplate(template) {
  const item = editor?.draft;
  if (!item || (!['fib','rectangle','trend','channel','highlighter','vertical','circle','note'].includes(item.type) && !isPositionTool(item.type)) || (template && template.type!==item.type)) return;
  item.settings = template ? optionsFor({...item,settings:structuredClone(template.settings)}) : defaultDrawingSettings(item.type);
  if (template && ['rectangle','trend','channel','vertical','circle','note'].includes(item.type)) item.text=template.text ?? '';
  editor.applySettings = true;
  $('object-template-menu').hidePopover();
  $('object-templates').focus();
  renderEditor();
  schedule();
}

function renderDrawingTemplates(menu=$('drawing-template-menu'),item=selectedObject(),fromEditor=false) {
  if (!item) return;
  const savedRows = drawingTemplates.filter(template => template.type === item.type);
  const apply = fromEditor ? applyEditorTemplate : applyDrawingTemplate;
  const controls = [
    button('บันทึกเทมเพลต…', () => {
      if (fromEditor && !objectForm.reportValidity()) return;
      menu.hidePopover();
      savingEditorTemplate = fromEditor;
      const name = $('drawing-template-name');
      name.value = '';
      name.setCustomValidity('');
      $('drawing-template-error').textContent = '';
      $('drawing-template-dialog').showModal();
      name.focus();
    }),
    button('ใช้ค่าเริ่มต้นของเครื่องมือ', () => apply(null))
  ];
  const list = document.createElement('div');
  list.className = 'saved-templates';
  list.hidden = !savedRows.length;
  for (const template of savedRows) {
    const row = document.createElement('div');
    row.className = 'saved-template';
    const applyButton = button(template.name, () => apply(template), 'template-name');
    applyButton.title = template.name;
    const remove = button('×', () => {
      const previous = drawingTemplates;
      drawingTemplates = previous.filter(entry => entry !== template);
      if (!persist()) {
        drawingTemplates = previous;
        showChartMessage('ลบเทมเพลตไม่ได้ เบราว์เซอร์ไม่ยอมให้บันทึก');
        return;
      }
      renderDrawingTemplates(menu,item,fromEditor);
      menu.querySelector('.template-remove, button')?.focus();
    }, 'template-remove');
    remove.title = 'ลบเทมเพลต ' + template.name;
    remove.setAttribute('aria-label', remove.title);
    row.append(applyButton, remove);
    list.append(row);
  }
  menu.replaceChildren(...controls, list);
}

function initDrawingTemplates() {
  if (Array.isArray(saved.drawingTemplates)) {
    drawingTemplates = saved.drawingTemplates.filter(entry =>
      entry && Object.hasOwn(tools, entry.type) && typeof entry.name === 'string' &&
      entry.settings && typeof entry.settings === 'object' && !Array.isArray(entry.settings));
  }
  const menu = $('drawing-template-menu');
  const trigger = $('drawing-templates');
  trigger.replaceChildren(plannerIcon('templates'));
  anchorMenu(menu, trigger);
  menu.addEventListener('beforetoggle', event => {
    if (event.newState === 'open') renderDrawingTemplates();
  });
  const editorMenu = $('object-template-menu');
  const editorTrigger = $('object-templates');
  anchorMenu(editorMenu,editorTrigger,true);
  editorMenu.addEventListener('beforetoggle',event=>{
    if (event.newState==='open' && (['fib','rectangle','trend','channel','highlighter','vertical','circle','note'].includes(editor?.draft.type) || isPositionTool(editor?.draft.type))) renderDrawingTemplates(editorMenu,editor.draft,true);
  });

  const dialog = $('drawing-template-dialog');
  const input = $('drawing-template-name');
  $('drawing-template-cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close',()=>{savingEditorTemplate=false;});
  input.addEventListener('input', () => {
    input.setCustomValidity('');
    $('drawing-template-error').textContent = '';
  });
  $('drawing-template-form').addEventListener('submit', event => {
    event.preventDefault();
    const item = savingEditorTemplate ? editor?.draft : selectedObject();
    if (!item) { dialog.close(); return; }
    const name = input.value.trim();
    const duplicate = drawingTemplates.some(entry =>
      entry.type === item.type && entry.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (!name || duplicate) {
      input.setCustomValidity(duplicate ? 'ชื่อเทมเพลตนี้มีอยู่แล้ว' : 'กรอกชื่อเทมเพลต');
      input.reportValidity();
      return;
    }
    const template = {type:item.type, name, settings:structuredClone(optionsFor(item)), text:item.text};
    drawingTemplates.push(template);
    if (!persist()) {
      drawingTemplates.pop();
      $('drawing-template-error').textContent = 'เบราว์เซอร์นี้บันทึกเทมเพลตไม่ได้';
      return;
    }
    const returnFocus = savingEditorTemplate ? editorTrigger : trigger;
    dialog.close();
    returnFocus.focus();
    showChartMessage('บันทึกเทมเพลต “' + name + '” แล้ว');
  });
}
