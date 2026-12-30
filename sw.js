// Offline: erst Netz (neuer Plan kommt so an), ohne Netz aus dem Speicher. V bei jeder neuen Fassung hochzaehlen.
const V='uebeplan-21', D=['./','index.html','app.js','stimm.js','daten.js','manifest.webmanifest','icon-180.png','icon-512.png','pdfjs/pdf.min.js','pdfjs/pdf.worker.min.js','fonts/Regular.woff2','fonts/Medium.woff2','fonts/SemiBold.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(D.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('uebeplan-')&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{ if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope)) return;
  const netz=fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const k=r.clone();caches.open(V).then(c=>c.put(e.request,k));}return r;});
  const alt=()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||(e.request.mode==='navigate'?caches.match('index.html'):Response.error()));
  e.respondWith(Promise.race([netz,new Promise((_,f)=>setTimeout(f,3000))]).catch(alt)); netz.catch(()=>{}); });
