import { randomBytes,createHash } from 'node:crypto';
import { transaction } from './postgres.js';
import { dayInSaoPaulo } from './reader-experience.js';
import { slugify } from './db.js';

export const portalDefaults={public_url:'',indexing:'0',legal_owner:'',privacy_email:'',privacy_reviewed:'0',terms_reviewed:'0',privacy_updated:'',terms_updated:'',
  privacy_text:`Quem responde pelo portal
Responsável: [preencher nas configurações]. Contato de privacidade: [preencher nas configurações]. Esta página é uma base em revisão.

Dados e finalidades
O Giro63 utiliza uma sessão para autenticação, proteção de formulários e funcionamento do portal. Contas da redação contêm nome, e-mail, perfil e senha protegida. A sessão expira após oito horas. O portal mantém registros editoriais e de campanhas no banco local.

Estatísticas opcionais
Somente após aceitar estatísticas, registramos visualizações públicas agregadas por página e dia, no horário de São Paulo. Não guardamos IP, identidade, termos pesquisados ou parâmetros completos de URL nesses indicadores. Não medimos visitantes únicos. Os totais são mantidos por 12 meses. Um identificador aleatório por carregamento expira em cinco minutos e evita duplicidades. A preferência de cookies vale por seis meses e pode ser alterada no rodapé; recusar interrompe novas medições, sem apagar totais já agregados.

Ranking e publicidade
As estatísticas opcionais são distintas dos contadores locais existentes: Mais lidas conta acessos por matéria, com intervalo de 30 minutos por sessão, e exibe a janela de sete dias. A publicidade utiliza identificadores temporários para medir exibições e cliques, sem IP nesses registros. Esses mecanismos não enviam dados a uma ferramenta externa de Analytics. A sessão pode conter o controle temporário de leituras; totais diários de matérias e campanhas ficam no SQLite e nos backups. Uma política de retenção desses históricos e backups deve ser definida pelo responsável antes da publicação.

Compartilhamento e serviços
As fontes e imagens do portal são servidas localmente. Ao abrir WhatsApp, redes sociais ou endereços dos anunciantes, você acessa serviços sujeitos às próprias políticas. O portal não instala Google Analytics nesta versão. A hospedagem futura e seus registros técnicos devem ser descritos antes do lançamento.

Seus direitos e contato
Solicitações de acesso, correção e eliminação de dados pessoais podem ser encaminhadas ao contato de privacidade informado nesta página. O responsável deverá avaliar a solicitação e as obrigações de conservação aplicáveis. As finalidades, bases legais, prazos dos registros editoriais e fornecedores de hospedagem precisam de revisão antes da publicação.`,
  terms_text:`Sobre o Giro63
Portal de notícias do Tocantins. Responsável e canal de contato constam nesta página e na Política de Privacidade. Esta versão é uma base em revisão.

Conteúdo editorial
Matérias são identificadas por autoria, data e fontes quando disponíveis. Conteúdo demonstrativo é sinalizado e não constitui notícia apurada. Solicitações de correção e direito de resposta devem ser encaminhadas ao contato da redação; a equipe avaliará cada solicitação conforme a Política Editorial.

Uso e direitos autorais
Textos, marcas e imagens estão sujeitos aos direitos de seus titulares e às licenças indicadas. Compartilhe o endereço original da matéria. Reprodução de conteúdo deve observar autorização, atribuição, licenças e os limites legais aplicáveis; uma licença de uma imagem não se estende automaticamente a todo o portal.

Publicidade e links
Anúncios são identificados como Publicidade. A contratação de produtos e serviços anunciados ocorre com seus fornecedores. Links externos levam a páginas com regras e políticas próprias. Conteúdo comercial deve permanecer distinguível da cobertura editorial.

Uso responsável e disponibilidade
Não utilize o portal para atividades ilícitas, tentativas de acesso indevido ou interrupção do serviço. O portal pode passar por manutenção e correções. Estes termos não afastam direitos previstos na legislação aplicável.

Privacidade e atualizações
O tratamento de dados é descrito na Política de Privacidade. Alterações destes termos deverão ter data e versão atualizadas. Dados do responsável, canais de atendimento e revisão jurídica/editorial devem ser concluídos antes do lançamento.`};

