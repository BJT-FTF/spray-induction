const CACHE_PREFIX = "ftf-spray-induction-";
const CACHE = `${CACHE_PREFIX}v2`;
const scope = self.registration.scope;
const files = [
  "./", "./index.html", "./styles.css", "./manifest.webmanifest",
  "./app.mjs", "./views.mjs", "./model.mjs", "./storage.mjs", "./signature.mjs", "./pdf.mjs",
  "./vendor/jspdf.umd.min.js",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable.png", "./icons/apple-touch.png",
];
const shell = new Set(files.map((path) => new URL(path, scope).href));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(
      [...shell].map((url) => new Request(url, { cache: "reload" })),
    )).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter(
      (key) => key.startsWith(CACHE_PREFIX) && key !== CACHE,
    ).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  url.search = "";
  if (request.method !== "GET" || !shell.has(url.href)) return;
  event.respondWith((async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(request, { signal: controller.signal });
      if (response.ok) return response;
      const cached = await (await caches.open(CACHE)).match(url.href);
      return cached || response;
    } catch {
      const cached = await (await caches.open(CACHE)).match(url.href);
      return cached || Response.error();
    } finally {
      clearTimeout(timer);
    }
  })());
});
