import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import path from 'node:path';import os from 'node:os';import sharp from 'sharp';import request from 'supertest';
import {openDatabase,hashPassword} from '../src/db.js';import {initializeEditorial} from '../src/editorial-schema.js';import {captionFor,sourceVersion,photoVersion,eligibility,missedInstagramDay,socialHeadline} from '../src/instagram-content.js';import {renderInstagramArt} from '../src/instagram-art.js';import {syncInstagramArticle,runInstagram,prepareInstagramArt} from '../src/instagram-jobs.js';import {sealToken,unsealToken,MetaFailure} from '../src/instagram-meta.js';import {createApp} from '../src/server.js';import {validWorkflow} from '../src/workflow-auth.js';
const temp=()=>mkdtempSync(path.join(os.tmpdir(),'giro-instagram-')),secret='s'.repeat(64),stamp=()=>new Date().toISOString();
async function fixture(){const dir=temp(),db=openDatabase(dir);await initializeEditorial(db);db.prepare("UPDATE settings SET value='https://giro63.vercel.app' WHERE key='public_url'").run();const id=Number(db.prepare("INSERT INTO articles(slug,title,summary,body,category,cover,credit,cover_alt,photo_photographer,photo_source,photo_source_url,photo_license,sources,status,created_at,updated_at,published_at) VALUES('social','Suspeito é detido em Palmas','Segundo a polícia, um suspeito foi detido em Palmas.','<p>Segundo a polícia, um suspeito foi detido em Palmas.</p>','seguranca','/images/palmas.jpg','Autora / Agência','Imagem de arquivo','Autora','Agência','https://example.org/foto','Autorização para teste','Agência — https://example.org/noticia','published',?,?,?)").run(stamp(),stamp(),stamp()).lastInsertRowid);return {dir,db,id,close(){db.close();rmSync(dir,{recursive:true,force:true});}};}
const assets={save:async name=>name,signedUrl:async name=>'https://media.example/'+name,read:async()=>Buffer.from('jpeg')};
async function ready(f){const post=await syncInstagramArticle(f.db,f.id);f.db.prepare("UPDATE instagram_posts SET feed_path='feed',fallback_path='fallback',story_path='story',rights_version=?,approved_by=1,auto_candidate=1 WHERE id=?").run(photoVersion(f.db.prepare('SELECT * FROM articles WHERE id=?').get(f.id)),post.id);}
async function connected(f){f.db.prepare("INSERT INTO users(id,name,email,password,role) VALUES(1,'Editor','editor@example.test','hash','editor') ON CONFLICT DO NOTHING").run();f.db.prepare("UPDATE settings SET value='auto' WHERE key='instagram_mode'").run();f.db.prepare("INSERT INTO instagram_connection VALUES('main','123','portalgiro63','BUSINESS',?,?,?)").run(sealToken('test-token',secret),Date.now()+60*86400000,stamp());}
test('legenda é extrativa, mantém qualificadores, crédito e link; tokens são cifrados',()=>{
 const a={title:'Suspeito é detido',summary:'Segundo a polícia, o suspeito foi detido.',credit:'Autora / Agência — direitos a conferir',sources:'Agência — https://example.org',body:'<p>O caso aconteceu em Palmas, segundo a Polícia Civil.</p><p>Conteúdo preparado a partir da fonte.</p>'};
 const text=captionFor(a,'https://giro63.vercel.app/noticia/teste',[{name:'Segurança Pública'}]);assert.ok(text.includes(a.summary));assert.match(text,/Imagem: Autora/);assert.match(text,/#SegurançaPública/);assert.match(text,/aconteceu em Palmas/);assert.doesNotMatch(text,/direitos a conferir|Conteúdo preparado/);assert.ok(text.indexOf('Link da matéria')<text.indexOf('Fonte:'));assert.doesNotMatch(text,/https?:\/\//);assert.throws(()=>captionFor({...a,sources:'a'.repeat(2300)},'https://example.org'),/2.200/);
 assert.equal(socialHeadline('Mulher foi encontrada morta em Palmas'),'Mulher foi encontrada sem vida em Palmas');
 assert.equal(socialHeadline('Polícia investiga suspeita de homicídio'),'Polícia investiga suspeita de homicídio');
 const cipher=sealToken('only-test-token',secret);assert.ok(!cipher.includes('only-test-token'));assert.equal(unsealToken(cipher,secret),'only-test-token');assert.throws(()=>unsealToken(cipher,'x'.repeat(64)));
});
test('artes são JPEG em 3:4, 4:5 e 9:16 com fontes locais; textos grandes são recusados',async()=>{
 const input={image:readFileSync(new URL('../public/images/palmas.jpg',import.meta.url)),headline:'Informação que aproxima o Tocantins',standfirst:'Uma notícia com informações verificadas e atribuição à fonte.',category:'Cidades',credit:'Autora / Agência',source:'Agência'};
 for(const [format,height] of [['feed',1440],['fallback',1350],['story',1920]]){const result=await sharp(await renderInstagramArt({...input,format})).metadata();assert.equal(result.format,'jpeg');assert.equal(result.width,1080);assert.equal(result.height,height);assert.equal(result.hasAlpha,false);}
 await assert.rejects(renderInstagramArt({...input,headline:'Título de teste muito longo '.repeat(20)}),/Título longo|não cabem/);
});
test('cards usam os blocos de subtítulo conforme o tamanho do texto, sem marca na foto',async()=>{
 const image=await sharp({create:{width:1080,height:930,channels:3,background:'#263f56'}}).png().toBuffer();
 const examples=[
  ['Atendimento nas UPAs de Palmas continua parcial devido a salários atrasados de médicos',3],
  ['Relatório aponta que 9,1 milhões de alunos negros frequentam escolas sem saneamento básico pleno em várias cidades brasileiras',2],
  ['Concursos públicos no Tocantins oferecem vagas com remuneração de até R$ 21,9 mil',3,'Seleções no Tocantins oferecem salários de até R$ 21,9 mil.']
 ];
 const standfirst='Profissionais de saúde cobram três meses de vencimentos atrasados e mantêm atendimento restrito apenas a urgências e emergências na capital.';
 for(const [format,offset] of [['feed',0],['fallback',-90],['story',200]]){
  for(const [headline,expected,summary=standfirst] of examples){
   const summaryDetails=summary===standfirst?[]:['As seleções têm inscrições abertas em vários municípios e abrangem diferentes níveis de escolaridade.'];
   const art=await renderInstagramArt({image,headline,standfirst:summary,summaryDetails,category:'Saúde',format});
   const {data,info}=await sharp(art).extract({left:68,top:1069+offset,width:936,height:135}).raw().toBuffer({resolveWithObject:true});
   let count=0,last=-20,rightmost=0;
   for(let y=0;y<info.height;y++){
    let bright=0;
    for(let x=0;x<info.width;x++)if(data[(y*info.width+x)*info.channels]>160){bright++;rightmost=Math.max(rightmost,x);}
    if(bright<9)continue;
    if(y-last>10)count++;
    if(expected===3&&count===3)for(let x=470;x<info.width;x++)assert.ok(data[(y*info.width+x)*info.channels]<160,format);
    last=y;
   }
   assert.equal(count,expected,format);
   if(summaryDetails.length)assert.ok(rightmost>550,'resumo ampliado aproveita a largura do bloco');
   const photoCorner=await sharp(art).extract({left:905,top:45,width:115,height:110}).raw().toBuffer();
   assert.ok(photoCorner.every(channel=>channel<100),'canto da foto sem marca branca');
  }
 }
});
test('envio automático respeita a meia-noite de São Paulo',()=>{
 const article={published_at:'2026-12-02T02:59:00.000Z'};
 const automatic={auto_candidate:1,test_requested:0};
 assert.equal(missedInstagramDay(article,automatic,Date.parse('2026-12-02T02:59:59.000Z')),false);
 assert.equal(missedInstagramDay(article,automatic,Date.parse('2026-12-02T03:00:00.000Z')),true);
 assert.equal(missedInstagramDay(article,{...automatic,test_requested:1},Date.parse('2026-12-02T03:00:00.000Z')),false);
});
test('fila é idempotente, não envia artigos antigos e invalida alterações e direitos da foto',async()=>{
 const f=await fixture();try{const [p1,p2]=await Promise.all([syncInstagramArticle(f.db,f.id),syncInstagramArticle(f.db,f.id)]);assert.equal(p1.id,p2.id);assert.equal(f.db.prepare('SELECT count(*) n FROM instagram_posts').get().n,1);assert.equal(p1.auto_candidate,0);
 const a=f.db.prepare('SELECT * FROM articles').get();assert.equal(eligibility({...a,review_pending:1,blockers:'["IMAGE_PENDING"]'},{...p1,auto_candidate:1},'auto',{expires_at:Date.now()+10000}),'');
 await connected(f);await ready(f);const post=f.db.prepare('SELECT * FROM instagram_posts').get();assert.equal(eligibility(a,post,'auto',{expires_at:Date.now()+10000}),'');assert.match(eligibility({...a,cover:'/nova.jpg'},post,'auto',{}),/mudou|Autorize/);
 f.db.prepare("UPDATE articles SET title='Atualização' WHERE id=?").run(f.id);await syncInstagramArticle(f.db,f.id);const changed=f.db.prepare('SELECT * FROM instagram_posts').get();assert.equal(changed.feed_path,'');assert.notEqual(changed.source_version,p1.source_version);
 f.db.prepare("UPDATE articles SET status='draft',archived_at=? WHERE id=?").run(stamp(),f.id);await syncInstagramArticle(f.db,f.id);assert.equal(f.db.prepare('SELECT cancelled FROM instagram_posts').get().cancelled,2);f.db.prepare("UPDATE articles SET status='review',archived_at=''").run();await syncInstagramArticle(f.db,f.id);assert.equal(f.db.prepare('SELECT cancelled FROM instagram_posts').get().cancelled,0);
 }finally{f.close();}
});
test('destinos independentes: falha parcial, retomada e resposta incerta não duplicam envio',async()=>{
 const f=await fixture();try{await connected(f);await ready(f);const calls=[],meta={create:async v=>({id:v.target==='feed'?'11':'22'}),status:async()=>({status_code:'FINISHED'}),publish:async(_,id)=>{calls.push(id);if(id==='22')throw new MetaFailure({status:503,uncertain:true});return {id:'101'};}};
 const options={storage:assets,readImage:async()=>null,meta,secret,allowPublish:true};await runInstagram(f.db,options);assert.equal(f.db.prepare("SELECT state FROM instagram_deliveries WHERE target='feed'").get().state,'published');assert.equal(f.db.prepare("SELECT state FROM instagram_deliveries WHERE target='story'").get().state,'uncertain');
 await runInstagram(f.db,{...options,now:Date.now()+7200000});assert.deepEqual(calls,['11','22']);
 await runInstagram(f.db,{...options,now:Date.now()+14400000,meta:{...meta,status:async()=>({status_code:'PUBLISHED'})}});assert.equal(f.db.prepare("SELECT state FROM instagram_deliveries WHERE target='story'").get().state,'published');assert.deepEqual(calls,['11','22']);
 f.db.prepare("UPDATE articles SET title='Matéria corrigida'").run();await syncInstagramArticle(f.db,f.id);assert.match(f.db.prepare('SELECT change_notice FROM instagram_posts').get().change_notice,/alterada/);
 }finally{f.close();}
});
test('3:4 recusado adapta somente feed e pausa impede publicação',async()=>{
 const f=await fixture();try{await connected(f);await ready(f);let creates=0;const seen=[],meta={create:async v=>{creates++;seen.push(v.url);if(v.target==='feed'&&v.url.endsWith('/feed'))throw new MetaFailure({status:400,aspect:true});return {id:v.target==='feed'?'11':'22'};},status:async()=>({status_code:'FINISHED'}),publish:async()=>({id:'111'})};
 const options={storage:assets,readImage:async()=>null,meta,secret,allowPublish:true};await runInstagram(f.db,options);assert.equal(f.db.prepare("SELECT ratio FROM instagram_deliveries WHERE target='feed'").get().ratio,'4:5');assert.equal(f.db.prepare("SELECT state FROM instagram_deliveries WHERE target='story'").get().state,'published');await runInstagram(f.db,options);assert.ok(seen.includes('https://media.example/fallback'));assert.equal(creates,3);
 f.db.prepare("UPDATE settings SET value='paused' WHERE key='instagram_mode'").run();await runInstagram(f.db,options);assert.equal(creates,3);
 }finally{f.close();}
});
test('conexão expirada e prévia nunca enviam; identidade do workflow é separada',async()=>{
 const f=await fixture();try{await connected(f);await ready(f);let writes=0;const meta={create:async()=>{writes++;return {id:'1'};},publish:async()=>{writes++;},status:async()=>({status_code:'FINISHED'})};
 await runInstagram(f.db,{storage:assets,readImage:async()=>null,meta,secret,allowPublish:false});assert.equal(writes,0);f.db.prepare('UPDATE instagram_connection SET expires_at=0').run();await runInstagram(f.db,{storage:assets,readImage:async()=>null,meta,secret,allowPublish:true});assert.equal(writes,0);
 const p={repository_id:'1445851477',repository_owner_id:'53629446',repository:'LucasFJU/giro63',ref:'refs/heads/main',workflow_ref:'LucasFJU/giro63/.github/workflows/instagram-publishing.yml@refs/heads/main',event_name:'schedule',jti:'x'};assert.equal(validWorkflow(p),false);assert.equal(validWorkflow(p,'instagram-publishing.yml'),true);
 }finally{f.close();}
});
test('painel prepara artes privadas, valida autorização e bloqueia autores de outras matérias e CSRF',async()=>{
 const dir=temp(),app=await createApp({dataDir:dir,uploadDir:path.join(dir,'uploads')}),db=app.locals.db,server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));}),csrf=r=>r.text.match(/name="_csrf" value="([^"]+)"/)?.[1];
 try{for(const role of ['editor','author'])db.prepare('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)').run(role,role+'@example.test',hashPassword('Senha local Instagram teste!'),role);db.prepare("UPDATE settings SET value='https://giro63.vercel.app' WHERE key='public_url'").run();
 const id=Number(db.prepare("INSERT INTO articles(slug,title,summary,body,category,status,cover,credit,cover_alt,photo_photographer,photo_source,photo_source_url,photo_license,author_id,created_at,updated_at) VALUES('ig','Notícia para redes','Informações atribuídas à fonte.','<p>Informações atribuídas à fonte.</p>','cidades','review','/images/palmas.jpg','Autora / Agência','Praça em Palmas','Autora','Agência','https://example.org/foto','Licença de teste',2,?,?)").run(stamp(),stamp()).lastInsertRowid);
 const login=async role=>{const agent=request.agent(server),r=await agent.get('/admin/login');await agent.post('/admin/login').type('form').send({_csrf:csrf(r),email:role+'@example.test',password:'Senha local Instagram teste!'}).expect(302);return agent;};const editor=await login('editor'),author=await login('author');
 await request(server).get('/admin/instagram').expect(302);await author.get('/admin/instagram').expect(403);const form=await editor.get('/admin/noticias/'+id+'/instagram').expect(200);assert.match(form.text,/Preparar legenda e artes/);assert.equal(db.prepare('SELECT count(*) n FROM instagram_posts').get().n,0);
 await editor.post('/admin/noticias/'+id+'/instagram/preparar').type('form').send({}).expect(403);await author.post('/admin/noticias/'+id+'/instagram/preparar').type('form').send({_csrf:csrf(await author.get('/admin/noticias/'+id+'/instagram'))}).expect(302);
 const preview=await editor.get('/admin/noticias/'+id+'/instagram').expect(200);assert.match(preview.text,/Copiar legenda/);assert.match(preview.text,/id="social-crop"/);assert.doesNotMatch(preview.text,/<select name="photo_[xy]"/);
 const cropPayload={_csrf:csrf(preview),caption:'Legenda de teste.',headline:'Notícia para redes',standfirst:'Informações atribuídas à fonte.',photo_x:'37',photo_y:'81',art_template:'navy'};
 await editor.post('/admin/noticias/'+id+'/instagram/salvar').type('form').send(cropPayload).expect(302);assert.equal(db.prepare('SELECT photo_x FROM instagram_posts WHERE article_id=?').get(id).photo_x,37);
 await editor.post('/admin/noticias/'+id+'/instagram/salvar').type('form').send({...cropPayload,photo_x:101}).expect(400);assert.equal(db.prepare('SELECT photo_x FROM instagram_posts WHERE article_id=?').get(id).photo_x,37);
await request(server).get('/admin/noticias/'+id+'/instagram/arte/feed').expect(302);const image=await editor.get('/admin/noticias/'+id+'/instagram/arte/feed').expect(200);assert.equal((await sharp(image.body).metadata()).width,1080);
 const previousArt='previous-layout-feed.jpg';
 const socialPost=db.prepare("UPDATE instagram_posts SET feed_path=? WHERE article_id=? RETURNING id").get(previousArt,id);
 db.prepare("UPDATE instagram_deliveries SET state='published',media_id='published-feed' WHERE post_id=? AND target='feed'").run(socialPost.id);
 const studio='/admin/noticias/'+id+'/instagram';
 await editor.get(studio).expect(200);
 const refreshed=await editor.get(studio+'/arte/feed').expect(200);
 const downloaded=await editor.get(studio+'/arte/feed?download=1').expect(200).expect('Content-Disposition',/attachment/);
 assert.deepEqual(refreshed.body,image.body);
 assert.deepEqual(downloaded.body,refreshed.body);
 assert.equal(db.prepare('SELECT feed_path FROM instagram_posts WHERE id=?').get(socialPost.id).feed_path,previousArt);
 assert.equal(db.prepare("SELECT media_id FROM instagram_deliveries WHERE post_id=? AND target='feed'").get(socialPost.id).media_id,'published-feed');
 db.prepare('UPDATE articles SET author_id=1').run();await author.get('/admin/noticias/'+id+'/instagram').expect(403);
 await editor.post('/admin/instagram/config').type('form').send({_csrf:csrf(preview),mode:'auto',test_verified:'on'}).expect(302);assert.equal(db.prepare("SELECT value FROM settings WHERE key='instagram_mode'").get().value,'prepare');
 assert.doesNotMatch((await editor.get('/admin/instagram').expect(200)).text,/token_cipher/);await request(server).post('/internal/instagram/run').expect(401);
 }finally{await new Promise(resolve=>server.close(resolve));db.close();rmSync(dir,{recursive:true,force:true});}
});
test('OAuth consome estado uma vez, restringe a conta e não substitui a sessão Strict do painel',async()=>{
 const dir=temp(),previous={id:process.env.INSTAGRAM_APP_ID,secret:process.env.INSTAGRAM_APP_SECRET};process.env.INSTAGRAM_APP_ID='1234';process.env.INSTAGRAM_APP_SECRET='only-test-app-secret';let wrong=false;
 const app=await createApp({dataDir:dir,uploadDir:path.join(dir,'uploads'),instagramMeta:{exchange:async()=>({access_token:'private-test-token',expires_in:5184000}),profile:async()=>({id:'123',username:wrong?'outra-conta':'portalgiro63',account_type:'BUSINESS'})}}),db=app.locals.db,server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));}),csrf=r=>r.text.match(/name="_csrf" value="([^"]+)"/)?.[1];
 try{db.prepare('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)').run('Editor','editor@example.test',hashPassword('Senha local OAuth teste!'),'editor');db.prepare("UPDATE settings SET value='https://giro63.vercel.app' WHERE key='public_url'").run();
 const agent=request.agent(server),login=await agent.get('/admin/login');await agent.post('/admin/login').type('form').send({_csrf:csrf(login),email:'editor@example.test',password:'Senha local OAuth teste!'}).expect(302);
 const authorizationLink=response=>response.text.match(/href="([^"]+)" rel="noreferrer">Continuar para a Meta/)[1].replaceAll('&amp;','&');
 const start=await agent.post('/admin/instagram/conectar').type('form').send({_csrf:csrf(await agent.get('/admin/instagram'))}).expect(200),state=new URL(authorizationLink(start)).searchParams.get('state');assert.match(authorizationLink(start),/instagram_business_content_publish/);
 const done=await request(server).get('/integracoes/instagram/callback?state='+state+'&code=testing-only').expect(200);assert.match(done.text,/Instagram conectado/);assert.equal(done.headers['set-cookie'],undefined);assert.equal(db.prepare('SELECT count(*) n FROM instagram_oauth').get().n,0);await request(server).get('/integracoes/instagram/callback?state='+state+'&code=testing-only').expect(400);
 const connection=db.prepare('SELECT * FROM instagram_connection').get();assert.equal(connection.username,'portalgiro63');assert.ok(!connection.token_cipher.includes('private-test-token'));assert.equal(db.prepare("SELECT value FROM settings WHERE key='instagram_mode'").get().value,'auto');await agent.get('/admin/instagram').expect(200);
 wrong=true;const again=await agent.post('/admin/instagram/conectar').type('form').send({_csrf:csrf(await agent.get('/admin/instagram'))}).expect(200);await request(server).get('/integracoes/instagram/callback?state='+new URL(authorizationLink(again)).searchParams.get('state')+'&code=testing-only').expect(400);assert.equal(db.prepare('SELECT username FROM instagram_connection').get().username,'portalgiro63');
 }finally{await new Promise(resolve=>server.close(resolve));db.close();rmSync(dir,{recursive:true,force:true});if(previous.id===undefined)delete process.env.INSTAGRAM_APP_ID;else process.env.INSTAGRAM_APP_ID=previous.id;if(previous.secret===undefined)delete process.env.INSTAGRAM_APP_SECRET;else process.env.INSTAGRAM_APP_SECRET=previous.secret;}
});

