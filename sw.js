// keeps the dashboard opening without mobile signal
const C='rr50-v1';
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(['./','index.html']))));
self.addEventListener('fetch',e=>e.respondWith(
 fetch(e.request).then(r=>{const copy=r.clone();caches.open(C).then(c=>c.put(e.request,copy));return r})
 .catch(()=>caches.match(e.request,{ignoreSearch:true}))));
