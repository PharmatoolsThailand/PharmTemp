/* ui.js — หน้าหลัก: แท็บจุดติดตั้ง, สลับมุมมองรายการ/แผนผัง, การ์ดตู้, สถานะการเชื่อมต่อ (จริง)
   + popup หมายเหตุ และกล่องยืนยันการลบ */

let uIdx = 0, editMap = false;
let view = (function(){ try{ return localStorage.getItem("pt_view") || "list"; }catch(e){ return "list"; } })();  // 'list' | 'plan'

function pairAvg(l){ if(!l) return null; const v = [l.s1, l.s2].filter(x => x != null); return v.length ? v.reduce((a,b)=>a+b,0)/v.length : null; }

// ---- สถานะการเชื่อมต่อจากข้อมูลจริง (PTLIVE + ช่องว่างใน readings) ----
function connInfo(d){
  const v = d.id ? PTLIVE[d.id] : null;
  const seen = !!v, online = !!(v && (Date.now()-v.t < ONLINE_MS));
  const lastSeenMin = v ? Math.max(0, Math.round((Date.now()-v.t)/60000)) : null;
  const day = d.day || [], gaps = [], gap = gapMs(d);
  for(let i=1;i<day.length;i++){ const dt = day[i].ts - day[i-1].ts; if(dt > gap) gaps.push({ down: day[i-1].ts, up: day[i].ts, mins: Math.round(dt/60000) }); }
  if(!online && v) gaps.push({ down: v.t, up: null, mins: lastSeenMin });
  gaps.reverse();
  return { online, seen, lastSeenMin, hasDevice: !!d.id, events: gaps.slice(0,10) };
}
function connBadge(d, sm){ const c = connInfo(d), cl = sm ? " sm" : "";
  if(!c.hasDevice) return '<span class="connpill off' + cl + '">○ ไม่ได้จับคู่</span>';
  if(!c.seen)      return '<span class="connpill off' + cl + '">○ ไม่พบสัญญาณ</span>';
  return '<span class="connpill ' + (c.online?'on':'off') + cl + '">' + (c.online?'● ออนไลน์':'○ ออฟไลน์') + '</span>'; }

function fridgeCard(gi, d, fi){
  const s = stat(d), l = last(d), avg = pairAvg(l), off = !connInfo(d).online;
  const { mn, mx } = dayMinMax(d);
  const s1 = l ? l.s1 : null, s2 = l ? l.s2 : null;
  // เวลาของ "ค่าที่วัดจริง" ของตู้นี้ ไม่ใช่เวลาปัจจุบัน -> เครื่องที่ดับไปแล้วจะเห็นเวลาเก่า ไม่ลวงว่าเป็นค่าสด
  const dtm = (l && l.t) ? fmtDT(new Date(l.t)) : "—";
  return '<div class="frow' + (s.alarm?' alarm':'') + (off?' off':'') + '" data-g="' + gi + '" data-f="' + fi + '">' +
    '<div class="fcard"><div class="stripe"></div>' +
    '<div class="nm"><div class="n1"><b>' + esc(d.name) + '</b><span class="pill' + (s.alarm?' alarm':s.wait?' wait':'') + '">' + (s.alarm?'🔔 ':'') + s.txt + '</span>' +
      (off?'<span class="opill">○ ออฟไลน์</span>':'') +
      (typeof ntfMuted === "function" && ntfMuted(d) ? '<span class="opill" title="ปิดการแจ้งเตือน LINE ของตู้นี้อยู่">🔕 ปิด LINE</span>' : '') + '<small class="dev">' + (d.id?('เครื่อง '+esc(d.id)):'⚠ ยังไม่จับคู่เครื่องวัด') + '</small></div></div>' +
    '<table class="mini"><tr><th colspan="3" class="grp dtm">' + dtm + '</th><th colspan="2" class="grp">ช่วง 24 ชม. ที่ผ่านมา</th></tr>' +
    '<tr class="lb"><th>S1</th><th>S2</th><th>เฉลี่ย</th><th>ต่ำสุด</th><th>สูงสุด</th></tr>' +
    '<tr class="vl">' +
      '<td style="color:' + cv(s1) + '">' + f1(s1) + '°</td>' +
      '<td style="color:' + cv(s2) + '">' + f1(s2) + '°</td>' +
      '<td class="big" style="color:' + cv(avg) + '">' + f1(avg) + '°</td>' +
      '<td style="color:' + cv(mn) + '">' + f1(mn) + '°</td>' +
      '<td style="color:' + cv(mx) + '">' + f1(mx) + '°</td>' +
    '</tr></table>' +
    '<span class="chev-i"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span>' +
    '</div></div>';
}

