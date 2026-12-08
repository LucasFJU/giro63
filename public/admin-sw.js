// Network only: never store editorial pages, credentials or API responses offline.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.mode!=='navigate'||event.request.method!=='GET'||url.origin!==self.location.origin||!/^\/admin(?:\/|$)/.test(url.pathname))return;
  event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width"><title>Redação Giro63</title><body style="background:#102b42;color:white;font:18px system-ui;padding:32px"><h1>Redação Giro63</h1><p>Conecte-se à internet para acessar a redação.</p><a style="color:#fff" href="/admin">Tentar novamente</a></body></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
