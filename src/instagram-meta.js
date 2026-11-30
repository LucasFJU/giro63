import {createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
const key=secret=>{if(String(secret||'').length<48)throw Error('Configure a proteção de credenciais no servidor.');return createHash('sha256').update('giro63-instagram-v1:'+secret).digest();};
export function sealToken(token,secret){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(secret),iv),bytes=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64');}
export function unsealToken(value,secret){const bytes=Buffer.from(value,'base64'),cipher=createDecipheriv('aes-256-gcm',key(secret),bytes.subarray(0,12));cipher.setAuthTag(bytes.subarray(12,28));return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8');}
export class MetaFailure extends Error{constructor({status=0,code=0,aspect=false,uncertain=false}={}){super(code===190?'A conexão com o Instagram expirou. Reconecte a conta.':aspect?'A Meta recusou a proporção da imagem.':'A Meta não concluiu a solicitação. Confira a conexão e tente novamente.');Object.assign(this,{status,code,aspect,uncertain});}}
export function metaClient({request=fetch,version=process.env.INSTAGRAM_GRAPH_VERSION,appId=process.env.INSTAGRAM_APP_ID,appSecret=process.env.INSTAGRAM_APP_SECRET,configId=process.env.INSTAGRAM_UNIFIED_CONFIG_ID,businessId=process.env.INSTAGRAM_BUSINESS_ID}={}){
 version ||= configId?'v27.0':'v24.0';
 if(!/^v\d+\.0$/.test(version))throw Error('Versão da API do Instagram inválida.');
 async function json(url,options={}){let response;try{response=await request(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)});}catch{throw new MetaFailure({uncertain:true});}let data;try{data=await response.json();}catch{throw new MetaFailure({status:response.status,uncertain:true});}if(!response.ok||data.error){const error=data.error||{};throw new MetaFailure({status:response.status,code:Number(error.code)||0,aspect:Number(error.code)===36003||/aspect ratio/i.test(String(error.message||'')),uncertain:response.status>=500});}return data;}
 const host=configId?'https://graph.facebook.com':'https://graph.instagram.com';
 const graph=(id,fields,token)=>{if(!/^(me|\d+)(?:\/(?:assigned_instagram_accounts|media|stories|media_publish|content_publishing_limit))?$/.test(id))throw Error('Identificador Meta inválido.');const url=new URL(host+'/'+version+'/'+id);for(const [k,v] of Object.entries(fields))url.searchParams.set(k,v);return json(url,{headers:{Authorization:'Bearer '+token}});};
 const post=(id,fields,token)=>{if(!/^\d+\/(media|media_publish)$/.test(id))throw Error('Destino Meta inválido.');return json(host+'/'+version+'/'+id,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields)});};
 return {
  unified:!!configId,
  async exchange(code,redirect){
   if(configId){
    const url=new URL(host+'/'+version+'/oauth/access_token');
    url.search=new URLSearchParams({client_id:appId,client_secret:appSecret,code,redirect_uri:redirect});
    const result=await json(url);if(!result.access_token)throw new MetaFailure();
    return result;
   }
   const short=await json('https://api.instagram.com/oauth/access_token',{method:'POST',body:new URLSearchParams({client_id:appId,client_secret:appSecret,grant_type:'authorization_code',redirect_uri:redirect,code})}),entry=short.data?.[0]||short;if(!entry.access_token)throw new MetaFailure();const url=new URL('https://graph.instagram.com/access_token');url.search=new URLSearchParams({grant_type:'ig_exchange_token',client_secret:appSecret,access_token:entry.access_token}).toString();const long=await json(url);if(!long.access_token||!long.expires_in)throw new MetaFailure();return long;},
  async profile(token){
   if(!configId)return graph('me',{fields:'id,user_id,username,account_type'},token);
   const owner=await graph('me',{fields:'client_business_id'},token);
   const expectedBusinessId=String(businessId||'').trim();
   const receivedBusinessId=String(owner.client_business_id??'');
   if(!/^\d+$/.test(receivedBusinessId))throw Object.assign(new MetaFailure(),{connectionIssue:'portfolioMissing'});
   if(!/^\d+$/.test(expectedBusinessId)||receivedBusinessId!==expectedBusinessId)throw Object.assign(new MetaFailure(),{connectionIssue:'portfolio',receivedBusinessId});
   const accounts=await graph('me/assigned_instagram_accounts',{fields:'id,username',limit:'100'},token);
   const assigned=accounts.data?.find(account=>String(account.username).toLowerCase()==='portalgiro63');
   if(!assigned||!/^\d+$/.test(String(assigned.id)))throw Object.assign(new MetaFailure(),{connectionIssue:'account'});
   return {...assigned,account_type:'BUSINESS'};
  },
  async refresh(token){return json('https://graph.instagram.com/refresh_access_token?'+new URLSearchParams({grant_type:'ig_refresh_token',access_token:token}));},
  create:({accountId,token,url,caption,target,alt})=>post(accountId+'/media',{image_url:url,...(target==='story'?{media_type:'STORIES'}:{caption,alt_text:alt})},token),
  status:(id,token)=>graph(id,{fields:'status_code'},token),
  publish:(accountId,id,token)=>post(accountId+'/media_publish',{creation_id:id},token)
 };
}
