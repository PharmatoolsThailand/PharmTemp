/* main.js — จุดเริ่มทำงาน: นาฬิกา, ปุ่มหัวข้อ, โหลดค่าตั้ง, ซิงก์ชีต, รีเฟรชค่าปัจจุบันอัตโนมัติ */

// ปุ่มในหน้าตั้งค่า
document.getElementById("settings").onclick = openSettings;
document.getElementById("setclose").onclick = closeSettings;
document.getElementById("setcancel").onclick = closeSettings;
document.getElementById("setsave").onclick = () => { if(!needKey()) applySettings(); };   // ค่าตั้งใช้ร่วมกัน -> ต้องมีรหัสสั่งงาน
document.getElementById("setreset").onclick = () => { if(needKey()) return; for(let i=0;i<60;i++) localStorage.removeItem("pt_map2_g"+i); try{ PTSYNC.push("layout"); }catch(e){} render(); closeSettings(); };

// ปุ่ม 🔔 การแจ้งเตือน LINE (+ แถบแจ้ง "ปิดอยู่" บนหน้าหลัก กดแล้วเปิดตั้งค่าเหมือนกัน)
document.getElementById("ntfbtn").onclick = openNotify;
const _ntfbar = document.getElementById("ntfbar");
_ntfbar.onclick = openNotify;
_ntfbar.onkeydown = e => { if(e.key === "Enter" || e.key === " "){ e.preventDefault(); openNotify(); } };

// นาฬิกาหัวข้อ
const clockEl = document.getElementById("clock");
setInterval(() => { clockEl.textContent = now(); }, 1000);
clockEl.textContent = now();

// ปุ่มรีเฟรช: ดึงค่าปัจจุบัน + 24 ชม. ใหม่จากชีต
document.getElementById("refresh").onclick = () => PTSYNC.refresh();

// แถบล่าง (มือถือ) / แท็บบน (คอม): สลับหน้า รายการ · แผนผัง · แจ้งเตือน
//   list/plan = มุมมองที่แชร์ (เก็บใน pt_view + ซิงก์ผัง) · alerts = หน้าแจ้งเตือนเฉพาะเครื่องนี้ (ไม่ซิงก์)
document.querySelectorAll(".bn").forEach(b => b.onclick = () => {
  const v = b.dataset.v; view = v;
  if(v === "list" || v === "plan"){ try{ localStorage.setItem("pt_view", v); }catch(e){} try{ PTSYNC.push("layout"); }catch(e){} }
  if(v !== "plan") editMap = false;
  setActiveNav(); render();
  if(v === "alerts" && typeof afRefreshNow === "function") afRefreshNow();   // เข้าหน้าแชท -> โชว์ตัวโหลด + ดึงค่าสด+log ทันที
});

// เริ่มทันใจ: ค่าตั้ง + "ค่าจริงล่าสุดที่แคชไว้" (restoreCache) โชว์เลยไม่ต้องรอเน็ต
loadCfg(); buildGroups(); restoreCache(); render();
ntfDeepLink();                                    // เปิดจากลิงก์ใน LINE (#d=<เครื่อง>) -> เปิดตู้นั้นเลย ถ้ารู้จักตู้แล้ว
ntfOpenChat();                                    // เปิดจากการแจ้งเตือน (#alerts) -> เข้าหน้าแชท
PTSYNC.hydrate().then(() => ntfDeepLink());       // แล้วดึงของสดจากชีตทับทันที (auto-retry ถ้าพลาด) · เครื่องใหม่: ลองเปิดตู้อีกครั้งหลังได้ค่าตั้ง
addEventListener("hashchange", () => { _ntfDeep = false; if(!ntfOpenChat()) ntfDeepLink(); });
// แอพเปิดอยู่แล้ว กดแจ้งเตือน -> service worker ส่งข้อความมาให้สลับไปหน้าแชท
// push เข้าตอนหน้านี้มองเห็นอยู่ -> Firebase ส่งต่อมาที่นี่แทนการเด้ง (fcmInPage ใน push.js)
if("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => {
  if(e.data && e.data.type === "pt-open-alerts"){ view = "alerts"; try{ setActiveNav(); }catch(_){} render(); if(typeof afRefreshNow === "function") afRefreshNow(); }
  else if(e.data && e.data.isFirebaseMessaging && e.data.messageType === "push-received" && typeof fcmInPage === "function") fcmInPage(e.data.data);
});