function render(){
  if(typeof ntfBanner === "function") ntfBanner();      // กระดิ่ง + แถบ "ปิดการแจ้งเตือน LINE อยู่"
  const root = document.getElementById("groups"); if(!root) return;
  if(!groups.length) buildGroups();
  uIdx = Math.min(uIdx, Math.max(0, groups.length-1));
  const g = groups[uIdx] || { unit:"", sub:"", fridges:[] };
  const lay = getLayout(uIdx), G = planGrid(g.fridges.length);
  const trial = g.fridges.map((d,fi) => lay[fi] || autoPos(fi, G));
  const rm = {}; trial.forEach(p => { const k = Math.round((p.y||0)*12); rm[k] = (rm[k]||0)+1; });
  const clusterRows = Math.max(1, Object.keys(rm).length);
  if(G.m && trial.length) G.cols = Math.max(1, Math.min(5, Math.max(...Object.values(rm))));
  G.rows = Math.max(clusterRows, roomRows(uIdx));
  const ps = g.fridges.map((d,fi) => lay[fi] || autoPos(fi, G));
  const tabs = groups.map((gg,gi) => '<button class="utab' + (gi===uIdx?' on':'') + '" data-u="' + gi + '" type="button">' + esc(gg.unit) + '<span class="ucnt">' + gg.fridges.length + '</span></button>').join("");
  const tiles = g.fridges.map((d,fi) => { const s = stat(d), l = last(d), avg = pairAvg(l), p = ps[fi], off = !connInfo(d).online;
    return '<div class="ftile' + (s.alarm?' alarm':'') + (off?' off':'') + '" data-f="' + fi + '" style="' + tpos(p,G) + '">' +
      '<div class="ft-h">' + FRIDGE_SVG + '<div><b>' + esc(d.name) + '</b><small>' + (d.id?('เครื่อง '+esc(d.id)):'⚠ ยังไม่จับคู่') + '</small></div></div>' +
      '<div class="ft-b"><span class="temp" style="color:' + cv(avg) + '">' + f1(avg) + '°</span><span class="ft-ss"><span class="sv" style="color:' + cv(l?l.s1:null) + '">S1 ' + f1(l?l.s1:null) + '°</span><span class="sv" style="color:' + cv(l?l.s2:null) + '">S2 ' + f1(l?l.s2:null) + '°</span></span></div>' +
      '<span class="ft-st' + (off?' off':s.alarm?' alarm':s.wait?' wait':'') + '">' + (off?'○ ออฟไลน์':((s.alarm?'🔔 ':'')+s.txt)) + '</span></div>'; }).join("");
  let gok = 0, gal = 0, goff = 0;
  const cards = g.fridges.map((d,fi) => { stat(d).alarm ? gal++ : gok++; if(!connInfo(d).online) goff++; return fridgeCard(uIdx, d, fi); }).join("");
  const rowCtl = editMap ? '<div class="maptools"><span class="rowspan"><span class="rsl">สูงห้อง</span><button class="navb" id="rowdec" type="button" ' + (G.rows<=clusterRows?'disabled':'') + '>−</button><span class="rowlbl">' + G.rows + ' แถว</span><button class="navb" id="rowinc" type="button" ' + (G.rows>=6?'disabled':'') + '>+</button></span><button class="btn pri" id="medit" type="button">✓ เสร็จจัดผัง</button></div>' : '';
  const planSec = '<div class="usec">' + rowCtl +
    '<div class="planwrap"><div class="plan' + (editMap?' edit':'') + '">' +
      '<span class="roomlbl">' + esc(g.unit) + '<span class="rsub">' + (g.sub?' · '+esc(g.sub):'') + '</span></span>' + tiles +
      '<span class="person" title="มุมมองผู้ดู"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7" r="3.2"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/></svg><span>ผู้ดู</span></span></div></div>' +
    '<p class="maphint">' + (editMap?'ลากตู้เพื่อจัดวางให้ตรงกับตำแหน่งจริงในห้อง — ระบบจำตำแหน่งให้อัตโนมัติ · กด “เสร็จจัดผัง” เมื่อเรียบร้อย':'แตะที่ตู้เพื่อดูรายละเอียด · ปรับตำแหน่งผังได้ในเมนู ตั้งค่า ⚙️') + '</p></div>';
  const listSec = g.fridges.length
    ? '<div class="usec"><div class="rows">' + cards + '</div></div>'
    : '<div class="usec"><div class="emptyu">ยังไม่มีตู้เย็นในจุดนี้ — เพิ่มได้ที่ <b>⚙ ตั้งค่า</b></div></div>';
  root.innerHTML =
    '<div class="utabs">' + tabs + '</div>' +
    '<div class="vbar"><div class="vtog" role="tablist">' +
      '<button class="vt' + (view==='list'?' on':'') + '" data-v="list" type="button">📋 รายการ</button>' +
      '<button class="vt' + (view==='plan'?' on':'') + '" data-v="plan" type="button">🗺️ แผนผัง</button></div>' +
      '<span class="gstat vsum">' + (gal?'<span class="al">🔔 '+gal+' หลุด</span>':'') + (goff?'<span class="of">○ '+goff+' ออฟไลน์</span>':'') + '<span class="ok">● '+gok+' ปกติ</span></span></div>' +
    (view==='plan' ? planSec : listSec);
  root.querySelectorAll(".utab").forEach(b => b.onclick = () => { uIdx = +b.dataset.u; render(); });
  root.querySelectorAll(".vt").forEach(b => b.onclick = () => { view = b.dataset.v; try{ localStorage.setItem("pt_view", view); }catch(e){} try{ PTSYNC.push("layout"); }catch(e){} if(view !== "plan") editMap = false; render(); });
  root.querySelectorAll(".fcard").forEach(c => { const r = c.parentElement;
    c.onclick = () => openDetail(groups[r.dataset.g], groups[r.dataset.g].fridges[r.dataset.f]); });
  if(view === "plan"){
    const me = document.getElementById("medit"); if(me) me.onclick = () => { editMap = false; render(); };
    const ri = document.getElementById("rowinc"); if(ri) ri.onclick = () => { saveRoomRows(uIdx, Math.min(6, G.rows+1)); render(); };
    const rd = document.getElementById("rowdec"); if(rd) rd.onclick = () => { saveRoomRows(uIdx, Math.max(clusterRows, G.rows-1)); render(); };
    fitPlan(G); wireTiles(uIdx);
  }
}

