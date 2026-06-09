self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open("vape-stock-v12").then((cache) =>
      cache.addAll(["./", "./index.html", "./styles.css", "./app.js", "./manifest.json", "./supabase-config.js", "./assets/logo.png"])
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== "vape-stock-v12").map((key) => caches.delete(key)))
    )
  );
});

self.addEventListener("fetch", (event) => {
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
});
