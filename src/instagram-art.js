import sharp from 'sharp';
import {create} from 'fontkit';
import {readFileSync} from 'node:fs';
import {cropGeometry} from '../public/crop-geometry.js';
const root=new URL('../public/',import.meta.url);
function width(text,font,size,tracking=0){
 const run=font.layout(text);
 return run.advanceWidth*size/font.unitsPerEm+Math.max(0,run.glyphs.length-1)*tracking;
}
function lines(text,font,size,maxWidth,tracking){
 const result=[];
 let line='';
 for(const word of String(text).replace(/\s+/g,' ').trim().split(' ')){
  if(width(word,font,size,tracking)>maxWidth)throw Error('Palavra muito longa para a arte. Ajuste o título social.');
  const next=line?line+' '+word:word;
  if(line&&width(next,font,size,tracking)>maxWidth){
   result.push(line);
   line=word;
  }else line=next;
 }
 if(line)result.push(line);
 return result;
}
function paths(text,font,size,x,y,color,tracking=0){const run=font.layout(text),scale=size/font.unitsPerEm;let cursor=x,out='';for(let i=0;i<run.glyphs.length;i++){const p=run.positions[i];out+='<path fill="'+color+'" transform="translate('+(cursor+p.xOffset*scale)+' '+(y-p.yOffset*scale)+') scale('+scale+' '+(-scale)+')" d="'+run.glyphs[i].path.toSVG()+'"/>';cursor+=p.xAdvance*scale+tracking;}return out;}
export async function renderInstagramArt(options){
 if(options.template&&!['navy','light','overlay'].includes(options.template))throw Error('Modelo inválido.');
 return renderGiroCard({...options,x:options.x??50,y:options.y??50,format:options.format||'feed'});
}

const merriweather=create(readFileSync(new URL('fonts/merriweather-latin-700-normal.woff2',root)));
const inter=create(readFileSync(new URL('fonts/inter-latin-400-normal.woff2',root)));
const interBold=create(readFileSync(new URL('fonts/inter-latin-700-normal.woff2',root)));
const cardMark=readFileSync(new URL('images/giro63-card-story.svg',root));

function twoLineSummary(text,preferredSize,maxWidth){
 const words=String(text||'').trim().split(/\s+/);
 if(words.length<2)throw Error('Escreva um subtítulo com pelo menos duas palavras para ocupar duas linhas.');
 for(let size=preferredSize;size>=26;size-=2){
  let best;
  for(let split=1;split<words.length;split++){
   const first=words.slice(0,split).join(' '),second=words.slice(split).join(' ');
   const firstWidth=width(first,inter,size);
   if(firstWidth>maxWidth)break;
   const secondWidth=width(second,inter,size);
   if(secondWidth>maxWidth)continue;
   best=[first,second];
  }
  if(best)return {parts:best,size};
 }
 throw Error('Resumo longo para a arte. Encurte o subtítulo para caber em duas linhas.');
}
function threeLineSummary(text,size,maxWidth){
 const words=String(text||'').trim().split(/\s+/);
 if(words.length<3)throw Error('Escreva um subtítulo com pelo menos três palavras para ocupar três linhas.');
 let fallback;
 for(let first=words.length-2;first>=1;first--){
  const firstLine=words.slice(0,first).join(' ');
  if(width(firstLine,inter,size)>maxWidth)continue;
  for(let second=words.length-1;second>first;second--){
   const secondLine=words.slice(first,second).join(' ');
   const lastLine=words.slice(second).join(' ');
   if(width(secondLine,inter,size)>maxWidth||width(lastLine,inter,size)>maxWidth)continue;
   const result={parts:[firstLine,secondLine,lastLine],size};
   if(second<words.length-1)return result;
   fallback??=result;
  }
 }
 if(fallback)return fallback;
 throw Error('Resumo longo para a arte. Encurte o subtítulo para caber em três linhas.');
}
const cardLayouts={
 feed:{height:1440,photo:730,tagY:702,titleY:822,summaryY:1121,footerLine:1254,markY:1320,footerY:1343},
 fallback:{height:1350,photo:640,tagY:612,titleY:732,summaryY:1031,footerLine:1164,markY:1230,footerY:1253},
 story:{height:1920,photo:930,tagY:902,titleY:1022,summaryY:1321,footerLine:1615,markY:1729,footerY:1755}
};

