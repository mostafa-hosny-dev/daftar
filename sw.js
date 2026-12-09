var CACHE='daftar-v5';
var SHELL=['./','./index.html','./style.css','./app.js','./manifest.webmanifest','./favicon.svg'];
self.addEventListener('install',function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(SHELL.map(function(u){return new Request(u,{cache:'reload'})}))}).then(function(){return self.skipWaiting()}).catch(function(){}));
});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(ks){
    return Promise.all(ks.filter(function(k){return k!==CACHE}).map(function(k){return caches.delete(k)}));
  }).then(function(){return self.clients.claim()}));
});
self.addEventListener('fetch',function(e){
  var req=e.request;
  if(req.method!=='GET')return;
  var u=new URL(req.url);
  if(u.hostname==='fonts.googleapis.com'||u.hostname==='fonts.gstatic.com'){
    e.respondWith(caches.open('daftar-fonts').then(function(c){return c.match(req).then(function(hit){
      var net=fetch(req).then(function(r){if(r&&r.ok)c.put(req,r.clone());return r}).catch(function(){return hit});
      return hit||net;
    })}));
    return;
  }
  if(u.origin!==location.origin)return;
  e.respondWith(
    caches.match(req,{ignoreSearch:true}).then(function(hit){
      var net=fetch(req).then(function(r){
        if(r&&r.ok&&r.type==='basic'){var cp=r.clone();caches.open(CACHE).then(function(c){c.put(req,cp)})}
        return r;
      }).catch(function(){
        if(hit)return hit;
        if(req.mode==='navigate')return caches.match('./index.html');
        return new Response('',{status:504,statusText:'offline'});
      });
      return hit||net;
    })
  );
});
