import {createHash} from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import {dayInSaoPaulo} from './reader-experience.js';
const clean=v=>sanitizeHtml(String(v||''),{allowedTags:[],allowedAttributes:{}}).replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
export const digest=v=>createHash('sha256').update(v).digest('hex');
export const photoVersion=a=>digest(JSON.stringify([a.cover,a.credit,a.cover_alt,a.photo_photographer,a.photo_source,a.photo_source_url,a.photo_license]));
export const sourceVersion=a=>digest(JSON.stringify([a.title,a.summary,a.body,a.category,a.city,a.cover,a.credit,a.sources,a.photo_license,a.photo_source_url]));
export function articleLink(a,publicUrl){const u=new URL(publicUrl);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Configure a URL pública do portal.');return u.origin+'/noticia/'+encodeURIComponent(a.slug);}
export const publicCaption=value=>String(value||'').replace(/^[^\r\n]+/,socialHeadline).replace(/^(Imagem:[^\r\n]*?)[ \t]*(?:[—–-][ \t]*)?direitos a conferir\.?[ \t]*$/gim,(_,credit)=>credit.trim().replace(/[.]+$/,'')+'.');
const socialPhrases=[
 [/\b(encontrad[oa]s?|localizad[oa]s?) mort[oa]s?\b/giu,'$1 sem vida'],
 [/(?<![\p{L}\p{N}])(é|foi) mort[oa] a tiros\b/giu,'$1 vítima fatal de disparos'],
 [/\b(morre|morreu) após ser balead([oa])\b/giu,'$1 após ser atingid$2 por disparos']
];
export function socialHeadline(value){
 let headline=clean(value);
 for(const [pattern,replacement] of socialPhrases)headline=headline.replace(pattern,replacement);
 return headline;
}
function editorialParagraphs(body){
 return Array.from(String(body||'').matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi),m=>clean(m[1])).filter(p=>p&&!/^(Conteúdo preparado|Leia (também|mais|a publicação original))/i.test(p));
}
export function cardSummaryDetails(body){
 const segmenter=new Intl.Segmenter('pt-BR',{granularity:'sentence'});
 return editorialParagraphs(body).flatMap(paragraph=>Array.from(segmenter.segment(paragraph),part=>part.segment.trim())).filter(sentence=>sentence.length>=35&&sentence.length<=300).slice(0,16);
}
export function captionFor(a,url,tags=[]){
 const summary=clean(a.summary),credit=a.credit?'Imagem: '+clean(a.credit).replace(/[.]+$/,'')+'.':'',source=a.sources?'Fonte: '+clean(a.sources).replace(/https?:\/\/\S+/gi,'').replace(/[\s—–|:-]+$/g,''):'';
 const hashtags=tags.slice(0,3).map(t=>clean(t.name||t).replace(/[^\p{L}\p{N}]/gu,'')).filter(Boolean).map(t=>'#'+t).join(' ');
 // Extractive preparation: never paraphrase allegations, numbers or names.
 const paragraphs=editorialParagraphs(a.body);
 const lead=summary||paragraphs[0]||'';
 const footer=[source,publicCaption(credit)].filter(Boolean).join('\n');
 const parts=[socialHeadline(a.title),lead];
 const ending=['Link da matéria na íntegra nos stories.',footer,hashtags];
 const format=()=>[...parts,...ending].filter(Boolean).join('\n\n');
 let extra=0;
 for(const paragraph of paragraphs){
  if(extra===2||parts.join(' ').length>=880)break;
  if(parts.some(part=>part.toLowerCase().includes(paragraph.toLowerCase())||paragraph.toLowerCase().includes(part.toLowerCase())))continue;
  if(format().length+paragraph.length+2>2200)continue;
  parts.push(paragraph);
  extra++;
 }
 const caption=format();
 if(caption.length>2200)throw Error('A legenda ultrapassa 2.200 caracteres. Ajuste o resumo ou os créditos antes de preparar.');return caption;
}
export function socialImageReady(a){return !!a.cover&&!/\/(og-giro63\.png|cerrado\.jpg)(?:$|\?)/.test(a.cover)&&['credit','cover_alt','photo_source_url'].every(k=>String(a[k]||'').trim());}
export function missedInstagramDay(article,post,now){
 if(!post.auto_candidate||post.test_requested)return false;
 const published=Date.parse(article.published_at);
 return !Number.isFinite(published)||published>now||dayInSaoPaulo(published)!==dayInSaoPaulo(now);
}
export function eligibility(a,post,mode,connection,now=Date.now()){
 if(mode==='paused')return 'Fila do Instagram pausada.';
 if(a.archived_at||a.deleted_at)return 'Matéria arquivada ou na lixeira.';
 if(a.demo)return 'Conteúdo demonstrativo não é enviado ao Instagram.';
 if(a.status!=='published')return 'Aguardando publicação da matéria no site.';
 if(missedInstagramDay(a,post,now))return 'Prazo do envio automático encerrado. A publicação no site é de outro dia ou ainda não chegou ao horário.';
 if(a.blockers){try{if(JSON.parse(a.blockers).some(c=>c!=='IMAGE_PENDING'))return 'Conclua os bloqueios editoriais da matéria antes de enviar.';}catch{return 'Confira a classificação editorial da matéria.';}}
 if(Number(a.review_pending))return 'Aguardando conclusão da conferência editorial.';
 if(!socialImageReady(a))return 'Informe uma foto, o crédito, o texto alternativo e o endereço original.';
 if(post.source_version!==sourceVersion(a))return 'A matéria mudou. Atualize a preparação.';
 if(Number(post.test_requested)!==2&&(post.rights_version!==photoVersion(a)||!post.approved_by))return 'Autorize o uso desta fotografia nas redes sociais.';
 if(post.cancelled)return 'Envio cancelado pela redação.';
 if(!connection||Number(connection.expires_at)<=now)return 'Conecte novamente a conta empresarial do Instagram.';
 if(mode!=='auto'&&!post.test_requested)return 'Modo de preparação: envio automático desativado.';
 if(!post.auto_candidate&&!post.test_requested)return 'Matéria anterior à ativação. Envio somente como teste explícito do editor.';
 return '';
}
