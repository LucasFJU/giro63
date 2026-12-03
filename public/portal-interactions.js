
(()=>{
const nav=document.querySelector('.site-header .main-nav'), links=nav?.querySelector('#nav-links');
if(nav&&links){
 const update=()=>nav.classList.toggle('editorias-scrolled',scrollY>0);
 addEventListener('scroll',update,{passive:true});update();
 if(matchMedia('(max-width:760px)').matches){const active=links.querySelector('.active');if(active)links.scrollLeft=active.offsetLeft-links.clientWidth/2+active.offsetWidth/2;}
}
const region=document.querySelector('#tocantins');
function filterRegion(city='',query=''){
 if(!region)return;
 const norm=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const cards=[...region.querySelectorAll('[data-regional-story]')],options=[...region.querySelectorAll('[data-regional-option]')];
 const names=new Map(options.map(o=>[o.dataset.regionalOption,o.dataset.municipality]));
 const elsewhere=new Set([...document.querySelectorAll('[data-portal-article]')].map(o=>o.dataset.portalArticle));
 let shown=0;
 for(const card of cards){const key=card.dataset.regionalStory;const matches=!elsewhere.has(card.dataset.regionalId)&&(!city||city===key)&&(!query||norm(names.get(key)||'').includes(query));card.hidden=!(matches&&shown<3);if(!card.hidden)shown++;}
 for(const button of region.querySelectorAll('[data-regional-city]'))button.setAttribute('aria-pressed',String(!query&&button.dataset.regionalCity===city));
 let matches=0;
 for(const option of options){option.hidden=!query||!norm(option.dataset.municipality).includes(query)||matches>=12;if(!option.hidden)matches++;}
 region.querySelector('[data-city-results]').hidden=!matches;
 region.querySelector('[data-region-empty]').hidden=shown>0;
 const cityLink=region.querySelector('[data-region-city-link]');
 if(cityLink){cityLink.href=city&&[...cards].some(card=>card.dataset.regionalStory===city)?'/cidade/'+encodeURIComponent(city):'/cidades';cityLink.textContent=cityLink.href.endsWith('/cidades')?'Ver todas as cidades':'Ver cobertura do município';}
}
let selection='',searchTerm='';
if(region){
 const input=region.querySelector('#regional-query');
 input.addEventListener('input',()=>{selection='';searchTerm=input.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();filterRegion('',searchTerm);});
 region.addEventListener('click',event=>{
  const target=event.target.closest('[data-regional-city],[data-regional-option],[data-region-clear]');if(!target)return;
  selection=target.dataset.regionalCity??target.dataset.regionalOption??'';input.value='';searchTerm='';filterRegion(selection);
 });
 filterRegion();
}
const select=document.querySelector('#weather-city');
if(select){
 const buttons=[...document.querySelectorAll('[data-quick-weather]')];
 const update=()=>buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.quickWeather===select.value)));
 for(const b of buttons)b.addEventListener('click',()=>{select.value=b.dataset.quickWeather;select.dispatchEvent(new Event('change'));});
 select.addEventListener('change',update);update();
}
})();