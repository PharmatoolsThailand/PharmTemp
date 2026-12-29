/* app.js — เริ่มระบบ · โหลดแคช · วนดึงข้อมูล · ตรวจการเปลี่ยนสถานะ → เด้งแจ้งเตือน (โหลดไฟล์นี้สุดท้าย) */

function loadCache(){
  try{ AL.feed = JSON.parse(cfgGet(LS.feed, "[]")) || []; }catch(e){ AL.feed = []; }
  try{ AL.prev = JSON.parse(cfgGet(LS.prev, "null")) || {}; }catch(e){ AL.prev = {}; }
}

async function poll(){
  if(AL.busy) return;
  AL.busy = true;
  try{
    const st = await fetchState();
    AL.live = st.live || {};
    if(st.devices) AL.devices = st.devices;
    AL.now = +st.now || Date.now();
    AL.lastSync = Date.now(); AL.lastErr = "";

    const curr = statusAll();
    const first = !Object.keys(AL.prev).length;
    if(first){
      // ครั้งแรก: ไม่เด้งย้อนหลัง — ลงบันทึกภาพรวมปัจจุบันเงียบ ๆ ไว้เป็นจุดอ้างอิง
      const bad = Object.keys(curr).filter(c => curr[c].key !== "ok");
      const snap = bad.map(c => evText(c, curr[c], "ok"));
      pushFeed([{ sys:true, line:"เริ่มเฝ้าระวัง · " + Object.keys(curr).length + " ตู้"
                   + (bad.length ? " · ผิดปกติอยู่ " + bad.length : " · ปกติทั้งหมด") }].concat(snap));
    } else {
      const events = detectEvents(curr);
      if(events.length){
        pushFeed(events);
        events.forEach(e => notifFire(
          (e.type === "recover" ? "✅ " : e.icon + " ") + e.title,
          e.line + (e.sub ? " · " + e.sub : ""),
          "pt-" + e.title));
      }
    }
    AL.prev = curr; cfgSet(LS.prev, JSON.stringify(curr));
    renderHeader(); renderFeed();
  }catch(e){
    AL.lastErr = "เชื่อมต่อไม่ได้ · ใช้ข้อมูลล่าสุด";
    renderHeader();
  }finally{ AL.busy = false; }
}

function startLoop(){ clearInterval(AL.timer); AL.timer = setInterval(poll, pollMs()); }

function init(){
  loadCache();
  bindUI();
  renderHeader();
  renderFeed();
  if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  poll();
  startLoop();
  document.addEventListener("visibilitychange", () => { if(!document.hidden) poll(); });
  window.addEventListener("focus", poll);
}

document.addEventListener("DOMContentLoaded", init);
