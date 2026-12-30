/* alertfeed.js — ฟีดแจ้งเตือนในหน้าเดียว (แชทแบบไลน์) + แจ้งเตือนเบราว์เซอร์
   อ่านสถานะจากข้อมูลเดิมของ dashboard (connInfo/stat/last) ไม่ดึงซ้ำ · เก็บฟีด+สถานะก่อนหน้าใน localStorage
   afScan() ถูกเรียกจาก applyLive() ทุกครั้งที่ได้ค่าสด -> เทียบการเปลี่ยนสถานะ -> ขึ้น bubble + เด้งเตือน */

const AF = { feed: [], prev: {}, booted: false, armAt: 0, _loaded: false, loading: false, toBottom: false, seen: 0, seenInit: false, fired: 0 };
const AF_MAX = 300;
const AF_LS = { feed: "pt_af_feed", prev: "pt_af_prev", seen: "pt_af_seen", fired: "pt_af_fired" };

function afLoad(){
  if(AF._loaded) return; AF._loaded = true;
  try{ AF.feed = JSON.parse(localStorage.getItem(AF_LS.feed) || "[]") || []; }catch(e){ AF.feed = []; }
  try{ AF.prev = JSON.parse(localStorage.getItem(AF_LS.prev) || "null") || {}; }catch(e){ AF.prev = {}; }
  // "อ่านถึง" = ts ของข้อความล่าสุดที่เห็นแล้ว -> badge นับเฉพาะที่ใหม่กว่านี้ (unread) · ครั้งแรกสุด (ไม่มีค่า) = ถือว่าประวัติเดิมอ่านแล้ว
  try{ const s = localStorage.getItem(AF_LS.seen); AF.seenInit = (s != null); AF.seen = +s || 0; }catch(e){ AF.seenInit = false; AF.seen = 0; }
  try{ AF.fired = +localStorage.getItem(AF_LS.fired) || 0; }catch(e){ AF.fired = 0; }   // "เด้งถึง" ts ล่าสุดที่เคยเด้งแล้ว
  // ล้างรายการรูปแบบเก่า (เซฟก่อนเปลี่ยนเป็นข้อความเต็ม — ไม่มี head/body ให้แสดงเต็มได้) เหลือเฉพาะข้อความเต็ม
  const before = AF.feed.length;
  AF.feed = AF.feed.filter(e => e.sys || e.head);
  if(AF.feed.length !== before) afSaveFeed();
  AF.armAt = Date.now() + 20000;      // กันเด้งรัว ๆ ตอนเพิ่งเปิดหน้า (โชว์ในฟีดได้ แต่ไม่เด้ง 20 วิแรก)
}
function afSaveFeed(){ try{ localStorage.setItem(AF_LS.feed, JSON.stringify(AF.feed)); }catch(e){} }
function afSavePrev(){ try{ localStorage.setItem(AF_LS.prev, JSON.stringify(AF.prev)); }catch(e){} }
function afSaveSeen(){ try{ localStorage.setItem(AF_LS.seen, String(AF.seen || 0)); }catch(e){} }
// unread = ข้อความที่ ts ใหม่กว่า "อ่านถึง"
function afUnread(){ const s = AF.seen || 0; return (AF.feed || []).reduce((n, e) => n + ((+e.ts || 0) > s ? 1 : 0), 0); }
function afMarkSeen(){ let mx = AF.seen || 0; (AF.feed || []).forEach(e => { const t = +e.ts || 0; if(t > mx) mx = t; });
  if(mx !== AF.seen || !AF.seenInit){ AF.seen = mx; AF.seenInit = true; afSaveSeen(); } }

const AF_KTH = { hot:"อุณหภูมิสูง", cold:"อุณหภูมิต่ำ", oor:"อุณหภูมิหลุดช่วง" };
const AF_KIC = { hot:"🔥", cold:"🧊", oor:"⚠️" };