// รีเฟรชอัตโนมัติ — ดึงครั้งเดียว ทุกส่วนของหน้าอ่านสำเนาเดียวกัน:
//   · ทุก 2 นาที: ค่าปัจจุบัน (live) ของทุกตู้ = state แบบเบา 1 คำขอ -> การ์ด · ผัง · ป๊อปอัปที่เปิดอยู่
//   · ทุก ~10 นาที: 24 ชม. ของทุกตู้ = 1 คำขอ -> การ์ด · กราฟ · ต่ำสุด/สูงสุด · ป๊อปอัป · แท็บการเชื่อมต่อ · เติมรายงานเดือนปัจจุบัน
//   · ป๊อปอัปไม่ดึงอะไรแยกเอง (เดิมดึง 24 ชม. ซ้ำทุก 2 นาที + ทั้งเดือนทุก 5 นาที) · รายงานเดือนดึงเมื่อเปิดแท็บรายงานเท่านั้น
// ลดภาระ Apps Script (โควตาของบัญชีใช้ร่วมกับแอปอื่นของห้องยา):
//   · เครื่องรายงานตัวทุก 5 นาที และเหตุด่วนส่งทันที + มี LINE เตือนอยู่แล้ว
//   · แท็บที่ซ่อนอยู่ / จอพับ = ไม่ดึงเลย · กลับมาเปิดดู = ดึงทันที
const TICK_MS = 120000, DAYS_EVERY_MS = 10 * 60 * 1000;
let _lastTick = Date.now();
async function tickLive(){
  if(!PTSYNC.exec() || document.hidden) return;
  _lastTick = Date.now();
  try{ const st = await API.state(true); setState(st); applyLive(); render(); }catch(e){}
  if(!_ntfDeep) ntfDeepLink();                    // ลิงก์จาก LINE ที่ยังเปิดไม่ได้ (ค่าตั้งเพิ่งมา)
  if(DETAIL) refreshDetail();                     // วาดใหม่ด้วยค่าสด (ไม่ดึงเพิ่ม)
  if(openDevCfg.refresh) openDevCfg.refresh();    // ป๊อปอัปตั้งค่าเครื่องเปิดอยู่ -> ตัวอย่างตามค่าสด
  // 24 ชม.: ดึงทันทีเมื่อชีตบอกว่ามีแถวใหม่ (ค่าที่เครื่องส่งตามมาหลังเน็ตกลับขึ้นกราฟภายใน ~2 นาที) · ไม่งั้นทุก ~10 นาที
  // (ลองล่าสุด สำเร็จหรือพลาด นับรอบเดียวกัน -> ล่มไม่ยิงถี่)
  if((ptCan("days") && daysStale()) || Date.now() - DAYS_TRY > DAYS_EVERY_MS - 30000) loadDays();
}
setInterval(tickLive, TICK_MS);
document.addEventListener("visibilitychange", () => { if(!document.hidden && Date.now() - _lastTick > 60000) tickLive(); });
// ลองส่งค่าที่ค้าง (เขียนออฟไลน์) ทุก 1 นาที
setInterval(() => PTSYNC.flush(), 60000);

// วาดใหม่เมื่อปรับขนาดจอ (ให้ผังปรับขนาดตามความกว้างใหม่)
let _pw = window.innerWidth, _rz;
addEventListener("resize", () => { clearTimeout(_rz); _rz = setTimeout(() => { if(Math.abs(window.innerWidth - _pw) > 8){ _pw = window.innerWidth; render(); } }, 160); });
