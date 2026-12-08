(() => {
  const editor=document.querySelector('#body-editor'),source=document.querySelector('#body-source');
  if(!editor||!source)return;
  const form=editor.closest('form'),toolbar=document.querySelector('.editor-toolbar');
  let savedRange;
  const remember=()=>{
    const selection=window.getSelection();
    if(selection?.rangeCount&&editor.contains(selection.anchorNode)&&editor.contains(selection.focusNode))savedRange=selection.getRangeAt(0).cloneRange();
  };
  const restore=()=>{
    editor.focus({preventScroll:true});
    const selection=window.getSelection();
    if(savedRange&&editor.contains(savedRange.commonAncestorContainer)){selection.removeAllRanges();selection.addRange(savedRange);}
    else {const range=document.createRange();range.selectNodeContents(editor);range.collapse(false);selection.removeAllRanges();selection.addRange(range);}
  };
  const sync=()=>{source.value=editor.innerHTML;};
  const changed=()=>{sync();editor.dispatchEvent(new Event('input',{bubbles:true}));remember();};
  const states=()=>{toolbar.querySelectorAll('[data-command="bold"],[data-command="italic"]').forEach(button=>button.setAttribute('aria-pressed',String(document.queryCommandState(button.dataset.command))));};
  editor.addEventListener('input',sync);
  document.addEventListener('selectionchange',()=>{remember();if(document.activeElement===editor)states();});
  toolbar.addEventListener('pointerdown',event=>{remember();if(event.target.closest('button')&&event.pointerType==='mouse')event.preventDefault();});
  toolbar.addEventListener('click',event=>{
    const button=event.target.closest('[data-command]');if(!button)return;
    restore();document.execCommand(button.dataset.command,false,button.dataset.value||null);changed();states();
  });
  const dialog=document.createElement('dialog');dialog.className='editor-link-dialog';
  dialog.innerHTML='<form method="dialog"><h2>Inserir link</h2><label for="editor-link-url">Endereço do link</label><input id="editor-link-url" type="url" inputmode="url" placeholder="https://" required><p class="field-help" role="status"></p><div class="button-row"><button type="button" class="button secondary" data-link-cancel>Cancelar</button><button class="button" type="submit">Inserir link</button></div></form>';
  document.body.append(dialog);
  const urlInput=dialog.querySelector('input'),message=dialog.querySelector('[role=status]');
  document.querySelector('#insert-link').addEventListener('click',()=>{remember();urlInput.value='';message.textContent='';dialog.showModal();urlInput.focus();});
  dialog.querySelector('[data-link-cancel]').addEventListener('click',()=>dialog.close());
  dialog.querySelector('form').addEventListener('submit',event=>{
    event.preventDefault();let url;
    try{url=new URL(urlInput.value.trim());if(!['https:','http:'].includes(url.protocol))throw Error();}
    catch{message.textContent='Informe um endereço válido começando com https:// ou http://.';return;}
    dialog.close();restore();const selection=window.getSelection();
    if(selection.isCollapsed){const text=document.createTextNode(url.href),range=selection.getRangeAt(0);range.insertNode(text);range.selectNodeContents(text);selection.removeAllRanges();selection.addRange(range);}
    document.execCommand('createLink',false,url.href);changed();
  });
  dialog.addEventListener('close',restore);
  // Capture runs before forms.js builds FormData, regardless of script load order.
  form.addEventListener('submit',sync,true);
  form.addEventListener('formdata',event=>{sync();event.formData.set('body',source.value);});
  source.hidden=true;sync();states();
})();
