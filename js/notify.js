/* notify.js — ปุ่ม 🔔 ตั้งค่าการแจ้งเตือน LINE
   · เปิด/ปิดทั้งระบบ (ปิดชั่วคราว 1/4/12/24 ชม. แล้วเปิดเอง หรือจนกว่าจะเปิดเอง)
   · ปิดเฉพาะบางตู้ (ตู้ที่กำลังซ่อม/ย้าย/ละลายน้ำแข็ง)
   · ข้อความแบบเต็ม / แบบย่อ (3 บรรทัด + ลิงก์เปิดหน้าตู้นั้นในเว็บ — เหมาะเมื่อมีหลายตู้)
   ค่าเก็บในชีต (AppState 'notify') ผ่าน action=notify — ต้องใช้รหัสสั่งงาน (CMD_KEY) เหมือนการสั่งเครื่อง
   ปิดเฉพาะ LINE: ไฟ LED / เสียงที่เครื่อง และหน้าเว็บนี้ยังเตือนตามปกติ */

const NT_DUR = [1, 4, 12, 24, 0];                     // ชั่วโมง · 0 = จนกว่าจะเปิดเอง
const ntDurLab = h => h ? h + " ชม." : "จนกว่าจะเปิดเอง";
const NT_URL = "https://pharmatoolsthailand.github.io/PharmTemp/";
const NT_BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
const NT_BELL_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5"/><path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="m2 2 20 20"/></svg>';

// ค่าที่มีผล "ตอนนี้" (หมดเวลาแล้ว = เปิด แม้ server ยังไม่ได้เคลียร์ — server ก็ตัดสินแบบเดียวกัน)
function ntfCur(){
  const o = PTNOTIFY || {}, now = Date.now();
  const n = { on: (o.on === 0 || o.on === "0") ? 0 : 1, until: +o.until || 0, short: +o.short ? 1 : 0, mute: {} };
  if(!n.on && n.until && n.until <= now){ n.on = 1; n.until = 0; }
  if(n.on) n.until = 0;
  Object.keys(o.mute || {}).forEach(k => { const u = +o.mute[k] || 0; if(u === 0 || u > now) n.mute[k] = u; });
  return n;
}
function ntfUntil(u){
  if(!u) return "จนกว่าจะเปิดเอง";
  const t = new Date(u), same = t.toDateString() === new Date().toDateString();
  return "ถึง " + pad(t.getHours()) + ":" + pad(t.getMinutes()) + " น." + (same ? "" : " " + t.getDate() + " " + THM[t.getMonth()]);
}
function ntfPlace(d){ const u = UNITS[d._u] || UNITS[0] || {}; return (u.name || "") + (u.sub && u.sub !== u.name ? " (" + u.sub + ")" : ""); }
function ntfMuted(d){ return !!(d && d.id && ntfCur().mute[d.id] != null); }

// ---- กระดิ่งบนหัว + แถบบนหน้าหลัก: เห็นทันทีว่ามีการปิดอยู่ (กันลืมเปิด) ----
function ntfBanner(){
  const n = ntfCur(), btn = document.getElementById("ntfbtn"), bar = document.getElementById("ntfbar");
  const muted = FRIDGES.filter(d => d.id && n.mute[d.id] != null);
  if(btn){
    btn.innerHTML = n.on ? NT_BELL : NT_BELL_OFF;
    btn.classList.toggle("ntfoff", !n.on);
    btn.classList.toggle("ntfpart", !!n.on && muted.length > 0);
    btn.title = !n.on ? "ปิดการแจ้งเตือน LINE อยู่" : muted.length ? "การแจ้งเตือน LINE — ปิดอยู่ " + muted.length + " ตู้" : "การแจ้งเตือน LINE";
  }
  if(!bar) return;
  let html = "";
  if(!n.on) html = '<span><b>🔕 ปิดการแจ้งเตือน LINE ทั้งหมดอยู่</b> ' + ntfUntil(n.until) + ' · ไฟ/เสียงที่เครื่องและหน้าเว็บยังเตือนตามปกติ</span>';
  else if(muted.length) html = '<span><b>🔕 ปิดการแจ้งเตือน LINE ' + muted.length + ' ตู้:</b> ' +
    muted.map(d => esc(d.name) + ' (' + ntfUntil(n.mute[d.id]) + ')').join(", ") + '</span>';
  bar.innerHTML = html ? html + '<span class="ntfgo">ตั้งค่า ›</span>' : "";
  bar.className = "ntfbar" + (!n.on ? " all" : "");
  bar.style.display = html ? "" : "none";
}

