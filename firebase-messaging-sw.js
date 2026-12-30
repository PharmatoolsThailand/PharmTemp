/* firebase-messaging-sw.js — รับ push ตอนปิดแอพ/ดับจอ (background) แล้วเด้งแจ้งเตือน
   วางที่รากเว็บ (โฟลเดอร์เดียวกับ index.html) · ใช้ค่า config ชุดเดียวกับ js/push.js */
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");

firebase.initializeApp({      // ต้องเป็นค่าชุดเดียวกับ FCM_CONFIG ใน js/push.js
  apiKey: "AIzaSyBgnYePYY1F7-XvADnI0jhM8VIW0-fgF84",
  authDomain: "pharmtemp-97dff.firebaseapp.com",
  projectId: "pharmtemp-97dff",
  storageBucket: "pharmtemp-97dff.firebasestorage.app",
  messagingSenderId: "739749759156",
  appId: "1:739749759156:web:e75dc7e3e63ba702162fe1"
});

firebase.messaging().onBackgroundMessage(payload => {
  const d = payload.data || {};       // data-only: title/body/link ส่งใน data (กันเด้งซ้ำกับตัว SDK)
  self.registration.showNotification(d.title || "PharmTemp แจ้งเตือน", {
    body: d.body || "",
    icon: "icon-192.png",
    badge: "badge-96.png",
    tag: "pt-fcm",
    renotify: true,
    lang: "th",
    data: { link: d.link || "./index.html" }
  });
});

// fetch handler: Chrome บน Android แสดงกล่องติดตั้งแอปเฉพาะเว็บที่ SW มี fetch handler (ว่างเปล่าไม่นับ)
// ยุ่งเฉพาะการเปิดหน้า (navigate) — ไม่แคชอะไร (หน้าเว็บต้องสดเสมอ) แค่ไม่มีเน็ตก็บอกแทนหน้าไดโนเสาร์
// คำขออื่น (JSONP ชีต, รูป, สคริปต์) ไม่ผ่านที่นี่เลย
const OFFLINE_HTML = '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>PharmTemp — ไม่มีอินเทอร์เน็ต</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;' +
  'background:#e9eef1;color:#16222b;text-align:center;padding:24px;box-sizing:border-box}@media (prefers-color-scheme:dark){body{background:#0f1720;color:#e6edf1}}' +
  'h1{font-size:20px;margin:0 0 8px}p{margin:0 0 18px;opacity:.75;line-height:1.6}button{background:#0d8f9e;color:#fff;border:0;border-radius:10px;' +
  'padding:11px 22px;font-size:15px;font-weight:600}</style></head><body><div><h1>ไม่มีอินเทอร์เน็ต</h1>' +
  '<p>PharmTemp ต้องต่อเน็ตเพื่อดูอุณหภูมิล่าสุด<br>ต่อ WiFi / เน็ตมือถือแล้วกดลองใหม่</p>' +
  '<button onclick="location.reload()">ลองใหม่</button></div></body></html>';
self.addEventListener("activate", e => {
  if(self.registration.navigationPreload) e.waitUntil(self.registration.navigationPreload.enable());
});
self.addEventListener("fetch", e => {
  if(e.request.mode !== "navigate") return;
  e.respondWith((async () => {
    try{ return (await e.preloadResponse) || await fetch(e.request); }
    catch(err){ return new Response(OFFLINE_HTML, { headers:{ "Content-Type":"text/html; charset=utf-8" } }); }
  })());
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const raw = (e.notification.data && e.notification.data.link) || "./index.html";
  const target = raw.split("#")[0] + "#alerts";     // กดแล้วเข้าหน้าแชทแจ้งเตือนเสมอ
  e.waitUntil((async () => {
    const cs = await clients.matchAll({ type:"window", includeUncontrolled:true });
    for(const c of cs){
      if("focus" in c){ await c.focus(); c.postMessage({ type:"pt-open-alerts" }); return; }   // แท็บเปิดอยู่ -> สลับไปแชท
    }
    if(clients.openWindow) return clients.openWindow(target);                                    // ยังไม่เปิด -> เปิดใหม่ที่ #alerts
  })());
});
