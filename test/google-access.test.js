import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,SignJWT} from 'jose';
import {verifyGoogleAccess,googleAccessIssuer,googleAccessAudience} from '../src/google-access.js';
test('Google Access validates signature, audience, expiry and authorized identity',async()=>{
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const sign=(email='portalgiro63@gmail.com',aud=googleAccessAudience,expiry='5m')=>new SignJWT({email,type:'app'}).setProtectedHeader({alg:'RS256'}).setIssuer(googleAccessIssuer).setAudience(aud).setSubject('google-user').setIssuedAt().setExpirationTime(expiry).sign(privateKey);
  assert.equal((await verifyGoogleAccess(await sign(),publicKey)).email,'portalgiro63@gmail.com');
  await assert.rejects(verifyGoogleAccess(await sign('other@gmail.com'),publicKey));
  await assert.rejects(verifyGoogleAccess(await sign(undefined,'preview-audience'),publicKey));
  await assert.rejects(verifyGoogleAccess(await sign(undefined,undefined,'-1s'),publicKey));
  const other=await generateKeyPair('RS256');
  await assert.rejects(verifyGoogleAccess(await sign(),other.publicKey));
});