// สถานะทุกตู้ที่จับคู่แล้ว: ok | alarm(+kind) | offline — ใช้ตัวตัดสินเดียวกับการ์ด (connInfo/stat)
function afStatusAll(){
  const out = {};
  (typeof FRIDGES !== "undefined" ? FRIDGES : []).forEach(d => {
    if(!d.id) return;
    const ci = connInfo(d); if(!ci.seen) return;
    const at = (typeof PTLIVE !== "undefined" && PTLIVE[d.id]) ? (+PTLIVE[d.id].t || 0) : 0;
    if(!ci.online){ out[d.id] = { key:"offline", kind:null, temp:null, name:d.name, code:d.id, at }; return; }
    const s = stat(d), avg = pairAvg(last(d));
    if(s.alarm){ let kind = "oor"; if(avg != null){ if(avg > HI) kind = "hot"; else if(avg < LO) kind = "cold"; }
      out[d.id] = { key:"alarm", kind, temp:avg, name:d.name, code:d.id, at }; }
    else out[d.id] = { key:"ok", kind:null, temp:avg, name:d.name, code:d.id, at };
  });
  return out;
}

function afEv(st, prevKey){
  const code = st.code, m = afMeta(code), r = afRange(code), now = Date.now();
  const rg = f1(r.lo) + "–" + f1(r.hi) + " °C", meta = afMetaLines(m, code), hm = afHM(now) + " น.";
  let icon, type = st.key, head, body, ns;
  if(st.key === "alarm"){
    const dir = st.temp == null ? "" : (st.temp < r.lo ? "ต่ำกว่าช่วงปกติ " : (st.temp > r.hi ? "สูงกว่าช่วงปกติ " : "อยู่ในช่วงปกติ "));
    icon = AF_KIC[st.kind] || "⚠️";
    head = "⚠️ แจ้งเตือนอุณหภูมิผิดปกติ";
    body = meta + "\n\n" + afDateTime(now) + "\nค่าเฉลี่ยอุณหภูมิปัจจุบัน " + (st.temp != null ? f1(st.temp) : "–") + " °C\n" + dir + rg;
    ns = (st.temp != null ? (dir.trim() || "ผิดปกติ") + " " + f1(st.temp) + " °C" : "อุณหภูมิผิดปกติ") + " · " + hm;
  } else if(st.key === "offline"){
    const at = st.at || now, ago = Math.round((now - at) / 60000);
    icon = "📴"; type = "offline";
    head = "📴 แจ้งเตือนเครื่องวัดขาดการติดต่อ";
    body = meta + "\nติดต่อครั้งล่าสุด " + afHM(at) + " น. วันที่ " + afDMY(at) + " (" + afDurTh(ago) + "ที่แล้ว)";
    ns = "ขาดการติดต่อ " + afDurTh(ago);
  } else if(prevKey === "offline"){           // กลับมาเชื่อมต่อ
    icon = "📶"; type = "recover";
    head = "📶 เครื่องวัดกลับมาเชื่อมต่อแล้ว";
    body = meta + (st.temp != null ? "\nค่าเฉลี่ยอุณหภูมิล่าสุด " + f1(st.temp) + " °C" : "");
    ns = "กลับมาเชื่อมต่อแล้ว" + (st.temp != null ? " · " + f1(st.temp) + " °C" : "");
  } else {                                     // อุณหภูมิกลับเข้าช่วงปกติ
    icon = "✅"; type = "recover";
    head = "✅ อุณหภูมิกลับเข้าสู่ช่วงปกติแล้ว";
    body = meta + "\n\n" + afDateTime(now) + "\nค่าเฉลี่ยอุณหภูมิปัจจุบัน " + (st.temp != null ? f1(st.temp) : "–") + " °C\nอยู่ในช่วงปกติ " + rg;
    ns = "กลับปกติ " + (st.temp != null ? f1(st.temp) : "–") + " °C";
  }
  return { icon, type, kind: st.kind || null, head, body, name: m.name, ns };
}

// ---- ประกอบข้อความ "เต็ม" ให้ตรงรูปแบบที่ส่งบนไลน์ (รพ.ตั้งไว้ 2026-11-24) ----
function afP2(n){ return (n < 10 ? "0" : "") + n; }
function afDMY(ms){ const d = new Date(ms); return afP2(d.getDate()) + "/" + afP2(d.getMonth()+1) + "/" + d.getFullYear(); }
function afDateTime(ms){ return "เวลา " + afHM(ms) + " น. วันที่ " + afDMY(ms); }
function afDurTh(min){ min = Math.max(0, Math.round(min));
  const d = Math.floor(min/1440), h = Math.floor((min%1440)/60), m = min%60, a = [];
  if(d) a.push(d + " วัน"); if(h) a.push(h + " ชม."); if(m && !d) a.push(m + " นาที");
  return a.join(" ") || "ไม่ถึงนาที"; }
