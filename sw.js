// Keeps Everyday Highlights working without internet.
const CACHE = "eh-v6";
const PRECACHE = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "icons/rose-192.png",
  "icons/rose-512.png",
  "icons/rose-apple-touch.png",
  "icons/rose-logo-96.png",
  "icons/rose-maskable-512.png",
  "fonts/comfortaa-greek-500-normal.woff2",
  "fonts/comfortaa-greek-700-normal.woff2",
  "fonts/comfortaa-latin-500-normal.woff2",
  "fonts/comfortaa-latin-700-normal.woff2",
  "fonts/dancing-script-latin-700-normal.woff2",
  "fonts/manrope-greek-500-normal.woff2",
  "fonts/manrope-greek-600-normal.woff2",
  "fonts/manrope-greek-700-normal.woff2",
  "fonts/manrope-greek-800-normal.woff2",
  "fonts/manrope-latin-500-normal.woff2",
  "fonts/manrope-latin-600-normal.woff2",
  "fonts/manrope-latin-700-normal.woff2",
  "fonts/manrope-latin-800-normal.woff2",
  "bg/t-balloons.jpg",
  "bg/t-beach.jpg",
  "bg/t-blossom.jpg",
  "bg/t-cat.jpg",
  "bg/t-forest.jpg",
  "bg/t-fruitbowl.jpg",
  "bg/t-fruits.jpg",
  "bg/t-fuji.jpg",
  "bg/t-hills.jpg",
  "bg/t-kitten.jpg",
  "bg/t-lotus.jpg",
  "bg/t-marble.jpg",
  "bg/t-poppies.jpg",
  "bg/t-puppies.jpg",
  "bg/t-rainbowroses.jpg",
  "bg/t-sakura.jpg",
  "bg/t-stars.jpg",
  "bg/t-sunflowers.jpg",
  "bg/t-sunset.jpg",
  "bg/t-tree.jpg",
  "bg/t-tulip.jpg"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.mode === "navigate") {
    // the page itself: try the network first so updates arrive, fall back to the saved copy
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("./", copy)); return res; })
      .catch(() => caches.match("./").then((r) => r || caches.match("index.html"))));
    return;
  }
  // everything else (photos, fonts, icons): saved copy first, then network (and save it)
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  })));
});
