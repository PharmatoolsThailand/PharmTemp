/* ui.js — วาดหน้าแชทแจ้งเตือน (สไตล์ไลน์) + แถบสถานะด้านบน + แผงตั้งค่า */

const $ = id => document.getElementById(id);
function esc(s){ return String(s).replace(/[&<>]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;" }[c])); }
function pad2(n){ return String(n).padStart(2, "0"); }
function fmtClock(ms){ const d = new Date(ms); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
function dayKey(ms){ const d = new Date(ms); return d.getFullYear() + "-" + (d.getMonth()+1) + "-" + d.getDate(); }
function dayLabel(ms){
  const d = new Date(ms);
  if(dayKey(ms) === dayKey(Date.now())) return "วันนี้";
  if(dayKey(ms) === dayKey(Date.now() - 86400000)) return "เมื่อวาน";
  return d.getDate() + " " + THM[d.getMonth()] + " " + ((d.getFullYear() + 543) % 100);
}

// ---- แถบสถานะด้านบน ----
function renderHeader(){
  const curr = statusAll();
  const codes = Object.keys(curr);
  const bad = codes.filter(c => curr[c].key !== "ok");
  const st = $("hstat"), dot = $("hdot");
  if(st){
    let txt;
    if(AL.lastErr && !AL.lastSync) txt = "เชื่อมต่อไม่ได้";
    else if(!codes.length) txt = "กำลังเชื่อมต่อ…";
    else txt = "อัปเดต " + fmtClock(AL.lastSync || Date.now()) + " · เฝ้า " + codes.length + " ตู้";
    if(bad.length) txt += " · ผิดปกติ " + bad.length;
    if(AL.lastErr && AL.lastSync) txt += " · " + AL.lastErr;
    st.textContent = txt;
  }
  if(dot) dot.className = "hdot " + (bad.length ? "bad" : (AL.lastErr ? "warn" : "ok"));
  renderNotifBtn();
}

function renderNotifBtn(){
  const b = $("ntf"); if(!b) return;
  const s = notifState();
  b.classList.toggle("on", s === "granted");
  b.classList.toggle("off", s === "denied");
  b.title = s === "granted" ? "แจ้งเตือนเปิดอยู่"
          : s === "denied" ? "แจ้งเตือนถูกบล็อก — เปิดได้ที่ตั้งค่าเบราว์เซอร์"
          : "แตะเพื่อเปิดแจ้งเตือน";
}

// ---- ฟีดแชท ----
function bubbleHTML(e){
  const cls = e.type === "recover" ? "ok" : (e.type === "offline" ? "off" : (e.kind || "oor"));
  return '<div class="msg ' + cls + '">'
    + '<div class="ava">' + e.icon + '</div>'
    + '<div class="bub">'
    +   '<div class="bt">' + esc(e.title) + '</div>'
    +   '<div class="bl">' + esc(e.line) + '</div>'
    +   (e.sub ? '<div class="bs">' + esc(e.sub) + '</div>' : '')
    +   '<div class="tm">' + fmtClock(e.ts) + '</div>'
    + '</div></div>';
}

function renderFeed(){
  const box = $("feed"); if(!box) return;
  const f = AL.feed;
  if(!f.length){
    box.innerHTML = '<div class="empty"><div class="eico">🔔</div>ยังไม่มีแจ้งเตือน'
      + '<small>เมื่อมีตู้อุณหภูมิหลุดช่วง หรือขาดการติดต่อ ข้อความจะขึ้นที่นี่</small></div>';
    return;
  }
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  let html = "", last = "";
  f.forEach(e => {
    const dk = dayKey(e.ts);
    if(dk !== last){ html += '<div class="daydiv"><span>' + dayLabel(e.ts) + '</span></div>'; last = dk; }
    html += e.sys ? '<div class="sys">' + esc(e.line) + '</div>' : bubbleHTML(e);
  });
  box.innerHTML = html;
  if(nearBottom) box.scrollTop = box.scrollHeight;
}

function pushFeed(items){
  const now = Date.now();
  items.forEach((e, i) => { e.ts = now + i; e.id = "e" + now + "_" + i; AL.feed.push(e); });
  if(AL.feed.length > FEED_MAX) AL.feed = AL.feed.slice(-FEED_MAX);
  cfgSet(LS.feed, JSON.stringify(AL.feed));
  renderFeed();
}

// ---- แผงตั้งค่า ----
function openSettings(){
  $("f_exec").value  = cfgGet(LS.exec, "");
  $("f_poll").value  = +cfgGet(LS.poll, 0) || Math.round(POLL_MS_DEFAULT/1000);
  $("f_sound").checked = cfgGet(LS.sound, "1") === "1";
  $("sov").classList.add("show");
}
function closeSettings(){ $("sov").classList.remove("show"); }
function saveSettings(){
  cfgSet(LS.exec, $("f_exec").value.trim());
  cfgSet(LS.poll, String(+$("f_poll").value || 0));
  cfgSet(LS.sound, $("f_sound").checked ? "1" : "0");
  closeSettings();
  startLoop(); poll(true);
}
function clearFeed(){
  if(!confirm("ล้างประวัติแจ้งเตือนทั้งหมด?")) return;
  AL.feed = []; cfgSet(LS.feed, "[]"); renderFeed();
}

function bindUI(){
  $("ntf").addEventListener("click", async () => {
    const p = await notifEnable(); renderNotifBtn();
    if(p === "granted") notifFire("🔔 เปิดแจ้งเตือนแล้ว", "PharmTemp จะเด้งเมื่อมีตู้ผิดปกติ", "pt-welcome");
    else if(p === "denied") alert("เบราว์เซอร์บล็อกการแจ้งเตือนไว้ — เปิดได้ที่ตั้งค่าเว็บไซต์ของเบราว์เซอร์");
  });
  $("refresh").addEventListener("click", () => poll(true));
  $("gear").addEventListener("click", openSettings);
  $("sclose").addEventListener("click", closeSettings);
  $("ssave").addEventListener("click", saveSettings);
  $("sclear").addEventListener("click", clearFeed);
  $("stest").addEventListener("click", () => notifFire("🔥 ทดสอบ · PharmTemp-08", "อุณหภูมิสูง 16.7°C · เกณฑ์ 2–8°C", "pt-demo"));
}
