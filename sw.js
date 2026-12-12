const SHELL = "linea-shell-v4";
const TILES = "linea-tiles";
const RUNTIME = "linea-runtime-v1";
const SHELL_FILES = [
  "./", "./index.html", "./css/style.css", "./icon.svg", "./manifest.webmanifest",
  "./js/app.js", "./js/api.js", "./js/geo.js", "./js/map-style.js", "./js/store.js",
  "./js/voice.js", "./js/icons.js", "./js/offline.js", "./js/fx.js", "./js/buddy.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("linea-shell") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") cache.put(req, res.clone());
  return res;
}

async function networkFirst(req, name) {
  const cache = await caches.open(name);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw new Error("offline");
  }
}

async function staleWhileRevalidate(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  const net = fetch(req)
    .then((res) => {
      if (res.ok || res.type === "opaque") cache.put(req, res.clone());
      return res;
    })
    .catch(() => hit);
  return hit || net;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.hostname === "tiles.openfreemap.org") {
    if (url.pathname === "/planet") e.respondWith(networkFirst(req, TILES));
    else e.respondWith(cacheFirst(req, TILES));
    return;
  }
  if (["unpkg.com", "fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) {
    e.respondWith(staleWhileRevalidate(req, RUNTIME));
    return;
  }
  if (url.origin === self.location.origin && !url.pathname.startsWith("/api/")) {
    if (req.mode === "navigate") e.respondWith(networkFirst(new Request("./index.html"), SHELL).catch(() => caches.match("./")));
    else e.respondWith(networkFirst(req, SHELL));
  }
});
