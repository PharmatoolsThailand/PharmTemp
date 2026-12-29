/* push.js — FCM Web Push: ขอ token ประจำเครื่องนี้ เพื่อให้ Apps Script ยิงแจ้งเตือนเข้ามือถือได้แม้ปิดแอพ
   ต้องรันบน https (GitHub Pages) + ติดตั้งเป็น PWA บน iOS 16.4+ · เสียบค่า 2 จุดจาก Firebase Console ด้านล่าง */

const FCM_CONFIG = {          // Project settings › General › Your apps › Web app › SDK setup (config)
  apiKey: "AIzaSyBgnYePYY1F7-XvADnI0jhM8VIW0-fgF84",
  authDomain: "pharmtemp-97dff.firebaseapp.com",
  projectId: "pharmtemp-97dff",
  storageBucket: "pharmtemp-97dff.firebasestorage.app",
  messagingSenderId: "739749759156",
  appId: "1:739749759156:web:e75dc7e3e63ba702162fe1"
};
const FCM_VAPID_KEY = "BPm8cwj-WrrSEr33R2rF6Oo4tKzFZtyZrlwaLx9R4EpqQYni59yXuNgd0S8b8Qsfw4MqMVuPFM-v7BNjkqlhZ58";

let _fcmApp = null;

function fcmReady(){
  return !!(FCM_CONFIG.projectId && FCM_VAPID_KEY && "serviceWorker" in navigator &&
            typeof Notification !== "undefined" && window.isSecureContext);
}

function fcmLoadSDK(){
  return new Promise((res, rej) => {
    if(typeof firebase !== "undefined" && firebase.messaging) return res();
    const urls = [
      "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js",
      "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js"
    ];
    let i = 0;
    const next = () => {
      if(i >= urls.length) return res();
      const s = document.createElement("script");
      s.src = urls[i++]; s.onload = next; s.onerror = () => rej(new Error("sdk"));
      document.head.appendChild(s);
    };
    next();
  });
}

async function fcmEnable(){
  if(!fcmReady()) return { ok:false, why:"config" };
  const perm = await Notification.requestPermission();
  if(perm !== "granted") return { ok:false, why:perm };
  try{
    await fcmLoadSDK();
    if(!_fcmApp) _fcmApp = firebase.initializeApp(FCM_CONFIG);
    const messaging = firebase.messaging();
    const reg = await navigator.serviceWorker.register("firebase-messaging-sw.js");
    const token = await messaging.getToken({ vapidKey: FCM_VAPID_KEY, serviceWorkerRegistration: reg });
    if(!token) return { ok:false, why:"no-token" };
    messaging.onMessage(payload => {       // push เข้าขณะเปิดเว็บ -> ดึงค่าสดทันที (realtime): afScan ในนั้นอัปเดตแชท/การ์ดเอง
      const d = payload.data || {};
      if(typeof tickLive === "function"){ try{ tickLive(); }catch(e){} }
      else { try{ if(typeof afFire === "function") afFire({ icon:"🔔", name:d.title || "PharmTemp", ns:d.body || "" }); }catch(e){} }
    });
    try{ localStorage.setItem("pt_fcm_token", token); }catch(e){}
    await fcmSendToken(token);
    return { ok:true, token };
  }catch(e){ return { ok:false, why: e.message || "error" }; }
}

// ส่ง token ขึ้น Apps Script (action=subpush) เก็บไว้ยิง push — server ต้อง deploy รุ่นที่รู้จัก subpush แล้ว
async function fcmSendToken(token){
  try{
    const base = (typeof PT_exec === "function") ? PT_exec() : "";
    if(!base) return;
    await fetch(base, { method:"POST",
      headers:{ "Content-Type":"application/x-www-form-urlencoded" },
      body:"action=subpush&token=" + encodeURIComponent(token) });
  }catch(e){}
}
