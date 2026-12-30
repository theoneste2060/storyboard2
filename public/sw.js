// Scylla service worker: app-shell caching for faster loads + offline
// board restore (the pending snapshot in storyboard-sync-state.js carries
// the user's stickies; this worker only caches static shell assets).
const CACHE = "storyboard-shell-v25";
const SHELL = [
    "/dashboard",
    "/board",
    "/storyboard.js",
    "/storyboard-chrome.js",
    "/storyboard-pages.js",
    "/storyboard-text-tools.js",
    "/storyboard-calendar.js",
    "/storyboard-sync-state.js",
    "/storyboard-trash.js",
    "/storyboard-settings.js",
    "/storyboard-note-state.js",
    "/storyboard-note-ui.js",
    "/storyboard-crop.js",
    "/storyboard-whisper.js",
    "/storyboard-media.js",
    "/storyboard-zoom.js",
    "/storyboard-selection.js",
    "/storyboard-password-reset.js",
    "/manifest.webmanifest",
    "/offline.html",
    "/icons/icon-192.png",
    "/icons/icon-512.png",
    "/icons/apple-touch-icon.png",
    "/images/bigogwe.jpg",
];

self.addEventListener("install", function (event) {
    event.waitUntil(
        caches.open(CACHE)
            .then(function (cache) { return cache.addAll(SHELL); })
            .catch(function () { /* cache what we can; runtime caching fills gaps */ })
            .then(function () { return self.skipWaiting(); })
    );
});

self.addEventListener("activate", function (event) {
    event.waitUntil(
        caches.keys()
            .then(function (keys) {
                return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
            })
            .then(function () { return self.clients.claim(); })
    );
});

self.addEventListener("fetch", function (event) {
    const url = new URL(event.request.url);
    if (event.request.method !== "GET" || url.origin !== self.location.origin)
        return;
    if (url.pathname.startsWith("/api/"))
        return; // never cache private API responses
    event.respondWith(
        caches.match(event.request).then(function (cached) {
            const network = fetch(event.request)
                .then(function (response) {
                    if (response.ok) {
                        const copy = response.clone();
                        void caches.open(CACHE).then(function (cache) { void cache.put(event.request, copy); });
                    }
                    return response;
                })
                .catch(function () {
                    // Offline navigation to an uncached page gets the branded
                    // offline page instead of the browser error screen.
                    if (event.request.mode === "navigate")
                        return cached || caches.match("/offline.html");
                    return cached;
                });
            return cached || network;
        })
    );
});