function afMeta(code){ const gs = (typeof groups !== "undefined") ? groups : [];
  for(let gi = 0; gi < gs.length; gi++){ const g = gs[gi];
    for(let fi = 0; fi < g.fridges.length; fi++){ const d = g.fridges[fi]; if(d.id === code)
      return { name: d.name || code, place: (g.unit || "") + (g.sub && g.sub !== g.unit ? " (" + g.sub + ")" : "") }; } }
  return { name: code, place: "" }; }
function afRange(code){ const dv = (typeof PTDEV !== "undefined" && PTDEV[code]) ? PTDEV[code] : null;
  const lo = dv && dv.lo != null && dv.lo !== "" ? +dv.lo : LO, hi = dv && dv.hi != null && dv.hi !== "" ? +dv.hi : HI;
  return { lo, hi }; }
function afMetaLines(m, code){ return "สถานที่ : " + (m.place || "-") + "\nตู้ : " + (m.name || "-") + "\nเครื่องวัด : " + code; }

function afPush(items){ const now = Date.now();
  items.forEach((e,i) => { e.ts = now + i; e.id = "a" + now + "_" + i; AF.feed.push(e); });
  if(AF.feed.length > AF_MAX) AF.feed = AF.feed.slice(-AF_MAX);
  afSaveFeed(); }

// ---- โหมด "ข้อความจริงจาก server" (Apps Script รุ่นที่เก็บ log แจ้งเตือน) ----
//   ข้อความเต็ม (ต่อเนื่อง X นาที · ช่วงเวลา) ถูกสร้างฝั่ง server เท่านั้น — ส่งมาพร้อม state (setState -> afIngest)
//   ให้ตรงกับไลน์เป๊ะ · รุ่นเก่า (ไม่มี caps 'alerts') -> afScan ประกอบข้อความเองแบบเดิม
function afServerMode(){ return typeof ptCan === "function" && ptCan("alerts"); }
function afLeadEmoji(h){ const m = (h || "").match(/^(\S+)(?:\s|$)/); const t = m ? m[1] : "";
  return /[\u0E00-\u0E7Fa-zA-Z0-9]/.test(t) ? "" : t; }       // ตัวแรกเป็นไทย/อังกฤษ/ตัวเลข = ไม่ใช่อีโมจิ
