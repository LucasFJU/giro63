(() => {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/admin-sw.js', {scope:'/admin',updateViaCache:'none'}).catch(()=>{});
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
  const menu=document.querySelector('#admin-menu-links');
  if(!menu)return;
  const button=document.createElement('button');
  button.type='button';button.textContent='Instalar aplicativo';
  button.style.cssText='margin:12px 0;padding:12px 16px;min-height:44px;border:0;border-radius:8px;background:#ED521A;color:#fff;font:inherit;font-weight:700;cursor:pointer';
  const help=document.createElement('p');help.hidden=true;help.style.cssText='padding:8px;font-size:14px;line-height:1.5';
  let prompt;
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();prompt=event;});
  window.addEventListener('appinstalled',()=>{button.remove();help.remove();});
  button.addEventListener('click',async()=>{
    if(prompt){await prompt.prompt();const result=await prompt.userChoice;prompt=null;if(result.outcome==='accepted')button.remove();return;}
    help.textContent=/iPad|iPhone|iPod/.test(navigator.userAgent)?'No Safari, toque em Compartilhar → Adicionar à Tela de Início → Adicionar.':'No menu do Chrome (⋮), toque em Instalar aplicativo ou Adicionar à tela inicial. Use o navegador do celular para instalar.';
    help.hidden=false;
  });
  menu.append(button,help);
})();

