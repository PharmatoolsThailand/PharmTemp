/* sw.js — service worker: แคชเปลือกแอพให้เปิดออฟไลน์/ติดตั้งได้ + โฟกัสหน้าต่างเมื่อแตะแจ้งเตือน
   ข้อมูลสดจาก Google Sheet ไม่แคช (ให้ fetch ตรงเสมอ) */
const CACHE = "pt-alert-v1";
const SHELL = [
  "./", "index.html", "css/app.css",
  "js/config.js", "js/api.js", "js/monitor.js", "js/notify.js", "js/ui.js", "js/app.js",
  "manifest.webmanifest", "icon.svg"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if(e.request.method !== "GET") return;
  if(e.request.url.indexOf("script.google.com") >= 0) return;   // ข้อมูลสด: ผ่านตรง ไม่แตะ
  e.respondWith(caches.match(e.request, { ignoreSearch:true }).then(r => r || fetch(e.request)));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type:"window", includeUncontrolled:true }).then(cs => {
    for(const c of cs){ if("focus" in c) return c.focus(); }
    if(self.clients.openWindow) return self.clients.openWindow("./index.html");
  }));
});