export function legalReady(settings,key){return settings[key+'_reviewed']==='1'&&!!settings.legal_owner.trim()&&/^\S+@\S+\.\S+$/.test(settings.privacy_email)&&settings[key+'_text'].trim().length>=100;}
export function originFor(settings){return settings.public_url||process.env.PUBLIC_URL||(process.env.VERCEL_URL?'https://'+process.env.VERCEL_URL:`http://localhost:${process.env.PORT||3000}`);}
export function validPublicUrl(value){try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash?u.origin:'';}catch{return '';}}
const xml=value=>String(value).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
const cookie=req=>String(req.headers.cookie||'').split(';').map(v=>v.trim()).includes('giro63.statistics=accepted');
const validDay=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;

export async function mountPortal(app,{db,requireUser,editor,checkCsrf,flash}){
  const insert=db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)');for(const [k,v] of Object.entries(portalDefaults))(await insert.run(k,v));
  if(db.dialect!=='postgres'){
    await db.exec('CREATE TABLE IF NOT EXISTS audience_daily(day TEXT NOT NULL,path TEXT NOT NULL,views INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(day,path))');
    await db.exec('CREATE TABLE IF NOT EXISTS audience_deliveries(token_hash TEXT PRIMARY KEY,path TEXT NOT NULL,expires_at BIGINT NOT NULL,used INTEGER NOT NULL DEFAULT 0)');
  }
  const tokenHash=value=>createHash('sha256').update(value).digest('hex');let lastCleanup='',lastExpiredCleanup=0;
  const cleanup=async (now=Date.now())=>{
    if(now-lastExpiredCleanup>=60000){
      await db.prepare('DELETE FROM audience_deliveries WHERE expires_at<=?').run(now);
      lastExpiredCleanup=now;
    }
    const today=dayInSaoPaulo(now);if(today!==lastCleanup){const limit=new Date(today+'T12:00:00Z');limit.setUTCFullYear(limit.getUTCFullYear()-1);(await db.prepare('DELETE FROM audience_daily WHERE day<?').run(limit.toISOString().slice(0,10)));lastCleanup=today;}
  };
  (await cleanup());
  app.use((req,res,next)=>{
    const render=res.render.bind(res);
    const renderPage=async (view,data={},callback)=>{
      if(data.error)data={...data,error:String(data.error).replaceAll('8 MB',(res.locals.uploadLimitMb||8)+' MB')};
      const values={...res.locals,...data},s=values.settings,base=originFor(s),fieldErrors={...(data.fieldErrors||{})};
      if(values.error){
        const add=name=>{fieldErrors[name]=values.error;};
        if(view==='edit'){
          const a=values.article;
          if(!a.title)add('title');if(!a.summary)add('summary');if(!a.body.replace(/<[^>]*>/g,'').trim())add('body-editor');if(!values.categories.some(c=>c[0]===a.category))add('category');
          if(/imagem|arquivo|8 MB|megapixel/i.test(values.error))add('image');if(/crédito/i.test(values.error)&&!a.credit)add('credit');if(/fontes/i.test(values.error)&&!a.sources)add('sources');
        }
        if(view==='login'){add('email');add('password');}
        if(view==='ad-edit'){const a=values.item;if(!a.name)add('name');if(!a.alt)add('alt');if(!['top','middle','sidebar'].includes(a.position))add('position');if(/endereço|HTTP/i.test(values.error))add('link');if(/término|início|data/i.test(values.error)){add('starts_at');add('ends_at');}if(/imagem|arquivo|MB|megapixel/i.test(values.error))add('image');}
        if(view==='edit'&&/sugestão|aprovar|recorte|HTTPS|imagem/i.test(values.error)){for(const key of ['photo_photographer','photo_source','photo_source_url','photo_license','cover_alt'])if(!req.body[key])add(key);if(/recorte/.test(values.error)){add('photo_x');add('photo_y');}}
        if(view==='settings'){if(!String(req.body.name||'').trim())add('name');if(req.body.email&&!/^\S+@\S+\.\S+$/.test(req.body.email))add('email');if(req.body.instagram)add('instagram');}
        if(view==='team'){for(const name of ['name','email','password','role'])add(name);}
        if(view==='categories')add('name');
      }
      let title=values.title,description=values.description,canonical=req.path; if(req.path.startsWith('/tag/'))description=values.heading+': notícias e informações do Giro63.';
      if(view==='home'){title='Notícias do Tocantins';description='Acompanhe notícias, cidades, política, economia e cultura do Tocantins no Giro63.';}
      if(view==='listing'){description=`${values.heading}: acompanhe as notícias, reportagens e informações do Giro63 sobre o Tocantins.`;if(values.page>1){title+=` — Página ${values.page}`;description+=` Página ${values.page}.`;canonical+='?page='+values.page;}}
      if(view==='institutional')description={sobre:'Conheça o Giro63, portal dedicado às notícias e histórias do Tocantins.',expediente:'Conheça os responsáveis e o expediente editorial do Giro63.',contato:'Fale com a redação do Giro63: sugestões de pauta, correções e atendimento.',anuncie:'Conheça os espaços de publicidade do Giro63 e fale com a equipe comercial.','politica-editorial':'Conheça os compromissos de apuração, transparência e correção do Giro63.'}[req.params.slug]||description;
      if(view==='legal')description=values.legalKey==='privacy'?'Como o Giro63 utiliza dados, cookies, estatísticas e canais de privacidade.':'Regras de uso, direitos autorais, publicidade e conteúdo editorial do Giro63.';
      const noindex=s.indexing!=='1'||!s.public_url||req.path.startsWith('/admin')||req.path==='/busca'||res.statusCode>=400||!!values.article?.demo||(view==='legal'&&!legalReady(s,values.legalKey));
      if(noindex)res.set('X-Robots-Tag','noindex, nofollow');
      const image=values.article?.photo_share||(values.article?.cover&&values.editorialImage?values.editorialImage(values.article.cover).src:'/images/og-giro63.png');
      const metadata={url:base+canonical,image:new URL(image,base).href,type:view==='article'?'article':'website'};
      let structuredData=null;
      if(view==='home')structuredData={'@context':'https://schema.org','@type':'NewsMediaOrganization',name:s.name,url:base+'/',logo:new URL('/images/giro63-assinatura-oficial.webp',base).href,...(s.instagram?{sameAs:[s.instagram]}:{})};
      if(view==='article'&&!values.preview&&!values.article?.demo&&values.article?.status==='published'){
        const a=values.article;
        structuredData={'@context':'https://schema.org','@type':'NewsArticle',headline:a.title,description:a.summary,mainEntityOfPage:metadata.url,image:[metadata.image],datePublished:a.published_at,dateModified:a.updated_at,author:{'@type':'Organization',name:a.byline||s.name},publisher:{'@type':'NewsMediaOrganization',name:s.name,logo:{'@type':'ImageObject',url:new URL('/images/giro63-assinatura-oficial.webp',base).href}}};
      }
      let token='';const measurable=req.method==='GET'&&!values.user&&res.statusCode===200&&['home','listing','article','institutional','legal'].includes(view)&&req.path!=='/busca';
      if(measurable){await cleanup();token=randomBytes(24).toString('hex');await db.prepare('INSERT INTO audience_deliveries(token_hash,path,expires_at) VALUES(?,?,?)').run(tokenHash(token),req.path,Date.now()+300000);res.set('Cache-Control','private, no-store');}
      return render(view,{...data,title,description,metadata,structuredData,noindex,audienceToken:token,fieldErrors},callback);
    };
    res.render=(...args)=>renderPage(...args).catch(next);
    res.locals.audienceToken='';res.locals.noindex=true;next();
  });
  app.get('/robots.txt',(req,res)=>{const s=res.locals.settings;res.type('text/plain').send(s.indexing==='1'&&s.public_url?`User-agent: *\nDisallow: /admin\nDisallow: /busca\nSitemap: ${s.public_url}/sitemap.xml\n`:'User-agent: *\nDisallow: /\n');});
  app.get('/sitemap.xml',async (req,res)=>{
    const s=res.locals.settings;if(!s.public_url)return res.status(503).set('Retry-After','3600').type('text/plain').send('Configure a URL pública antes de gerar o sitemap.');
    if(s.indexing!=='1')return res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
    const entries=['/','/ultimas',...['sobre','expediente','politica-editorial','contato','anuncie'].map(p=>'/pagina/'+p)];
    if(legalReady(s,'privacy'))entries.push('/pagina/privacidade');if(legalReady(s,'terms'))entries.push('/pagina/termos-de-uso');
    const tags=await db.prepare("SELECT DISTINCT t.slug FROM tags t JOIN article_tags a ON a.tag_slug=t.slug JOIN articles n ON n.id=a.article_id WHERE n.status='published' AND n.demo=0").all();entries.push(...tags.map(t=>'/tag/'+t.slug));
    const articles=(await db.prepare("SELECT slug,category,city FROM articles WHERE status='published' AND demo=0 ORDER BY published_at DESC").all());
    for(const a of articles){entries.push('/noticia/'+a.slug,'/editoria/'+a.category);if(a.city.trim())entries.push('/cidade/'+slugify(a.city));}
    res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...new Set(entries)].map(p=>'<url><loc>'+xml(s.public_url+p)+'</loc></url>').join('')+'</urlset>');
  });
  for(const [slug,key,title] of [['privacidade','privacy','Política de privacidade'],['termos-de-uso','terms','Termos de uso']])app.get('/pagina/'+slug,(req,res)=>res.render('legal',{title,legalKey:key,ready:legalReady(res.locals.settings,key)}));
  app.post('/preferencias-cookies',checkCsrf,(req,res)=>{
    if(!['accepted','rejected'].includes(req.body.choice))return res.sendStatus(400);
    const expires=new Date();expires.setMonth(expires.getMonth()+6);
    res.cookie('giro63.statistics',req.body.choice,{expires,sameSite:'lax',httpOnly:true,secure:req.secure,path:'/'});res.set('Cache-Control','no-store').sendStatus(204);
  });
  app.get('/preferencias-cookies',(req,res)=>res.set('Cache-Control','no-store').json({choice:cookie(req)?'accepted':String(req.headers.cookie||'').split(';').some(v=>v.trim()==='giro63.statistics=rejected')?'rejected':null}));
  app.post('/audiencia/visualizacao',checkCsrf,async (req,res)=>{
    await cleanup();res.set('Cache-Control','no-store');
    if(res.locals.user||!cookie(req)||!/^[a-f0-9]{48}$/.test(String(req.body.token||'')))return res.sendStatus(403);
    const recorded=await transaction(db,async()=>{
      const hash=tokenHash(req.body.token);
      if(db.dialect==='postgres')await db.prepare('SELECT pg_advisory_xact_lock(hashtext(?))').get(hash);
      const token=await db.prepare('SELECT * FROM audience_deliveries WHERE token_hash=? AND expires_at>? AND used=0').get(hash,Date.now());
      if(!token)return false;
      await db.prepare('UPDATE audience_deliveries SET used=1 WHERE token_hash=?').run(hash);
      await db.prepare('INSERT INTO audience_daily(day,path,views) VALUES(?,?,1) ON CONFLICT(day,path) DO UPDATE SET views=views+1').run(dayInSaoPaulo(),token.path);return true;
    });res.sendStatus(recorded?204:403);
  });
  app.get('/admin/audiencia',requireUser,editor,async (req,res)=>{
    (await cleanup());
    const decode=v=>{try{return decodeURIComponent(v);}catch{return v;}},DAY=86400000,at=day=>Date.parse(day+'T12:00:00Z'),iso=ms=>new Date(ms).toISOString().slice(0,10);
    const today=dayInSaoPaulo(),defaultFrom=iso(at(today)-29*DAY);
    let from=String(req.query.from||defaultFrom),to=String(req.query.to||today),error='';
    if(!validDay(from)||!validDay(to)||from>to||at(to)-at(from)>365*DAY){error='Escolha datas válidas e um período de até 366 dias.';from=defaultFrom;to=today;res.status(400);}
    const rows=(await db.prepare('SELECT day,SUM(views) views FROM audience_daily WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day').all(from,to));
    const pages=(await db.prepare('SELECT path,SUM(views) views FROM audience_daily WHERE day BETWEEN ? AND ? GROUP BY path ORDER BY views DESC,path LIMIT 100').all(from,to));
    const days=[];for(let t=at(from);t<=at(to);t+=DAY){const day=iso(t);days.push({day,views:Number(rows.find(r=>r.day===day)?.views)||0});}
    const total=days.reduce((sum,d)=>sum+d.views,0),span=days.length;
    // Período anterior, com a mesma duração, para a comparação.
    const prevTo=iso(at(from)-DAY),prevFrom=iso(at(from)-span*DAY);
    const previous=Number((await db.prepare('SELECT COALESCE(SUM(views),0) views FROM audience_daily WHERE day BETWEEN ? AND ?').get(prevFrom,prevTo))?.views)||0;
    const best=days.reduce((a,d)=>d.views>a.views?d:a,{day:from,views:0});
    // Títulos das matérias, para exibir texto legível no lugar do endereço.
    const slugs=pages.filter(x=>x.path.startsWith('/noticia/')).map(x=>decode(x.path.slice(9)).replace(/\/$/,''));
    const titles=new Map();
    if(slugs.length)for(const a of (await db.prepare('SELECT slug,title FROM articles WHERE slug IN ('+slugs.map(()=>'?').join(',')+')').all(...slugs)))titles.set(a.slug,a.title);
    const kind=path=>path==='/'?'Página inicial':path.startsWith('/noticia/')?'Matérias':path.startsWith('/editoria/')?'Editorias':path.startsWith('/tag/')?'Assuntos':path.startsWith('/cidade/')?'Cidades':'Outras páginas';
    const groups=new Map();
    const ranked=pages.map(x=>{const label=kind(x.path),title=label==='Matérias'?titles.get(decode(x.path.slice(9)).replace(/\/$/,'')):'';groups.set(label,(groups.get(label)||0)+Number(x.views));return {path:x.path,views:Number(x.views),kind:label,title:title||''};});
    const grouped=[...groups].map(([label,views])=>({label,views})).sort((a,b)=>b.views-a.views);
    const presets=[['Últimos 7 dias',6],['Últimos 30 dias',29],['Últimos 90 dias',89],['Últimos 12 meses',364]].map(([label,back])=>{const f=iso(at(today)-back*DAY);return {label,from:f,to:today,active:from===f&&to===today};});
    res.render('audience',{title:'Audiência',from,to,today,error,days,pages:ranked,total,previous,hasPrevious:previous>0,best,average:total/Math.max(1,span),span,grouped,presets,previousRange:{from:prevFrom,to:prevTo}});
  });
  app.get('/admin/portal',requireUser,editor,(req,res)=>res.render('portal-settings',{title:'Busca e privacidade',error:'',fieldErrors:{}}));
  app.post('/admin/portal',requireUser,editor,checkCsrf,async (req,res)=>{
    const old=res.locals.settings,settings={...old};for(const k of ['public_url','legal_owner','privacy_email','privacy_text','terms_text'])settings[k]=String(req.body[k]||'').trim().slice(0,k.endsWith('_text')?20000:250);
    settings.indexing=req.body.indexing==='on'?'1':'0';settings.privacy_reviewed=req.body.privacy_reviewed==='on'?'1':'0';settings.terms_reviewed=req.body.terms_reviewed==='on'?'1':'0';const fieldErrors={};
    if(settings.public_url&&!validPublicUrl(settings.public_url))fieldErrors.public_url='Use a origem completa, como https://seu-dominio.com.br, sem caminhos ou credenciais.';
    else if(settings.public_url)settings.public_url=validPublicUrl(settings.public_url);
    if(settings.indexing==='1'&&!settings.public_url)fieldErrors.public_url='Configure a URL pública para permitir indexação.';
    if(settings.privacy_email&&!/^\S+@\S+\.\S+$/.test(settings.privacy_email))fieldErrors.privacy_email='Informe um e-mail válido.';
    for(const key of ['privacy','terms'])if(settings[key+'_reviewed']==='1'&&!legalReady(settings,key)){fieldErrors[key+'_reviewed']='Preencha responsável, contato de privacidade e texto com pelo menos 100 caracteres antes de marcar como revisado.';}
    if(Object.keys(fieldErrors).length)return res.status(400).render('portal-settings',{title:'Revise as configurações',settings,error:'Revise os campos indicados. Nenhuma alteração foi salva.',fieldErrors});
    const update=db.prepare('UPDATE settings SET value=? WHERE key=?');await transaction(db,async()=>{for(const k of Object.keys(portalDefaults)){if(k.endsWith('_updated'))continue;(await update.run(settings[k],k));}for(const key of ['privacy','terms'])if(settings[key+'_text']!==old[key+'_text']||settings[key+'_reviewed']!==old[key+'_reviewed']||settings.legal_owner!==old.legal_owner||settings.privacy_email!==old.privacy_email)(await update.run(new Date().toISOString(),key+'_updated')); });
    flash(req,'Busca e privacidade atualizadas.');res.redirect('/admin/portal');
  });
}
