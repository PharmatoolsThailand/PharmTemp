/* install.js — แถบ "ติดตั้งเป็นแอป" บนมือถือ + ลงทะเบียน service worker ตั้งแต่เปิดหน้า
   · Android: Chrome ยิง beforeinstallprompt -> ปุ่มเปิดกล่องติดตั้งของระบบ
   · iPhone/iPad: ไม่มี API ติดตั้ง -> ป๊อปอัปสอนเพิ่มลงหน้าจอโฮม (iOS รับแจ้งเตือนมือถือได้ก็ต่อเมื่อติดตั้งแล้ว)
   · เบราว์เซอร์ในแอป (LINE/Facebook): ติดตั้ง/รับแจ้งเตือนไม่ได้ -> พาออกไปเปิดในเบราว์เซอร์
   ไม่ขึ้นเมื่อ: เปิดเป็นแอปอยู่แล้ว · คอม · เคยกด × (pt_inst_x) */

const INST = { evt:null, ua:navigator.userAgent || "", shown:"" };
const INST_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M12 7v7m-3-3 3 3 3-3M10 18h4"/></svg>';
const INST_SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
const INST_ADD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';

function instStandalone(){
  return navigator.standalone === true ||
    ["standalone", "fullscreen", "minimal-ui"].some(m => matchMedia("(display-mode: " + m + ")").matches);
}
function instIOS(){ return /iPhone|iPad|iPod/.test(INST.ua) || (/Macintosh/.test(INST.ua) && navigator.maxTouchPoints > 1); }   // iPadOS แจ้งตัวเป็น Mac
function instInApp(){
  const u = INST.ua;
  if(/\bLine\//.test(u)) return "LINE";
  if(/FBAN|FBAV|FB_IAB/.test(u)) return "Facebook";
  if(/Instagram/.test(u)) return "Instagram";
  if(/Android/.test(u) && /; wv\)/.test(u)) return "แอปอื่น";
  return "";
}
function instDismissed(){ try{ return !!localStorage.getItem("pt_inst_x"); }catch(e){ return false; } }

function instBar(kind){
  const bar = document.getElementById("instbar"); if(!bar) return;
  if(!kind || instDismissed() || instStandalone()){ bar.style.display = "none"; INST.shown = ""; return; }
  const app = instInApp(), txt = {
    prompt: ["ติดตั้ง PharmTemp เป็นแอป", "เปิดจากหน้าจอโฮมได้ทันที เต็มจอเหมือนแอป", "ติดตั้ง"],
    ios:    ["ติดตั้ง PharmTemp เป็นแอป", "iPhone ต้องติดตั้งก่อน จึงจะรับแจ้งเตือนเข้ามือถือได้", "วิธีติดตั้ง"],
    inapp:  ["เปิดอยู่ในเบราว์เซอร์ของ" + (app === "แอปอื่น" ? "" : " ") + app, "ในนี้ติดตั้งแอปและรับแจ้งเตือนไม่ได้", "เปิดในเบราว์เซอร์"]
  }[kind];
  bar.innerHTML = INST_ICON + '<span class="instmsg"><b>' + txt[0] + '</b> ' + txt[1] + '</span>' +
    '<button class="btn pri sm" id="instgo" type="button">' + txt[2] + '</button>' +
    '<button class="instx" id="instx" type="button" aria-label="ไม่ต้องแสดงอีก" title="ไม่ต้องแสดงอีก">×</button>';
  bar.style.display = "";
  INST.shown = kind;
  document.getElementById("instgo").onclick = () => instGo(kind);
  document.getElementById("instx").onclick = () => { try{ localStorage.setItem("pt_inst_x", String(Date.now())); }catch(e){} instBar(""); };
}

