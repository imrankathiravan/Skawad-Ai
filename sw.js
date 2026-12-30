
const CACHE_NAME = "skawad-ai-v29.2-leadership-20261230c";

const FILES_TO_CACHE = [
    "./",
    "./index.html",
    "./chat.html",
    "./pengumuman.html",
    "./takwim.html",
    "./kokurikulum.html",
    "./info-sekolah.html",
    "./hubungi.html",
    "./tahun1.html",
    "./tahun3.html",
    "./tahun4.html",
    "./tahun5.html",
    "./tahun6.html",
    "./style.css",
    "./data.js",
    "./announcement-notifications.js",
    "./knowledge.js",
    "./chatbot.js",
    "./offline/boot.js", "./intent-router.js", "./module-features.js", "./profile-counts.js", "./action.css", "./chat-actions.js", "./interpret.js", "./presence-store.js", "./attendance-actions.js", "./announcement-actions.js", "./calendar-knowledge.js", "./official-calendar-page.js", "./conversation-context.js",
    "./offline/public-knowledge.js",
    "./offline/knowledge-resolver.js",
    "./offline/retrieval.js",
    "./offline/composition.js",
    "./offline/school-context.js",
    "./offline/record-queries.js",
    "./offline/schedule.js",
    "./offline/school-facts.js",
    "./akademik.html",
    "./tahun2.html",
    "./bm-tahun2.html",
    "./kehadiran.html",
    "./keberadaan-guru.html",
    "./keberadaan-guru.css",
    "./keberadaan-guru.js",
    "./attendance.js",
    "./attendance.css",
    "./manifest.json",
    "./school-logo.png",
    "./icons/icon-192.png",
    "./icons/icon-512.png"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(FILES_TO_CACHE.map(path =>
                new Request(new URL(path, self.location.href), { credentials: "omit" })
            ));
        }).then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames
                    .filter((name) => name.startsWith("skawad-ai-") && name !== CACHE_NAME)
                    .map((name) => caches.delete(name))
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET" || event.request.headers?.has("Authorization")) return;
    // Portal routes may redirect to staff sign-in on the local server.
    // Leave them and all document APIs outside the public cache.
    const publicURLs = FILES_TO_CACHE.map(path => new URL(path, self.location.href).href);
    const url = new URL(event.request.url);
    if (event.request.mode === "navigate" &&
        ["./kehadiran.html","./keberadaan-guru.html"].some(path => new URL(path,self.location.href).pathname===url.pathname)) {
        url.search = "";
    }
    if (!publicURLs.includes(url.href)) return;

    event.respondWith(
        fetch(event.request).catch(() => {
            return caches.open(CACHE_NAME).then(cache => cache.match(url.href));
        })
    );
});
