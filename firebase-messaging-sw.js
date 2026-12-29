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
    badge: "icon-192.png",
    tag: "pt-fcm",
    renotify: true,
    lang: "th",
    data: { link: d.link || "./index.html" }
  });
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || "./index.html";
  e.waitUntil(clients.matchAll({ type:"window", includeUncontrolled:true }).then(cs => {
    for(const c of cs){ if("focus" in c) return c.focus(); }
    if(clients.openWindow) return clients.openWindow(link);
  }));
});