// ---- ตัวอย่างข้อความ (รูปแบบเดียวกับที่ Apps Script ส่งจริง) ----
function ntfPreview(d, short){
  const dev = d.id || "PharmTemp-01", name = d.name || "ตู้เย็น 1", place = ntfPlace(d) || "ห้องยา", t = new Date();
  const dmy = pad(t.getDate()) + "/" + pad(t.getMonth() + 1) + "/" + t.getFullYear(), link = NT_URL + "#d=" + encodeURIComponent(dev);
  if(short) return "⚠️ " + name + " · " + place + "\nต่ำกว่าปกติ 1.4 °C ต่อเนื่อง 30 นาที · 10:30 น.\n" + link;
  return "⚠️ แจ้งเตือนอุณหภูมิผิดปกติต่อเนื่อง 30 นาที\nสถานที่ : " + place + "\nตู้ : " + name + "\nเครื่องวัด : " + dev +
    "\n\nเวลา 10:00 - 10:30 น. วันที่ " + dmy + "\nค่าเฉลี่ยอุณหภูมิปัจจุบัน 1.4 °C\nต่ำกว่าช่วงปกติ 2.0–8.0 °C\n\nดูรายละเอียดเพิ่มเติม\n" + link;
}

// ---- ป๊อปอัปตั้งค่า ----
function ntfPop(){
  let p = document.getElementById("ntpop"); if(p) return p;
  p = document.createElement("div"); p.className = "npop"; p.id = "ntpop";
  p.setAttribute("role", "dialog"); p.setAttribute("aria-modal", "true"); p.setAttribute("aria-label", "การแจ้งเตือน LINE");
  p.innerHTML = '<div class="setcard dccard"><div class="sethd"><b>🔔 การแจ้งเตือน LINE</b><button class="rx" id="ntclose" aria-label="ปิด" type="button">×</button></div>' +
    '<div class="dcbody" id="ntbody"></div>' +
    '<div class="setfoot"><span class="dcmsg" id="ntmsg"></span>' +
    '<button class="btn" id="ntcancel" type="button">ยกเลิก</button><button class="btn pri" id="ntsave" type="button">💾 บันทึก</button></div></div>';
  document.body.appendChild(p);
  return p;
}

