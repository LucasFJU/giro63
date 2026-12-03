import { cities, slugify } from './db.js';
import {createHash} from 'node:crypto';
import {transaction} from './postgres.js';

export function dayInSaoPaulo(now=Date.now()){
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now)).map(p=>[p.type,p.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export async function popularArticles(db,now=Date.now(),limit=5){
  const today=dayInSaoPaulo(now),start=new Date(Date.parse(today+'T12:00:00Z')-6*86400000).toISOString().slice(0,10);
  return (await db.prepare("SELECT a.*,SUM(r.views) AS reads FROM articles a JOIN article_daily_reads r ON a.id=r.article_id WHERE a.status='published' AND COALESCE(a.archived_at,'')='' AND COALESCE(a.deleted_at,'')='' AND r.day BETWEEN ? AND ? GROUP BY a.id HAVING SUM(r.views)>0 ORDER BY reads DESC,a.published_at DESC,a.id DESC LIMIT ?").all(start,today,limit));
}
export async function recordArticleRead(db,{method,session,user,article,sessionId},now=Date.now()){
  if(method!=='GET'||user||article.status!=='published')return false;
  const recent=Object.fromEntries(Object.entries(session.articleReadAt||{}).filter(([,time])=>Number.isFinite(time)&&now-time<1800000));
  const key=String(article.id);
  if(Object.hasOwn(recent,key)){session.articleReadAt=recent;return false;}
  if(sessionId){
    const hash=createHash('sha256').update(sessionId).digest('hex');
    const counted=await transaction(db,async()=>{
      if(db.dialect==='postgres')await db.prepare('SELECT pg_advisory_xact_lock(hashtext(?))').get(hash+':'+key);
      await db.prepare('DELETE FROM article_read_windows WHERE expires_at<=?').run(now);
      const window=await db.prepare('SELECT expires_at FROM article_read_windows WHERE session_hash=? AND article_id=?').get(hash,article.id);
      if(window){recent[key]=window.expires_at-1800000;return false;}
      await db.prepare('INSERT INTO article_read_windows(session_hash,article_id,expires_at) VALUES(?,?,?)').run(hash,article.id,now+1800000);
      await db.prepare('INSERT INTO article_daily_reads(article_id,day,views) VALUES(?,?,1) ON CONFLICT(article_id,day) DO UPDATE SET views=views+1').run(article.id,dayInSaoPaulo(now));recent[key]=now;return true;
    });session.articleReadAt=recent;return counted;
  }
  (await db.prepare('INSERT INTO article_daily_reads(article_id,day,views) VALUES(?,?,1) ON CONFLICT(article_id,day) DO UPDATE SET views=views+1').run(article.id,dayInSaoPaulo(now)));
  recent[key]=now;session.articleReadAt=recent;return true;
}
export async function publicCities(db){
  const map=new Map(cities.map(city=>[slugify(city),city]));
  for(const {city} of (await db.prepare("SELECT DISTINCT city FROM articles WHERE status='published' AND TRIM(city)<>'' ORDER BY city").all())){const name=city.trim();if(!map.has(slugify(name)))map.set(slugify(name),name);}
  return [...map.values()].sort((a,b)=>a.localeCompare(b,'pt-BR'));
}
export function homepageSections(all){
  const hero=all.find(a=>a.featured===1)||all[0];const selected=new Set(hero?[hero.id]:[]);
  const sidebarStories=[...all.filter(a=>a.featured>1).sort((a,b)=>a.featured-b.featured),...all].filter(a=>{if(selected.has(a.id))return false;selected.add(a.id);return true;}).slice(0,4);
  const used=new Set([hero?.id,...sidebarStories.map(a=>a.id)]);
  const latest=all.filter(a=>!used.has(a.id)).slice(0,8);latest.forEach(a=>used.add(a.id));
  const culture=all.filter(a=>a.category==='cultura-e-turismo'&&!used.has(a.id)).slice(0,4);culture.forEach(a=>used.add(a.id));
  const digests=['politica','economia-e-agro'].map(key=>{const stories=all.filter(a=>a.category===key&&!used.has(a.id)).slice(0,3);stories.forEach(a=>used.add(a.id));return {key,stories};}).filter(section=>section.stories.length);
  return {all,hero,sidebarStories,latest,culture,digests};
}
export function readingMinutes(body){return Math.max(1,Math.ceil(String(body||'').replace(/<[^>]*>/g,' ').trim().split(/\s+/).filter(Boolean).length/200));}
export function shortPublication(value,now=Date.now()){
  if(!value)return '';
  return new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',...(dayInSaoPaulo(value)===dayInSaoPaulo(now)?{hour:'2-digit',minute:'2-digit'}:{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}).format(new Date(value));
}

const tocantinsCities=["Abreulândia","Aguiarnópolis","Aliança do Tocantins","Almas","Alvorada","Ananás","Angico","Aparecida do Rio Negro","Aragominas","Araguacema","Araguaçu","Araguaína","Araguanã","Araguatins","Arapoema","Arraias","Augustinópolis","Aurora do Tocantins","Axixá do Tocantins","Babaçulândia","Bandeirantes do Tocantins","Barra do Ouro","Barrolândia","Bernardo Sayão","Bom Jesus do Tocantins","Brasilândia do Tocantins","Brejinho de Nazaré","Buriti do Tocantins","Cachoeirinha","Campos Lindos","Cariri do Tocantins","Carmolândia","Carrasco Bonito","Caseara","Centenário","Chapada de Areia","Chapada da Natividade","Colinas do Tocantins","Combinado","Conceição do Tocantins","Couto Magalhães","Cristalândia","Crixás do Tocantins","Darcinópolis","Dianópolis","Divinópolis do Tocantins","Dois Irmãos do Tocantins","Dueré","Esperantina","Fátima","Figueirópolis","Filadélfia","Formoso do Araguaia","Tabocão","Goianorte","Goiatins","Guaraí","Gurupi","Ipueiras","Itacajá","Itaguatins","Itapiratins","Itaporã do Tocantins","Jaú do Tocantins","Juarina","Lagoa da Confusão","Lagoa do Tocantins","Lajeado","Lavandeira","Lizarda","Luzinópolis","Marianópolis do Tocantins","Mateiros","Maurilândia do Tocantins","Miracema do Tocantins","Miranorte","Monte do Carmo","Monte Santo do Tocantins","Palmeiras do Tocantins","Muricilândia","Natividade","Nazaré","Nova Olinda","Nova Rosalândia","Novo Acordo","Novo Alegre","Novo Jardim","Oliveira de Fátima","Palmeirante","Palmeirópolis","Paraíso do Tocantins","Paranã","Pau D'Arco","Pedro Afonso","Peixe","Pequizeiro","Colméia","Pindorama do Tocantins","Piraquê","Pium","Ponte Alta do Bom Jesus","Ponte Alta do Tocantins","Porto Alegre do Tocantins","Porto Nacional","Praia Norte","Presidente Kennedy","Pugmil","Recursolândia","Riachinho","Rio da Conceição","Rio dos Bois","Rio Sono","Sampaio","Sandolândia","Santa Fé do Araguaia","Santa Maria do Tocantins","Santa Rita do Tocantins","Santa Rosa do Tocantins","Santa Tereza do Tocantins","Santa Terezinha do Tocantins","São Bento do Tocantins","São Félix do Tocantins","São Miguel do Tocantins","São Salvador do Tocantins","São Sebastião do Tocantins","São Valério","Silvanópolis","Sítio Novo do Tocantins","Sucupira","Taguatinga","Taipas do Tocantins","Talismã","Palmas","Tocantínia","Tocantinópolis","Tupirama","Tupiratins","Wanderlândia","Xambioá"];
const tocantinsBySlug=new Map(tocantinsCities.map(city=>[slugify(city),city]));
export function tocantinsCityRank(rows){
 const counts=new Map();
 for(const {city,total} of rows){
  const key=slugify(city||'');
  if(tocantinsBySlug.has(key))counts.set(key,(counts.get(key)||0)+Number(total));
 }
 return [...tocantinsBySlug].map(([slug,name])=>({slug,name,total:counts.get(slug)||0}))
  .sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,'pt-BR'));
}
export function homePublication(value,now=Date.now()){
 const timestamp=Date.parse(value);
 if(!Number.isFinite(timestamp))return '';
 if(dayInSaoPaulo(timestamp)===dayInSaoPaulo(now))return shortPublication(value,now);
 if(dayInSaoPaulo(timestamp)===dayInSaoPaulo(now-86400000))return 'Ontem';
 return new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(timestamp));
}
export function homePhotoAlt(item){
 const alt=String(item.cover_alt||'').trim();
 if(!alt||alt===item.title||/direitos a conferir|conteúdo demonstrativo/i.test(alt))return '';
 if(/^.{0,75}\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/.test(alt)){
  const description=alt.split(/\s+[-–—]\s+/).slice(1).find(part=>part&& !/^(foto|cr[eé]dito|reprodu[cç][aã]o)\b/i.test(part));
  return description?.length<=140?description:'';
 }
 return alt.length<=155?alt:'';
}
export function originalHomeSections(all,stateTags,ranking,cityCounts=[],now=Date.now()){
 const regional=item=>stateTags.has(String(item.id))||tocantinsBySlug.has(slugify(item.city||''))||slugify(item.city||'')==='jalapao';
 const local=all.filter(regional),national=all.filter(item=>!regional(item));
 const recent=(item,hours)=>{
  const elapsed=now-Date.parse(item.published_at);
  return elapsed>=0&&elapsed<=hours*3600000;
 };
 const displayedIds=new Set();
 const take=(items,limit)=>{
  const selected=[];
  for(const item of items){
   const id=String(item.id);
   if(displayedIds.has(id))continue;
   displayedIds.add(id);selected.push(item);
   if(selected.length===limit)break;
  }
  return selected;
 };
 const urgent=take(local.filter(a=>a.urgent&&recent(a,12)),1)[0];
 const pinned=local.filter(a=>Number(a.featured)>0&&recent(a,24)).sort((a,b)=>Number(a.featured)-Number(b.featured));
 const hero=take([...pinned.filter(a=>Number(a.featured)===1),...local],1)[0];
 const sidebarStories=take([...pinned,...local],4);
 const latestLimit=8;
 const latestCandidates=local.filter(item=>!displayedIds.has(String(item.id))).slice(0,latestLimit);
 const latestIds=new Set(latestCandidates.map(item=>String(item.id)));
 const pairedEditorials=new Map(['cultura-e-turismo','economia-e-agro'].map(key=>{
  const candidates=local.filter(item=>item.category===key);
  // Prefer articles outside the latest grid, then reserve its oldest candidates if needed.
  const outsideLatest=candidates.filter(item=>!latestIds.has(String(item.id)));
  const insideLatest=candidates.filter(item=>latestIds.has(String(item.id))).reverse();
  const reserved=take([...outsideLatest,...insideLatest],3);
  const reservedIds=new Set(reserved.map(item=>String(item.id)));
  return [key,candidates.filter(item=>reservedIds.has(String(item.id)))];
 }));
 const latest=take(local,latestLimit);
 const localIds=new Set(local.map(a=>String(a.id)));
 const mostRead=take(ranking.filter(a=>localIds.has(String(a.id))||regional(a)),5);
 const closest=take(local.filter(a=>tocantinsBySlug.has(slugify(a.city||''))),3);
 const editorials=['politica','cidades','seguranca','economia-e-agro','saude','cultura-e-turismo','brasil']
  .map(key=>({key,stories:pairedEditorials.get(key)??take(key==='brasil'?national:local.filter(a=>a.category===key),4)}))
  .filter(section=>section.stories.length);
 const regionalStories=[...closest,...local.filter(a=>!displayedIds.has(String(a.id))&&tocantinsBySlug.has(slugify(a.city||''))).slice(0,45)];
 const rankedCities=tocantinsCityRank(cityCounts);
 return {all,hero,urgent,sidebarStories,latest,mostRead,editorials,regionalStories,topCities:rankedCities.filter(city=>city.total>0).slice(0,10),municipalities:rankedCities.map(city=>city.name),homePublication:date=>homePublication(date,now),homePhotoAlt};
}
