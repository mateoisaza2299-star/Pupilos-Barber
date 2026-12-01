const V = "pupilos-v1";
const SHELL = ["./index.html", "./css/site.css", "./manifest.webmanifest", "./pwa/icon-192.png", "./pwa/icon-512.png", "./historia.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(V).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("pupilos-") && key !== V).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).then((respuesta) => {
    if (respuesta.ok) {
      const copia = respuesta.clone();
      caches.open(V).then((cache) => cache.put(event.request, copia));
    }
    return respuesta;
  }).catch(() => caches.match(event.request).then((cacheada) => cacheada || caches.match("./index.html"))));
});