test('prepara matéria publicada sem licença social e mantém crédito apenas na legenda',async()=>{
 const f=await fixture();try{
 f.db.prepare("UPDATE articles SET photo_license='',photo_source_url='',photo_photographer='',photo_source='' WHERE id=?").run(f.id);
 const a=f.db.prepare('SELECT * FROM articles WHERE id=?').get(f.id),post=await syncInstagramArticle(f.db,f.id);
 assert.match(post.caption,/Imagem: Autora/);assert.doesNotMatch(post.caption,/https?:\/\//);
 const saved=[];await prepareInstagramArt(f.db,post,{save:async(name,bytes)=>{saved.push(await sharp(bytes).metadata());return name;}},async()=>readFileSync(new URL('../public/images/palmas.jpg',import.meta.url)));
 assert.equal(saved.length,3);const now=Date.parse(a.published_at)+1000;assert.equal(eligibility(a,{...post,auto_candidate:1},'auto',{expires_at:now+10000},now),'');
 const input={image:readFileSync(new URL('../public/images/palmas.jpg',import.meta.url)),headline:'Notícia do Giro63',standfirst:'Resumo editorial.',category:'Cidades'};
 const first=await renderInstagramArt({...input,credit:'Autora A',source:'Veículo A'}),second=await renderInstagramArt({...input,credit:'Autora B',source:'Veículo B'});
 assert.deepEqual(first,second,'crédito e veículo de origem não aparecem na arte');
 }finally{f.close();}
});

test('modelo azul preserva dimensões e faixa livre do story em preparações novas e antigas',async()=>{
 const image=readFileSync(new URL('../public/images/palmas.jpg',import.meta.url));
 for(const template of ['navy','light'])for(const [format,height] of [['feed',1440],['fallback',1350],['story',1920]]){
 const output=await renderInstagramArt({image,headline:'Informação que aproxima o Tocantins',standfirst:'Resumo editorial com fatos verificados.',category:'Cidades',template,format});
 const meta=await sharp(output).metadata();assert.equal(meta.width,1080);assert.equal(meta.height,height);
 const [r,g,b]=await sharp(output).extract({left:10,top:height-10,width:1,height:1}).raw().toBuffer();
 assert.ok(b>g&&g>r,'painel azul nos três formatos, inclusive para preparações antigas');
 if(format==='story'){const sample=await sharp(await sharp(output).extract({left:200,top:1485,width:600,height:100}).toBuffer()).stats();assert.ok(sample.channels.slice(0,3).every(c=>c.stdev<12),'área reservada sem texto ou botão');}
 }
 await assert.rejects(renderInstagramArt({image,template:'invalido'}),/Modelo inválido/);
 const f=await fixture();try{const post=await syncInstagramArticle(f.db,f.id);assert.equal(post.art_template,'navy');f.db.prepare("UPDATE instagram_posts SET art_template='light' WHERE id=?").run(post.id);assert.equal((await syncInstagramArticle(f.db,f.id)).art_template,'light');}finally{f.close();}
});