function openNotify(){
  const pop = ntfPop(), body = pop.querySelector("#ntbody"), cur = ntfCur();
  const paired = FRIDGES.filter(d => d.id), can = PTCAPS.indexOf("notify") >= 0;
  // v.off: null = คงเวลาเดิม | ชั่วโมงที่เลือกใหม่ · fm[dev].dur: null = คงเวลาเดิม | ชั่วโมงที่เลือกใหม่
  const v = { on: cur.on, off: null, short: cur.short }, fm = {};
  paired.forEach(d => { fm[d.id] = { muted: cur.mute[d.id] != null, dur: null }; });
  let busy = false;

  const tog = (on, lab, attrs) => '<button type="button" class="dctog' + (on ? ' on' : '') + '" ' + attrs +
    ' role="switch" aria-checked="' + (on ? 'true' : 'false') + '"><i></i><span>' + lab + '</span></button>';
  const nChanges = () => {
    let n = 0;
    if(v.on !== cur.on || (!v.on && v.off != null)) n++;
    if(v.short !== cur.short) n++;
    paired.forEach(d => { const f = fm[d.id]; if(f.muted !== (cur.mute[d.id] != null) || (f.muted && f.dur != null)) n++; });
    return n;
  };
  function render(){
    const ex = paired[0] || { name: "ตู้เย็น 1", id: "PharmTemp-01", _u: 0 };
    const nMut = paired.filter(d => fm[d.id].muted).length;
    const opt = (val, title, sub) => '<button type="button" class="ntfopt' + (v.short === val ? ' on' : '') + '" data-a="short" data-v="' + val +
      '" role="radio" aria-checked="' + (v.short === val ? 'true' : 'false') + '"><span class="ntfoh"><i></i><b>' + title + '</b><small>' + sub + '</small></span>' +
      '<pre class="ntfprev">' + esc(ntfPreview(ex, val)) + '</pre></button>';
    const row = d => { const f = fm[d.id], had = cur.mute[d.id] != null;
      return '<div class="ntfr' + (f.muted ? ' off' : '') + '"><div class="ntfn"><b>' + esc(d.name) + '</b><small>' + esc(ntfPlace(d)) + ' · ' + esc(d.id) + '</small></div>' +
        (f.muted ? '<select data-a="mdur" data-dev="' + esc(d.id) + '" aria-label="ปิดนานเท่าไร">' +
          (had ? '<option value=""' + (f.dur == null ? ' selected' : '') + '>คงเดิม (' + ntfUntil(cur.mute[d.id]) + ')</option>' : '') +
          NT_DUR.map(h => '<option value="' + h + '"' + (f.dur === h ? ' selected' : '') + '>ปิด ' + ntDurLab(h) + '</option>').join("") + '</select>' : '') +
        tog(!f.muted, f.muted ? 'ปิด' : 'เปิด', 'data-a="dev" data-dev="' + esc(d.id) + '"') + '</div>'; };
    body.innerHTML =
      (can ? '' : '<div class="dcbanner">Apps Script ที่ deploy อยู่ยังเป็นรุ่นเก่า — ต้อง deploy รุ่นใหม่ก่อนจึงจะบันทึกค่าตั้งนี้ได้</div>') +
      '<section class="dcsec"><h4><span>🔔 ส่งการแจ้งเตือนเข้า LINE</span><em class="dcnow">ตอนนี้: ' + (cur.on ? 'เปิด' : 'ปิด ' + ntfUntil(cur.until)) + '</em></h4>' +
        '<div class="dcrowt">' + tog(!!v.on, v.on ? 'เปิดการแจ้งเตือน' : 'ปิดการแจ้งเตือน', 'data-a="on"') + '</div>' +
        (v.on ? '' :
          '<div class="dclab">ปิดนานเท่าไร</div><div class="dcchips">' + NT_DUR.map(h =>
            '<button type="button" class="dcchip' + (v.off === h ? ' on' : '') + '" data-a="off" data-h="' + h + '">' + ntDurLab(h) + '</button>').join("") + '</div>' +
          (v.off == null && !cur.on ? '<div class="dcex">ไม่เลือก = คงเดิม (' + ntfUntil(cur.until) + ')</div>' : '') +
          '<div class="dcex dcexw">' + (v.off === 0 ? '⚠️ จะปิดไปเรื่อย ๆ จนกว่าจะมีคนกลับมาเปิด — ถ้าเป็นไปได้ให้ตั้งเวลาไว้ กันลืม'
            : 'ครบเวลาแล้วเปิดเองอัตโนมัติ และส่ง LINE แจ้งว่ากลับมาเปิดแล้ว') + '</div>') +
      '</section>' +
      '<section class="dcsec"><h4><span>✉️ รูปแบบข้อความ</span><em class="dcnow">ตอนนี้: ' + (cur.short ? 'แบบย่อ' : 'แบบเต็ม') + '</em></h4>' +
        '<div class="ntfopts">' + opt(0, 'แบบเต็ม', 'สถานที่ · ตู้ · เครื่องวัด · ช่วงเวลา · ค่าเฉลี่ย') + opt(1, 'แบบย่อ', '3 บรรทัด · กดลิงก์ดูในเว็บ') + '</div>' +
      '</section>' +
      '<section class="dcsec"><h4><span>🧊 ปิดเฉพาะบางตู้</span>' + (nMut ? '<em class="dcnow">ปิด ' + nMut + ' ตู้</em>' : '') + '</h4>' +
        (paired.length ? '<div class="ntfl">' + paired.map(row).join("") + '</div>' : '<div class="dcsum none">ยังไม่มีตู้ที่จับคู่เครื่องวัด</div>') +
      '</section>';
    const msg = pop.querySelector("#ntmsg"), save = pop.querySelector("#ntsave"), n = nChanges();
    msg.className = "dcmsg" + (can ? "" : " err");
    msg.textContent = !can ? "ต้อง deploy Apps Script รุ่นใหม่ก่อน" : busy ? "กำลังบันทึก…" : n ? "แก้ไข " + n + " รายการ" : "ยังไม่ได้แก้ไข";
    save.disabled = !can || busy || !n;
  }

  body.onclick = e => {
    const b = e.target.closest("button"); if(!b || b.disabled || busy) return;
    const a = b.dataset.a;
    if(a === "on"){ v.on = v.on ? 0 : 1; v.off = (!v.on && cur.on) ? 4 : null; }       // ปิดใหม่ -> ค่าเริ่ม 4 ชม.
    else if(a === "off") v.off = +b.dataset.h;
    else if(a === "short") v.short = +b.dataset.v;
    else if(a === "dev"){ const k = b.dataset.dev, f = fm[k]; f.muted = !f.muted; f.dur = (f.muted && cur.mute[k] == null) ? 4 : null; }
    else return;
    render();
  };
  body.onchange = e => { const s = e.target; if(s.tagName !== "SELECT" || s.dataset.a !== "mdur") return;
    fm[s.dataset.dev].dur = s.value === "" ? null : +s.value; render(); };
  const close = () => pop.classList.remove("show");
  pop.querySelector("#ntclose").onclick = close;
  pop.querySelector("#ntcancel").onclick = close;
  pop.querySelector("#ntsave").onclick = async () => {
    if(!can || !nChanges()) return;
    const now = Date.now(), H = 3600000;
    const out = { on: v.on ? 1 : 0, until: 0, short: v.short ? 1 : 0, mute: {} };
    if(!v.on) out.until = (v.off == null) ? cur.until : (v.off ? now + v.off * H : 0);
    paired.forEach(d => { const f = fm[d.id]; if(f.muted) out.mute[d.id] = (f.dur == null) ? cur.mute[d.id] : (f.dur ? now + f.dur * H : 0); });
    Object.keys(cur.mute).forEach(k => { if(!(k in fm)) out.mute[k] = cur.mute[k]; });   // ตู้ที่ไม่ได้แสดง (ยกเลิกจับคู่ชั่วคราว) — คงไว้ ไม่ลบเงียบ
    busy = true; render();
    try{
      const r = await API.notify(out);
      PTNOTIFY = r.notify || out; saveLiveCache(); close(); render_main();
    }catch(err){
      busy = false; render();
      const m = { DENIED: AUTH_ERR.DENIED, NO_CMD_KEY: AUTH_ERR.NO_CMD_KEY,
                  BAD_ACTION: "Apps Script ยังเป็นรุ่นเก่า — ต้อง deploy ใหม่ก่อน" }[err.message];
      const msg = pop.querySelector("#ntmsg"); msg.className = "dcmsg err";
      msg.textContent = m || "บันทึกไม่สำเร็จ (" + err.message + ") — ลองใหม่อีกครั้ง";
    }
  };
  render();
  pop.classList.add("show");
}
function render_main(){ try{ render(); }catch(e){ ntfBanner(); } }

