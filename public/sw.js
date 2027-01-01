const nameSpace='memory-shell-', here=nameSpace+'2';
self.addEventListener('install',e=>e.waitUntil(caches.open(here).then(c=>c.addAll(['./','./index.html','./style.css','./retrieve.js','./app.js']))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(nameSpace)&&k!==here).map(k=>caches.delete(k))))));
self.addEventListener('fetch',e=>{
  if(e.request.method==='GET'&&new URL(e.request.url).origin===location.origin)
    e.respondWith(caches.open(here).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)));
});