// ---- popup หมายเหตุ (คลิกค่าอุณหภูมิในตารางเพื่อพิมพ์หมายเหตุของเวลานั้น) ----
const npop = document.getElementById("npop"), ntext = document.getElementById("ntext"),
      nttl = document.getElementById("nttl"), nsub = document.getElementById("nsub"), ndel = document.getElementById("ndel");
let nCtx = null;
// หมายเหตุอยู่ในรายงานที่ใช้ร่วมกัน -> เขียน/ลบได้เฉพาะเบราว์เซอร์ที่ใส่รหัสสั่งงานแล้ว (ไม่มีรหัส = อ่านอย่างเดียว)
const NOTE_PH = ntext.placeholder, nsaveBtn = document.getElementById("nsave");
function openNote(ctx){ nCtx = ctx; const can = ptCanEdit();
  nttl.textContent = "หมายเหตุ " + ctx.time.replace(":",".") + " น.";
  nsub.textContent = ctx.sub + (can ? "" : " · 🔒 ใส่รหัสสั่งงานใน ⚙ ตั้งค่าระบบ ก่อนจึงจะเขียนได้");
  ntext.value = ctx.notes[ctx.time] || ""; ntext.disabled = !can; ntext.placeholder = can ? NOTE_PH : "ยังไม่มีหมายเหตุ";
  ndel.style.display = (can && ctx.notes[ctx.time]) ? "" : "none"; nsaveBtn.style.display = can ? "" : "none";
  npop.classList.add("show"); if(can) setTimeout(() => { ntext.focus(); ntext.select(); }, 30); }
function closeNote(){ npop.classList.remove("show"); nCtx = null; }
function applyNote(txt){ if(!nCtx || !ptCanEdit()) return; const { key, time, cell, box, notes } = nCtx; const t = (txt||"").trim();
  if(t) notes[time] = t; else delete notes[time]; saveNotes(key, notes);
  if(box) box.innerHTML = noteHtml(notes); cell.classList.toggle("noted", !!notes[time]); closeNote(); }
document.getElementById("nsave").onclick = () => applyNote(ntext.value);
ndel.onclick = () => applyNote("");
document.getElementById("ncancel").onclick = closeNote;
ntext.addEventListener("keydown", e => { if(e.key === "Enter" && (e.ctrlKey||e.metaKey)) applyNote(ntext.value); if(e.key === "Escape") closeNote(); });

// ---- กล่องยืนยันการลบ ----
let cfCb = null;
// kind: "danger" (ค่าเริ่มต้น — ลบ) · "pri" (ยืนยันงานที่ไม่ได้ลบอะไร เช่น อัปเดตเฟิร์มแวร์)
function confirmDialog(title, msg, onYes, yesLabel, kind){
  document.getElementById("cfttl").textContent = title;
  document.getElementById("cfmsg").textContent = msg || "";
  const y = document.getElementById("cfyes");
  y.textContent = yesLabel || "ลบ"; y.className = "btn " + (kind || "danger");
  cfCb = onYes; document.getElementById("cfpop").classList.add("show");
}
function cfClose(){ document.getElementById("cfpop").classList.remove("show"); cfCb = null; }
document.getElementById("cfyes").onclick = () => { const cb = cfCb; cfClose(); if(cb) cb(); };
document.getElementById("cfno").onclick = cfClose;