// ---- ลิงก์จาก LINE: …/PharmTemp/#d=<รหัสเครื่อง> -> เปิดป๊อปอัปของตู้นั้นเลย ----
let _ntfDeep = false;
function ntfDeepLink(){
  if(_ntfDeep) return true;
  const m = /[#&]d=([^&]+)/.exec(location.hash || ""); if(!m) return true;
  const code = decodeURIComponent(m[1]);
  for(let gi = 0; gi < groups.length; gi++){
    const d = groups[gi].fridges.find(f => f.id === code);
    if(d){
      _ntfDeep = true; uIdx = gi; render();
      try{ history.replaceState(null, "", location.pathname + location.search); }catch(e){}
      openDetail(groups[gi], d);
      return true;
    }
  }
  return false;                                        // ยังไม่รู้จักตู้นี้ (ค่าตั้งยังไม่โหลด) -> main.js ลองใหม่หลังซิงก์
}

// ลิงก์จากการแจ้งเตือน (FCM / service worker): …/#alerts -> เข้าหน้าแชทแจ้งเตือนเลย
function ntfOpenChat(){
  if((location.hash || "").toLowerCase() !== "#alerts") return false;
  if(typeof view !== "undefined") view = "alerts";
  try{ setActiveNav(); }catch(e){}
  try{ render(); }catch(e){}
  try{ if(typeof afRefreshNow === "function") afRefreshNow(); }catch(e){}   // โชว์ตัวโหลด + ดึงค่าสด+log ทันที
  try{ history.replaceState(null, "", location.pathname + location.search); }catch(e){}  // ล้าง hash กันค้างตอนรีโหลด
  return true;
}
