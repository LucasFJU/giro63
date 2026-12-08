import {createRemoteJWKSet,jwtVerify} from 'jose';

export const googleAccessIssuer='https://red-recipe-ce11.cloudflareaccess.com';
export const googleAccessAudience='95db136cecaa903d2e703265f1e6ef6f0eb99869ec5afd6e2ff0aa995df56e1d';
const keys=createRemoteJWKSet(new URL('/cdn-cgi/access/certs',googleAccessIssuer));
export async function verifyGoogleAccess(token,keySet=keys){
  const {payload}=await jwtVerify(token,keySet,{issuer:googleAccessIssuer,audience:googleAccessAudience,algorithms:['RS256'],requiredClaims:['exp','sub','email']});
  if(payload.type!=='app'||payload.email!=='portalgiro63@gmail.com')throw Error('Identidade não autorizada');
  return payload;
}
export function mountGoogleAccess(app,{db}){
  app.use('/admin',async(req,res,next)=>{
    if(!process.env.VERCEL||req.hostname!=='www.portalgiro63.com.br')return next();
    res.set('Cache-Control','no-store');
    try{
      await verifyGoogleAccess(req.get('Cf-Access-Jwt-Assertion')||'');
    }catch{return res.status(403).send('Acesso não autorizado. Entre pela conta Google autorizada no Cloudflare Access.');}
    const user=await db.prepare("SELECT id,name,email,role FROM users WHERE lower(email)=? AND active=1 AND role='editor'").get('portagiro63@gmail.com');
    if(!user)return res.status(403).send('Conta da redação indisponível.');
    const complete=()=>{
      res.locals.user=user;
      if(req.path==='/login'||req.path==='/google')return res.redirect(303,'/admin');
      next();
    };
    if(req.session.userId===user.id)return complete();
    req.session.regenerate(error=>{
      if(error)return next(error);
      req.session.userId=user.id;
      req.session.save(error=>error?next(error):complete());
    });
  });
}