async function renderGiroCard({image,headline,standfirst,category,x,y,format}){
 const layout=cardLayouts[format];
 if(!layout)throw Error('Formato inválido.');
 const {height,photo,tagY,titleY,summaryY,footerLine,markY,footerY}=layout;
 const textX=68,titleWidth=948,titleSize=57,titleTracking=-.6,leading=73,summarySize=26,markX=64,siteX=1016;
 const ink='#fbfcfe',muted='#d8e4ec',site='portalgiro63.com.br';
 let titleLines,size=titleSize,lineHeight;
 for(;size>=44;size-=2){
  titleLines=lines(headline,merriweather,size,titleWidth,titleTracking);
  lineHeight=Math.round(leading*size/titleSize);
  if(titleLines.length*lineHeight<=summaryY-titleY-28)break;
 }
 if(size<44)throw Error('Título e resumo não cabem na arte. Ajuste os textos sociais.');
 const summary=titleLines.length===3?threeLineSummary(standfirst,summarySize,936):twoLineSummary(standfirst,summarySize,936);
 const summaryTop=titleLines.length===3?titleY+titleLines.length*lineHeight+28:summaryY;
 const labelSize=26,tagHeight=61;
 const label=String(category).toLocaleUpperCase('pt-BR'),labelWidth=width(label,interBold,labelSize);
 const tagWidth=Math.max(277,labelWidth+36);
 if(tagWidth>952)throw Error('Editoria longa para o selo.');
 const original=await sharp(image,{limitInputPixels:25e6}).rotate().toBuffer({resolveWithObject:true});
 const crop=cropGeometry(original.info.width,original.info.height,1080,photo);
 const picture=await sharp(original.data).resize(crop.width,crop.height,{fit:'fill'}).extract({
  left:Math.round(crop.overflowX*x/100),top:Math.round(crop.overflowY*y/100),width:1080,height:photo
 }).toBuffer();
 const brand=await sharp(cardMark).resize({width:172}).png().toBuffer();
 const rect=(left,top,w,h,color)=>`<rect x="${left}" y="${top}" width="${w}" height="${h}" fill="${color}"/>`;
 // The Figma gradient is relative to the entire card, including the area behind the photo.
 const art=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${height}"><defs>
  <linearGradient id="panel" ${format==='feed'?'gradientUnits="userSpaceOnUse" x1="369" y1="-80" x2="711" y2="1520"':'gradientTransform="matrix(.364815 .960417 -.960417 .205208 .980208 -.102604)"'}><stop offset=".5323" stop-color="#0e283f"/><stop offset=".9436" stop-color="#091e30"/></linearGradient>
  <clipPath id="panel-area"><rect x="0" y="${photo}" width="1080" height="${height-photo}"/></clipPath>
 </defs>
  <g clip-path="url(#panel-area)">${rect(0,0,1080,height,'url(#panel)')}</g>
  ${rect(0,photo,1080,5,'#22415a')}${rect(0,photo,180,5,'#ed521a')}
  <ellipse cx="1027" cy="${height+156}" rx="274.5" ry="202" fill="#ff6600"/>
  <rect x="${textX}" y="${tagY}" width="${tagWidth}" height="${tagHeight}" rx="${tagHeight/2}" fill="#ff6600"/>
  ${paths(label,interBold,labelSize,textX+(tagWidth-labelWidth)/2,tagY+40,'#fbfcfe')}
  ${titleLines.map((line,i)=>paths(line,merriweather,size,textX,titleY+size*.91+i*lineHeight,ink,titleTracking)).join('')}
  ${summary.parts.map((line,i)=>paths(line,inter,summary.size,textX,summaryTop+summary.size*.89+i*40,muted)).join('')}
  ${rect(64,footerLine,952,1,'#365065')}${rect(markX+193,markY+6,1,24,'#365065')}
  ${paths('O Tocantins em movimento.',inter,24,markX+214,footerY,muted)}
  ${paths(site,inter,24,siteX-width(site,inter,24),footerY,muted)}
 </svg>`;
 return sharp({create:{width:1080,height,channels:3,background:'#091e30'}}).composite([
  {input:picture,left:0,top:0},
  {input:Buffer.from(art)},{input:brand,left:markX,top:markY}
 ]).jpeg({quality:90,chromaSubsampling:'4:4:4'}).toBuffer();
}
