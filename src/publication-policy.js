const qualifierPatterns=[/suspeit[oa]s?/i,/segundo a pol[ií]cia/i,/alega[cç][aã]o/i,/acusad[oa]s?/i];
export function attributionTerms(source){
 return qualifierPatterns.map(pattern=>String(source).match(pattern)?.[0]).filter(Boolean);
}
import {createHash} from 'node:crypto';
export const issueLabels={PHOTO_REVIEW:'Foto com crédito — conferir origem, contexto e direitos de uso',SOURCE_UNAUTHORIZED:'Fonte sem autorização de reutilização',INSUFFICIENT_FACTS:'Informação factual insuficiente',DUPLICATE:'Possível duplicidade não resolvida',UNCONFIRMED_NUMBER:'Número não confirmado',UNCONFIRMED_QUOTE:'Citação não confirmada',GENERATION_FAILED:'Falha na geração',INVALID_CONTENT:'Conteúdo inválido',IMAGE_PENDING:'Imagem ou autorização pendente',UNKNOWN_ALERT:'Alerta não classificado',LEGACY_REVIEW:'Conferência prévia da versão antiga',ATTRIBUTION_LOST:'Atribuição ou condição de suspeita removida',SENSITIVE:'Tema sensível',TAGS:'Tags sugeridas',CITY_ABSENT:'Cidade ausente ou não confirmada',SHORT_COMPLETE:'Texto curto: conferir os detalhes disponíveis',SOURCE_UPDATED:'Fonte atualizada após a preparação'};
export const insufficientFacts=text=>String(text||'').replace(/<[^>]*>/g,'').trim().length<40;
export const pendingCodes=new Set(['PHOTO_REVIEW','SENSITIVE','TAGS','CITY_ABSENT','SHORT_COMPLETE','SOURCE_UPDATED']);
export const parseCodes=value=>{try{const list=JSON.parse(value||'[]');return Array.isArray(list)&&list.every(x=>typeof x==='string')?list:['UNKNOWN_ALERT'];}catch{return ['UNKNOWN_ALERT'];}};
export const splitIssues=codes=>({blockers:[...new Set(codes.filter(c=>!pendingCodes.has(c)))],pending:[...new Set(codes.filter(c=>pendingCodes.has(c)))]});
export const contentHash=a=>createHash('sha256').update([a.title,a.summary,a.body,a.city].join('\n')).digest('hex');
function numbers(text){
 const matches=text.matchAll(/\d+(?:[.,]\d+)*(?:\s+(mil|milh(?:ão|ões)|bilh(?:ão|ões))\b)?/giu);
 return new Set(Array.from(matches,([value,scale])=>{
  const digits=value.replace(/\s.*$/s,'');
  if(!/^\d+(?:,\d+)?$|^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(digits))return value;
  const unit=scale?.toLowerCase();
  const decimals=unit==='mil'?3:unit?.startsWith('milh')?6:unit?.startsWith('bilh')?9:0;
  const [whole,fraction='']=digits.replaceAll('.','').split(',');
  const shifted=fraction.padEnd(decimals,'0');
  const integer=(whole+shifted.slice(0,decimals)).replace(/^0+(?=\d)/,'');
  const remainder=shifted.slice(decimals).replace(/0+$/,'');
  return remainder?integer+','+remainder:integer;
 }));
}
export function factIssues(text,source){
 const codes=[],known=numbers(source);
 if([...numbers(text)].some(n=>!known.has(n)))codes.push('UNCONFIRMED_NUMBER');
 const normalize=t=>t.normalize('NFC').replace(/\s+/g,' ').trim().toLowerCase();
 const quotes=[...text.matchAll(/["“«]([^"”»]+)["”»]/g)].map(m=>normalize(m[1]));
 if(quotes.some(q=>!normalize(source).includes(q)))codes.push('UNCONFIRMED_QUOTE');
 for(const qualifier of qualifierPatterns)if(qualifier.test(source)&&!qualifier.test(text))codes.push('ATTRIBUTION_LOST');
 return [...new Set(codes)];
}
export function imageEligible(article,approvedCover){
 return !!approvedCover&&article.cover===approvedCover&&!/\/(?:og-giro63\.png|cerrado\.jpg)(?:$|\?)/.test(article.cover)&&!!String(article.credit||'').trim();
}
export function publicationError(message){return Object.assign(new Error(message),{publication:true});}
export function sourceFooter(source,url){const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));return '<p>Conteúdo preparado a partir de informações de '+esc(source)+'. <a href="'+esc(url)+'">Leia a publicação original</a>.</p>';}
export function replaceStandardFooter(body,source,url){
 const next=sourceFooter(source,url),base=next.replace('preparado a partir','preparado com auxílio de inteligência artificial, a partir');
 const variants=[base,base.replace('informações de ','informações da '),base.replace('informações de ','informações do ')].flatMap(old=>[old,old.replaceAll('"','\\"')]);
 const matches=variants.flatMap(old=>Array.from({length:body.split(old).length-1},()=>old));
 if(matches.length===1)return {body:body.replace(matches[0],next),changed:true};
 return {body,changed:false,needsReview:/<p\b[^>]*>Conteúdo preparado[^<]*inteligência artificial/i.test(body)};
}
