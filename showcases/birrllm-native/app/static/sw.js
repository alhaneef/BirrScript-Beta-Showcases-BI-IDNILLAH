// BismiLLAH. Service worker: caches UI assets so the native app opens instantly
// and survives no-network conditions. The engine itself is served by the local
// BirrScript process on this device — always offline-capable.
var CACHE = "birrllm-native-v1";
var ASSETS = ["/", "/static/styles.css", "/static/app.js", "/static/icon.svg", "/static/manifest.json"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request).then(function (hit) {
      return hit || fetch(e.request).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { try { c.put(e.request, copy); } catch (x) {} });
        return res;
      });
    }).catch(function () {
      return caches.match("/");
    })
  );
});