async function instGo(kind){
  if(kind === "prompt" && INST.evt){
    const ev = INST.evt; INST.evt = null;           // ใช้ได้ครั้งเดียวต่อเหตุการณ์
    ev.prompt();
    try{ const c = await ev.userChoice; if(c && c.outcome === "accepted") instBar(""); }catch(e){}
    return;
  }
  if(kind === "ios") return instPop("เพิ่ม PharmTemp ลงหน้าจอโฮม", [
    "กดปุ่มแชร์ " + INST_SHARE + " <small>Safari: แถบล่าง (ไม่เห็นให้กด ⋯ ก่อน) · Chrome: มุมขวาบน</small>",
    "เลือก <b>เพิ่มไปยังหน้าจอโฮม</b> " + INST_ADD + " <small>ไม่เห็นให้เลื่อนรายการลง</small>",
    "กด <b>เพิ่ม</b> แล้วเปิด PharmTemp จากไอคอนบนหน้าจอโฮม",
    "ในแอป ไปหน้า <b>แจ้งเตือน</b> กด <b>เปิดแจ้งเตือนบนเครื่องนี้</b>"
  ]);
  if(kind === "inapp"){
    if(instInApp() === "LINE"){                     // LINE เปิดลิงก์ที่มี openExternalBrowser=1 ในเบราว์เซอร์ของเครื่อง
      try{ sessionStorage.setItem("pt_inst_ext", "1"); }catch(e){}
      location.href = instExtUrl();
      return;
    }
    instInAppSteps();
  }
}
function instExtUrl(){
  const q = new URLSearchParams(location.search); q.set("openExternalBrowser", "1");
  return location.pathname + "?" + q.toString() + location.hash;
}
function instInAppSteps(){
  instPop("เปิดในเบราว์เซอร์ของเครื่อง", [
    "กดปุ่ม <b>⋮</b> หรือ <b>⋯</b> มุมขวาบน (บางแอปอยู่มุมขวาล่าง)",
    "เลือก <b>เปิดในเบราว์เซอร์</b> <small>iPhone: เปิดใน Safari · Android: เปิดใน Chrome</small>",
    "แถบติดตั้งแอปจะขึ้นในเบราว์เซอร์ให้กดต่อ"
  ]);
}

function instPop(title, steps){
  let p = document.getElementById("instpop");
  if(!p){
    p = document.createElement("div");
    p.className = "npop"; p.id = "instpop";
    p.setAttribute("role", "dialog"); p.setAttribute("aria-modal", "true"); p.setAttribute("aria-labelledby", "instttl");
    p.innerHTML = '<div class="cfcard"><div class="cfhd" id="instttl"></div><ol class="inststeps" id="inststeps"></ol>' +
      '<div class="cfbtns"><button class="btn pri" id="instok" type="button">เข้าใจแล้ว</button></div></div>';
    document.body.appendChild(p);
    document.getElementById("instok").onclick = () => p.classList.remove("show");
  }
  document.getElementById("instttl").textContent = title;
  document.getElementById("inststeps").innerHTML = steps.map(s => "<li>" + s + "</li>").join("");
  p.classList.add("show");
}

// Chrome แสดงกล่องติดตั้งได้ก็ต่อเมื่อมี service worker ที่มี fetch handler (อยู่ใน firebase-messaging-sw.js)
// เดิมลงทะเบียนเฉพาะตอนกดเปิดแจ้งเตือน -> ต้องลงตั้งแต่เปิดหน้า ไม่งั้นเครื่องที่ยังไม่เปิดแจ้งเตือนไม่มีปุ่มติดตั้ง
if("serviceWorker" in navigator && window.isSecureContext && location.protocol !== "file:")
  navigator.serviceWorker.register("firebase-messaging-sw.js").catch(() => {});

addEventListener("beforeinstallprompt", e => {
  if(!/Android/.test(INST.ua)) return;                   // คอม: ปล่อยไอคอนติดตั้งของเบราว์เซอร์ตามปกติ (iOS ไม่มีเหตุการณ์นี้)
  e.preventDefault();                                    // ใช้แถบของเราแทน mini-infobar ของ Chrome
  INST.evt = e;
  if(!instInApp()) instBar("prompt");
});
addEventListener("appinstalled", () => { INST.evt = null; instBar(""); });

(function instInit(){
  const q = new URLSearchParams(location.search);
  if(q.has("openExternalBrowser")){                       // ไม่ให้พารามิเตอร์ค้างใน URL / ทางลัดหน้าจอโฮม
    q.delete("openExternalBrowser");
    const s = q.toString();
    history.replaceState(null, "", location.pathname + (s ? "?" + s : "") + location.hash);
  }
  if(instStandalone()) return;
  if(instInApp()){
    let tried = false; try{ tried = sessionStorage.getItem("pt_inst_ext") === "1"; sessionStorage.removeItem("pt_inst_ext"); }catch(e){}
    instBar("inapp");
    if(tried) instInAppSteps();                           // LINE ไม่ยอมพาออก (โหลดหน้าเดิมซ้ำ) -> บอกวิธีกดเอง
  } else if(instIOS()) instBar("ios");
})();
