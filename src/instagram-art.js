import sharp from 'sharp';
import {create} from 'fontkit';
import {readFileSync} from 'node:fs';
import {cropGeometry} from '../public/crop-geometry.js';
const root=new URL('../public/',import.meta.url);
const width=(text,font,size)=>font.layout(text).glyphs.reduce((sum,g)=>sum+g.advanceWidth,0)*size/font.unitsPerEm;
function lines(text,font,size,maxWidth){const result=[];let line='';for(const word of String(text).replace(/\s+/g,' ').trim().split(' ')){if(width(word,font,size)>maxWidth)throw Error('Palavra muito longa para a arte. Ajuste o título social.');if(line&&width(line+' '+word,font,size)>maxWidth){result.push(line);line=word;}else line=line?line+' '+word:word;}if(line)result.push(line);return result;}
function paths(text,font,size,x,y,color){const run=font.layout(text),scale=size/font.unitsPerEm;let cursor=x,out='';for(let i=0;i<run.glyphs.length;i++){const p=run.positions[i];out+='<path fill="'+color+'" transform="translate('+(cursor+p.xOffset*scale)+' '+(y-p.yOffset*scale)+') scale('+scale+' '+(-scale)+')" d="'+run.glyphs[i].path.toSVG()+'"/>';cursor+=p.xAdvance*scale;}return out;}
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
const cardLayouts={
 feed:{height:1440,photo:730,tagX:68,tagY:702,textX:68,titleY:804,titleWidth:984,titleSize:61,leading:73,summaryY:1121,summarySize:26,footerLine:1254,markX:64,markY:1320,footerY:1343,siteX:1016},
 fallback:{height:1350,photo:640,tagX:64,tagY:615,textX:68,titleY:732,titleWidth:936,titleSize:64,leading:73,summaryY:1012,summarySize:30,footerLine:1157,markX:64,markY:1230,footerY:1253,siteX:1016},
 story:{height:1920,photo:930,tagX:56,tagY:907,textX:64,titleY:1049,titleWidth:970,titleSize:62,leading:69,summaryY:1285,summarySize:34,footerLine:1615,markX:82,markY:1729,footerY:1755,siteX:998}
};

async function renderGiroCard({image,headline,standfirst,category,x,y,format}){
 const layout=cardLayouts[format],story=format==='story';
 if(!layout)throw Error('Formato inválido.');
 const {height,photo,tagX,tagY,textX,titleY,titleWidth,titleSize,leading,summaryY,summarySize,footerLine,markX,markY,footerY,siteX}=layout;
 const ink='#fbfcfe',muted='#d8e4ec',site='portalgiro63.com.br';
 const summary=twoLineSummary(standfirst,summarySize,format==='feed'?936:952);
 let titleLines,size=titleSize,lineHeight;
 for(;size>=44;size-=2){
  titleLines=lines(headline,merriweather,size,titleWidth);
  lineHeight=Math.round(leading*size/titleSize);
  if(titleLines.length*lineHeight<=summaryY-titleY-(format==='feed'?28:48))break;
 }
 if(size<44)throw Error('Título e resumo não cabem na arte. Ajuste os textos sociais.');
 const summaryTop=format==='feed'?summaryY:titleY+titleLines.length*lineHeight+48;
 const labelSize=format==='feed'?26:32,tagHeight=format==='feed'?61:76;
 const label=String(category).toLocaleUpperCase('pt-BR'),labelWidth=width(label,interBold,labelSize);
 const tagWidth=Math.max(format==='feed'?277:240,labelWidth+(format==='feed'?36:100));
 if(tagWidth>952)throw Error('Editoria longa para o selo.');
 const original=await sharp(image,{limitInputPixels:25e6}).rotate().toBuffer({resolveWithObject:true});
 const crop=cropGeometry(original.info.width,original.info.height,1080,photo);
 const picture=await sharp(original.data).resize(crop.width,crop.height,{fit:'fill'}).extract({
  left:Math.round(crop.overflowX*x/100),top:Math.round(crop.overflowY*y/100),width:1080,height:photo
 }).toBuffer();
 const brand=await sharp(cardMark).resize({width:format==='feed'?172:undefined}).png().toBuffer();
 const rect=(left,top,w,h,color)=>`<rect x="${left}" y="${top}" width="${w}" height="${h}" fill="${color}"/>`;
 // The Figma gradient is relative to the entire card, including the area behind the photo.
 const art=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${height}"><defs>
  <linearGradient id="panel" ${format==='feed'?'gradientUnits="userSpaceOnUse" x1="369" y1="-80" x2="711" y2="1520"':'gradientTransform="matrix(.364815 .960417 -.960417 .205208 .980208 -.102604)"'}><stop offset=".5323" stop-color="#0e283f"/><stop offset=".9436" stop-color="#091e30"/></linearGradient>
  <clipPath id="panel-area"><rect x="0" y="${photo}" width="1080" height="${height-photo}"/></clipPath>
 </defs>
  <g clip-path="url(#panel-area)">${rect(0,0,1080,height,'url(#panel)')}</g>
  ${rect(0,photo,1080,5,'#22415a')}${rect(0,photo,180,5,'#ed521a')}
  <rect x="${tagX}" y="${tagY}" width="${tagWidth}" height="${tagHeight}" rx="${tagHeight/2}" fill="#ff6600"/>
  ${paths(label,interBold,labelSize,tagX+(tagWidth-labelWidth)/2,tagY+(format==='feed'?40:50),'#fbfcfe')}
  ${titleLines.map((line,i)=>paths(line,merriweather,size,textX,titleY+size*.91+i*lineHeight,ink)).join('')}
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

