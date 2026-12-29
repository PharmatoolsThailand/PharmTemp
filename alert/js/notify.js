/* notify.js — ขอสิทธิ์ + เด้งแจ้งเตือนผ่านระบบ (ทำงานขณะแอพเปิดอยู่/พักพื้นหลังช่วงสั้น)
   หมายเหตุ: นี่คือ local notification จากการ poll — ไม่ใช่ push จาก server
   ถ้าต้องเด้งตอนปิดแอพสนิทเป็นชั่วโมง ต้องเพิ่ม FCM (push) ในเฟสถัดไป */

function notifState(){
  if(!("Notification" in window)) return "unsupported";
  return Notification.permission;                        // default | granted | denied
}

async function notifEnable(){
  if(!("Notification" in window)) return "unsupported";
  try{ return await Notification.requestPermission(); }
  catch(e){ return Notification.permission; }
}

function notifFire(title, body, tag){
  if(notifState() !== "granted") return;
  const opts = { body, tag:tag || ("pt-" + Date.now()), renotify:true, icon:"icon.svg", badge:"icon.svg", lang:"th" };
  try{
    if(navigator.serviceWorker && navigator.serviceWorker.ready){
      navigator.serviceWorker.ready
        .then(reg => reg.showNotification(title, opts))
        .catch(() => { try{ new Notification(title, opts); }catch(e){} });
    } else { new Notification(title, opts); }
  }catch(e){}
  if(cfgGet(LS.sound, "1") === "1") beep();
}

function beep(){
  try{
    const C = window.AudioContext || window.webkitAudioContext; if(!C) return;
    const ctx = AL._actx || (AL._actx = new C());
    if(ctx.state === "suspended") ctx.resume();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    o.start(); o.stop(ctx.currentTime + 0.42);
  }catch(e){}
}
