/* Overhere service worker: makes the app installable and usable offline.
   Network first (revalidating the browser cache), so a new deploy shows up on the next load;
   the cached copy is only used when the network fails. Photos and fonts (STILL) are shown from the cache at once and
   checked in the background, so a changed one shows the time after. Other sites (Supabase) are not touched. */
const V='overhere-v8';
const STILL=/\/(img|fonts)\//;
const CORE=['./','index.html','app.html','app.js','js/data.js','js/state.js','js/places.js','js/server.js','js/tabs.js','js/sheets.js','js/signin.js','js/photo.js','site.js','home.js','head.js','config.js','shared.js','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png','fonts/fonts.css','fonts/plus-jakarta-sans-latin.woff2','fonts/plus-jakarta-sans-latin-ext.woff2','vendor/supabase/supabase.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  const get=()=>fetch(r,{cache:'no-cache'}).then(res=>{
    if(res.ok){const copy=res.clone();caches.open(V).then(c=>c.put(r,copy))}
    return res;
  });
  if(STILL.test(new URL(r.url).pathname)){
    e.respondWith(caches.match(r).then(hit=>{if(!hit)return get();e.waitUntil(get().catch(()=>{}));return hit}));
    return;
  }
  e.respondWith(get().catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||(r.mode==='navigate'?caches.match('app.html').then(d=>d||Response.error()):Response.error()))));
});
