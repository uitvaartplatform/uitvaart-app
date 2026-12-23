/* Service worker van Uitvaart-Platform.nl
   Ontvangt pushmeldingen voor browser en Android en toont ze.
   Haalt de tekst op bij de verzendserver (Worker), zodat browser/Android
   exact hetzelfde bericht tonen als de iPhone/iPad-app. iOS gebruikt deze
   service worker niet (die werkt via Apple APNs rechtstreeks). */

var NOTIFY_WORKER = "https://uitvaart-push.weathered-dust-cab6.workers.dev/notify.json";

/* Bestanden bewaren, zodat de Android-app ook zonder internet opent.
   Eerst het web, dan de bewaarde versie: een nieuwe versie komt dus altijd meteen door. */
var KAST = "uvp-2";
var BASIS = ["./", "manifest.webmanifest", "icon-192.png", "cover-tpg.jpg", "cover-ui.jpg",
  "letters/poppins-400.woff2", "letters/poppins-500.woff2", "letters/poppins-600.woff2",
  "beeld/iemand-overleden.webp", "beeld/vooruit-regelen.webp", "beeld/iemand-verloren.webp"];

self.addEventListener("install", function(e){
  self.skipWaiting();
  e.waitUntil(caches.open(KAST).then(function(k){
    return Promise.all(BASIS.map(function(b){ return k.add(new Request(b, { cache:"reload" })).catch(function(){}); }));
  }));
});
self.addEventListener("activate", function(e){
  e.waitUntil(caches.keys().then(function(n){
    return Promise.all(n.filter(function(x){ return x.indexOf("uvp-") === 0 && x !== KAST; }).map(function(x){ return caches.delete(x); }));
  }).then(function(){ return self.clients.claim(); }));
});

self.addEventListener("fetch", function(e){
  var r = e.request, adres = new URL(r.url);
  if(r.method !== "GET" || adres.origin !== self.location.origin) return;
  if(/verstuur|notify|\.well-known/.test(adres.pathname)) return;
  var start = adres.pathname === "/" || adres.pathname === "/index.html";
  var sleutel = start ? "./" : adres.pathname;
  e.respondWith(caches.open(KAST).then(function(kast){
    var web = fetch(r).then(function(a){ if(a.ok) kast.put(sleutel, a.clone()); return a; });
    /* traag internet: na 4 seconden de bewaarde versie tonen */
    var traag = new Promise(function(klaar){ setTimeout(klaar, 4000); }).then(function(){ return kast.match(sleutel); });
    return Promise.race([web, traag.then(function(b){ return b || web; })])
      .catch(function(){ return kast.match(sleutel).then(function(b){ return b || Response.error(); }); });
  }));
});

self.addEventListener("push", function(event){
  event.waitUntil((async function(){
    var n = { title: "Uitvaart-Platform.nl", body: "" };
    // 1) tekst meegestuurd in de push? gebruik die.
    try{
      if(event.data){ var d = event.data.json(); if(d && (d.title || d.body)) n = d; }
    }catch(e){}
    // 2) anders: haal het laatste bericht op bij de verzendserver; val terug op het lokale bestand.
    if(!n.body && !n.title){ n = { title:"Uitvaart-Platform.nl", body:"" }; }
    try{
      var r = await fetch(NOTIFY_WORKER, { cache:"no-store" });
      if(!r.ok) r = await fetch("./notify.json", { cache:"no-store" });
      if(r.ok){ var j = await r.json(); if(j && (j.title || j.body)) n = j; }
    }catch(e){}

    var opts = {
      body:  n.body || "",
      icon:  n.icon  || "icon-192.png",
      badge: n.badge || "icon-192.png",
      data:  { url: n.url || n.link || "" }
    };
    if(n.image) opts.image = n.image;   // alleen browser/Android tonen een afbeelding
    return self.registration.showNotification(n.title || "Uitvaart-Platform.nl", opts);
  })());
});

self.addEventListener("notificationclick", function(event){
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || "";
  /* een pagina van de website opent als scherm van de app */
  try{
    var x = new URL(url, self.location.href);
    if(self.location.hostname === "uitvaart-platform.app" && /(^|\.)uitvaart-platform\.nl$/.test(x.hostname)){
      x.searchParams.set("bron", "app"); x.searchParams.set("appv", "2"); url = x.toString();
    }
  }catch(e){}
  event.waitUntil((async function(){
    var all = await self.clients.matchAll({ type:"window", includeUncontrolled:true });
    if(url){
      for(var i=0;i<all.length;i++){ try{ await all[i].focus(); }catch(e){} }
      if(self.clients.openWindow) return self.clients.openWindow(url);
    } else if(all.length){
      try{ return all[0].focus(); }catch(e){}
    }
  })());
});