function afParseText(text, ts){
  let lines = String(text || "").replace(/\r/g, "").split("\n");
  const cut = lines.findIndex(l => l.trim() === "ดูรายละเอียดเพิ่มเติม");   // ตัดท้าย "ดูรายละเอียด + ลิงก์" (อยู่ในเว็บแล้ว)
  if(cut >= 0) lines = lines.slice(0, cut);
  while(lines.length){ const t = lines[lines.length-1].trim();
    if(t === "" || /^https?:\/\//.test(t) || /▸\s*https?:\/\//.test(t)) lines.pop(); else break; }  // ตัดบรรทัดลิงก์ท้าย
  const head = (lines.shift() || "").trim();
  const body = lines.join("\n").replace(/^\n+/, "").replace(/\n+$/, "");
  let type = "alarm", kind = "oor";
  if(/^✅/.test(head) || /^📶/.test(head)){ type = "recover"; kind = null; }
  else if(/^📴/.test(head)){ type = "offline"; kind = null; }
  else if(/^🔔|^🔕/.test(head)){ type = "info"; kind = "info"; }
  else if(/🧊/.test(head)) kind = "cold";
  else if(/🔥/.test(head)) kind = "hot";
  else kind = "oor";
  const icon = afLeadEmoji(head) || (kind === "hot" ? "🔥" : kind === "cold" ? "🧊" : type === "offline" ? "📴" : type === "recover" ? "✅" : "⚠️");
  return { icon, type, kind, head, body, ts };
}
function afParseServer(list){
  return (list || []).map((a,i) => { const ts = +a.ts || Date.now(); const e = afParseText(a.text, ts); e.id = "s" + ts + "_" + i; return e; })
                     .filter(e => e.head);
}
// เครื่องนี้ลงทะเบียน FCM แล้วหรือยัง — ถ้าลงแล้ว server ยิง push ให้เอง ไม่ต้องเด้งซ้ำจากหน้าเว็บ
function afHasPush(){ try{ return !!localStorage.getItem("pt_fcm_token"); }catch(e){ return false; } }

// โหมด server: เด้งแจ้งเตือนจาก "ข้อความจริงใน log" เท่านั้น -> สิ่งที่เด้งกับสิ่งที่อยู่ในแชทเป็นข้อความเดียวกันเสมอ
function afNotifyServer(fresh){
  let mx = 0; fresh.forEach(e => { const t = +e.ts || 0; if(t > mx) mx = t; });
  if(!mx) return;
  const first = !AF.fired;                       // ครั้งแรกสุด: ตั้งหมุดเฉย ๆ ไม่เด้งประวัติเดิมย้อนหลัง
  if(!first && AF.seenInit && Date.now() >= AF.armAt && !afHasPush() && afNotifState() === "granted"){
    fresh.filter(e => (+e.ts || 0) > AF.fired)
         .forEach(e => { try{
           const n = new Notification(e.head, { body: e.body || "", tag: "pt-" + e.id, lang: "th" });
           n.onclick = () => { try{ window.focus(); }catch(err){} afGoChat(); try{ n.close(); }catch(err){} };
         }catch(err){} });
  }
  AF.fired = mx; try{ localStorage.setItem(AF_LS.fired, String(mx)); }catch(e){}
}

// state ส่ง alerts มาทุกรอบ -> เอาเข้าแชท (แหล่งจริงเดียว · ไม่ยิงคำขอเพิ่ม)
function afIngest(list){
  if(!afServerMode() || !Array.isArray(list)) return;
  afLoad();
  const fresh = afParseServer(list);
  try{ afNotifyServer(fresh); }catch(e){}
  AF.feed = fresh; afSaveFeed();
  const viewing = (typeof view !== "undefined" && view === "alerts");
  if(!AF.seenInit || viewing) afMarkSeen();        // ครั้งแรก = ประวัติเดิมอ่านแล้ว · กำลังเปิดดู = อ่านทันที
  try{ afBadge(); }catch(e){}
  if(viewing && typeof render === "function") render();
}
// เข้าหน้าแชท: โชว์ตัวโหลดกลางจอ + ดึงค่าสด(รวม log แจ้งเตือน)ทันที
function afRefreshNow(){
  AF.loading = true; AF.toBottom = true;              // เข้าหน้าแชท -> เลื่อนไปข้อความล่าสุด (คงไว้จนโหลดเสร็จ ค่อยปล่อย)
  try{ if(typeof view !== "undefined" && view === "alerts" && typeof render === "function") render(); }catch(e){}
  const done = () => { AF.loading = false;
    try{ if(typeof view !== "undefined" && view === "alerts" && typeof render === "function") render(); }catch(e){}
    AF.toBottom = false; };                           // ปล่อยหลังวาดรอบสุดท้าย -> refresh เบื้องหลังจะไม่ดึงหน้ากลับมาล่างสุดอีก
  try{ if(typeof tickLive === "function"){ const p = tickLive(); if(p && p.finally) p.finally(done); else done(); } else done(); }
  catch(e){ done(); }
}

function afDiff(curr){ const ev = [];
  Object.keys(curr).forEach(code => { const c = curr[code], p = AF.prev[code], pk = p ? p.key : "ok";
    let ch = c.key !== pk; if(!ch && c.key === "alarm" && p && p.kind !== c.kind) ch = true; if(!ch) return;
    if(c.key === "alarm" || c.key === "offline") ev.push(afEv(c, pk));
    else if(c.key === "ok" && (pk === "alarm" || pk === "offline")) ev.push(afEv(c, pk)); });
  return ev; }

function afScan(){
  if(typeof FRIDGES === "undefined") return;
  afLoad();
  const curr = afStatusAll(), codes = Object.keys(curr), server = afServerMode();
  if(codes.length){                 // มีตู้ที่จับคู่+มีสัญญาณแล้ว (ไม่งั้นยังไม่เริ่มนับ)
    if(!AF.booted && !Object.keys(AF.prev).length){
      // ครั้งแรกสุด (ไม่มีประวัติ): ลงภาพรวมเงียบ ๆ ไม่เด้งย้อนหลัง (เฉพาะโหมดเดิมที่แชทประกอบเอง)
      if(!server){
        const bad = codes.filter(c => curr[c].key !== "ok");
        afPush([{ sys:true, line:"เริ่มเฝ้าระวัง · " + codes.length + " ตู้" + (bad.length ? " · ผิดปกติ " + bad.length : " · ปกติทั้งหมด") }]
          .concat(bad.map(c => afEv(curr[c], "ok"))));
      }
    } else {
      const ev = afDiff(curr);        // เทียบการเปลี่ยนสถานะจากค่าสด
      // โหมด server: ไม่เด้งจากค่าสด — เกณฑ์หน้าเว็บ (ONLINE_MS) หลวมกว่า server (SILENT_MIN) จะได้ "เตือนแต่ไม่มีข้อความในแชท"
      if(ev.length && !server){
        afPush(ev);
        if(Date.now() >= AF.armAt) ev.forEach(afFire);
      }
    }
    AF.booted = true; AF.prev = curr; afSavePrev();
  }
  afBadge();                          // โหมด server: ฟีดมาจาก setState -> afIngest (ไม่ต้องยิงเพิ่มตรงนี้)
  if(typeof view !== "undefined" && view === "alerts" && typeof render === "function") render();
}

// ---- แจ้งเตือนเบราว์เซอร์ (ทำงานขณะแท็บเปิดอยู่) ----
function afNotifState(){ return ("Notification" in window) ? Notification.permission : "unsupported"; }
async function afNotifEnable(){ if(!("Notification" in window)) return "unsupported";
  try{ return await Notification.requestPermission(); }catch(e){ return Notification.permission; } }
function afGoChat(){                      // สลับไปหน้าแชท (ใช้ร่วมกับ service worker ตอนกดแจ้งเตือน)
  if(typeof view !== "undefined") view = "alerts";
  try{ setActiveNav(); }catch(e){}
  try{ render(); }catch(e){}
  try{ afRefreshNow(); }catch(e){} }

function afFire(e){ if(afNotifState() !== "granted") return;
  const title = (e.icon ? e.icon + " " : "") + (e.name || e.title || "PharmTemp");
  const body = e.ns || e.line || e.head || "";
  try{
    const n = new Notification(title, { body, tag: "pt-" + (e.name || e.title || "x"), renotify: true, lang: "th" });
    n.onclick = () => { try{ window.focus(); }catch(err){} afGoChat(); try{ n.close(); }catch(err){} };
  }catch(err){} }

// ---- แถบล่าง (badge จำนวนตู้ผิดปกติ) ----
function afAbnormalCount(){ let n = 0; const c = AF.prev || {}; Object.keys(c).forEach(k => { if(c[k].key !== "ok") n++; }); return n; }
function afBadge(){ const b = document.getElementById("bnbadge"); if(!b) return;
  if(typeof view !== "undefined" && view === "alerts") afMarkSeen();     // กำลังดูหน้าแชท = อ่านแล้ว -> badge เคลียร์
  const n = afUnread(); b.textContent = n ? (n > 9 ? "9+" : String(n)) : ""; b.style.display = n ? "" : "none"; }
function setActiveNav(){ document.querySelectorAll(".bn").forEach(b => b.classList.toggle("on", b.dataset.v === (typeof view !== "undefined" ? view : "list"))); afBadge(); }

// ---- ส่วนแสดงฟีด (render() เรียกเมื่อ view === 'alerts') ----
function af2(n){ return (n < 10 ? "0" : "") + n; }
function afHM(ms){ const d = new Date(ms); return af2(d.getHours()) + ":" + af2(d.getMinutes()); }
function afDayKey(ms){ const d = new Date(ms); return d.getFullYear() + "-" + (d.getMonth()+1) + "-" + d.getDate(); }
function afDayLabel(ms){ const d = new Date(ms);
  if(afDayKey(ms) === afDayKey(Date.now())) return "วันนี้";
  if(afDayKey(ms) === afDayKey(Date.now() - 86400000)) return "เมื่อวาน";
  return d.getDate() + " " + THM[d.getMonth()]; }
function afBubble(e){ const cls = e.type === "recover" ? "ok" : (e.type === "offline" ? "off" : (e.kind || "oor"));
  const head = e.head || e.title || e.name || "แจ้งเตือน";                 // รองรับรายการรูปแบบเก่า (title/line/sub)
  const body = e.body || [e.line, e.sub].filter(Boolean).join("\n");
  return '<div class="af-msg ' + cls + '"><div class="af-ava">' + (e.icon || "🔔") + '</div><div class="af-bub">' +
    '<div class="af-h">' + esc(head) + '</div>' +
    (body ? '<div class="af-b">' + esc(body) + '</div>' : '') +
    '<div class="af-tm">' + afHM(e.ts) + '</div></div></div>'; }

function afSection(){
  afLoad();
  const perm = afNotifState(), n = afAbnormalCount();
  const enableChip = perm === "granted" ? "" :
    '<button class="af-enable" id="afenable" type="button">🔔 ' +
    (perm === "denied" ? "แจ้งเตือนถูกบล็อก — เปิดที่ตั้งค่าเบราว์เซอร์" : "เปิดแจ้งเตือนบนเครื่องนี้") + '</button>';
  const head = '<div class="af-head"><div class="af-ttl">แจ้งเตือน<span class="af-sub">' +
    (n ? n + " ตู้ผิดปกติตอนนี้" : "ทุกตู้ปกติ") + '</span></div>' +
    (AF.feed.length && !afServerMode() ? '<button class="af-clear" id="afclear" type="button">ล้างประวัติ</button>' : '') + '</div>';
  let body;
  if(!AF.feed.length) body = AF.loading ? '' :
    '<div class="af-empty"><div class="af-eico">🔔</div>ยังไม่มีแจ้งเตือน' +
    '<small>เมื่อมีตู้หลุดช่วง หรือขาดการติดต่อ ข้อความจะขึ้นที่นี่</small></div>';
  else { let h = "", lastDay = "";
    AF.feed.forEach(e => { const dk = afDayKey(e.ts); if(dk !== lastDay){ h += '<div class="af-day"><span>' + afDayLabel(e.ts) + '</span></div>'; lastDay = dk; }
      h += e.sys ? '<div class="af-sys">' + esc(e.line) + '</div>' : afBubble(e); });
    body = '<div class="af-feed" id="affeed">' + h + '</div>'; }
  const load = AF.loading ? '<div class="af-load"><div class="af-spin"></div>กำลังโหลด…</div>' : '';
  return '<div class="af-wrap">' + head + enableChip + body + load + '</div>';
}

// ผูกปุ่มในหน้าแจ้งเตือน (render() เรียกหลังวาด)
function afWire(){
  const en = document.getElementById("afenable");
  if(en) en.onclick = async () => {
    if(typeof fcmReady === "function" && fcmReady()){
      const r = await fcmEnable();
      if(r.ok) afFire({ icon:"🔔", name:"เปิดแจ้งเตือนมือถือแล้ว", ns:"จะเด้งแม้ปิดแอพ" });
      else if(r.why === "denied") alert("เบราว์เซอร์บล็อกการแจ้งเตือนไว้ — เปิดที่ตั้งค่าเว็บไซต์");
      render(); return;
    }
    const p = await afNotifEnable();
    if(p === "granted") afFire({ icon:"🔔", type:"info", title:"เปิดแจ้งเตือนแล้ว", line:"จะเด้งเมื่อมีตู้ผิดปกติ (ขณะเปิดเว็บ)", sub:"" });
    render(); };
  const cl = document.getElementById("afclear");
  if(cl) cl.onclick = () => confirmDialog("ล้างประวัติแจ้งเตือน", "ลบข้อความแจ้งเตือนทั้งหมดในเครื่องนี้?",
    () => { AF.feed = []; afSaveFeed(); render(); }, "ล้าง", "danger");
  const f = document.getElementById("affeed");                                       // เลื่อนไปข้อความล่าสุด (เฉพาะตอนเพิ่งเข้าหน้า)
  if(f && AF.toBottom){ f.scrollTop = f.scrollHeight;                                 // เผื่อ feed เป็นตัวเลื่อนเอง
    try{ window.scrollTo(0, document.documentElement.scrollHeight); }catch(e){ try{ window.scrollTo(0, document.body.scrollHeight); }catch(e2){} } }  // ฟีดอยู่ใน flow ปกติ -> หน้าเลื่อนทั้งหน้า
}
