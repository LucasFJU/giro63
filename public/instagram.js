import {cropGeometry,dragPosition} from './crop-geometry.js';
document.querySelectorAll('[data-social-copy]').forEach(button=>button.addEventListener('click',async()=>{const input=document.getElementById(button.dataset.socialCopy),status=document.getElementById('social-copy-status');try{await navigator.clipboard.writeText(input.value);status.textContent='Copiado.';}catch{input.focus();input.select();status.textContent='Selecione e copie o texto com o comando de cópia do seu dispositivo.';}}));
const socialForm=document.getElementById('social-editor');if(socialForm){let dirty=false;socialForm.addEventListener('input',()=>{dirty=true;document.getElementById('art-unsaved').hidden=false;});socialForm.addEventListener('form-failed',()=>dirty=true);socialForm.addEventListener('submit',()=>dirty=false);window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});}

const artTabs=[...document.querySelectorAll('[data-art-tab]')];
const selectArt=tab=>{document.dispatchEvent(new CustomEvent('art-format',{detail:tab.dataset.artTab}));artTabs.forEach(item=>{const active=item===tab;item.setAttribute('aria-selected',String(active));item.tabIndex=active?0:-1;document.getElementById('preview-'+item.dataset.artTab).hidden=!active;});};
artTabs.forEach((tab,index)=>{tab.addEventListener('click',()=>selectArt(tab));tab.addEventListener('keydown',event=>{let next;if(event.key==='ArrowRight')next=(index+1)%artTabs.length;else if(event.key==='ArrowLeft')next=(index+artTabs.length-1)%artTabs.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=artTabs.length-1;else return;event.preventDefault();selectArt(artTabs[next]);artTabs[next].focus();});});

const crop=document.getElementById('social-crop');
if(crop){
 const x=document.getElementById('social-photo_x'),y=document.getElementById('social-photo_y'),status=document.getElementById('crop-status'),ctx=crop.getContext('2d'),photo=new Image();let geometry,drag=null,format='feed',loaded=false;
 const values=()=>({x:Number(x.value),y:Number(y.value)});
 const draw=()=>{
  if(!loaded)return;
  crop.height={feed:730,fallback:640,story:930}[format];
  geometry=cropGeometry(photo.naturalWidth,photo.naturalHeight,1080,crop.height);
  const value=values();
  ctx.fillStyle='#091e30';
  ctx.fillRect(0,0,1080,crop.height);
  ctx.drawImage(photo,Math.round(-geometry.overflowX*value.x/100),Math.round(-geometry.overflowY*value.y/100),geometry.width,geometry.height);
  if(!light)return;
  const shift=story?50:0;
  ctx.beginPath();ctx.moveTo(0,625+shift);ctx.quadraticCurveTo(65,570+shift,180,602+shift);ctx.lineTo(970,739+shift);ctx.quadraticCurveTo(1080,757+shift,1080,860+shift);ctx.lineTo(1080,crop.height);ctx.lineTo(0,crop.height);ctx.closePath();ctx.fillStyle='#102a43aa';ctx.fill();ctx.strokeStyle='#ed521a';ctx.lineWidth=4;ctx.stroke();
 };
 const setPosition=value=>{x.value=value.x;y.value=value.y;x.dispatchEvent(new Event('input',{bubbles:true}));draw();};
 photo.onload=()=>{loaded=true;draw();status.textContent='Arraste a foto para ajustar a posição no card.';};photo.onerror=()=>{status.textContent='Não foi possível carregar a foto. O enquadramento anterior será mantido.';};photo.src=crop.dataset.image;
 crop.addEventListener('pointerdown',event=>{if(!loaded||event.isPrimary===false||event.button!==0)return;crop.focus({preventScroll:true});crop.setPointerCapture(event.pointerId);drag={...values(),clientX:event.clientX,clientY:event.clientY,pointerId:event.pointerId};crop.classList.add('is-dragging');event.preventDefault();});
 crop.addEventListener('pointermove',event=>{if(!drag||event.pointerId!==drag.pointerId)return;const rect=crop.getBoundingClientRect();setPosition(dragPosition(drag,(event.clientX-drag.clientX)*1080/rect.width,(event.clientY-drag.clientY)*crop.height/rect.height,geometry));});
 const finish=event=>{if(!drag||event.pointerId!==drag.pointerId)return;drag=null;crop.classList.remove('is-dragging');status.textContent='Enquadramento ajustado. Salve para atualizar as artes.';};
 crop.addEventListener('pointerup',finish);crop.addEventListener('pointercancel',finish);crop.addEventListener('lostpointercapture',finish);
 crop.addEventListener('keydown',event=>{if(!loaded||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const value=values(),step=event.shiftKey?5:1;if(event.key==='ArrowLeft'&&geometry.overflowX)value.x+=step;if(event.key==='ArrowRight'&&geometry.overflowX)value.x-=step;if(event.key==='ArrowUp'&&geometry.overflowY)value.y+=step;if(event.key==='ArrowDown'&&geometry.overflowY)value.y-=step;setPosition({x:Math.max(0,Math.min(100,value.x)),y:Math.max(0,Math.min(100,value.y))});status.textContent='Enquadramento ajustado pelo teclado. Salve para atualizar as artes.';});
 document.getElementById('crop-center').addEventListener('click',()=>{setPosition({x:50,y:50});status.textContent='Foto centralizada. Salve para atualizar as artes.';});
 document.addEventListener('art-format',event=>{format=event.detail;drag=null;draw();});
}
