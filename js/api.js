/* api.js — ชั้นข้อมูลเดียวที่คุยกับ Google Sheet (Apps Script Web App)
   UI เรียกผ่าน API.* / PTSYNC.* เท่านั้น — ถ้าเปลี่ยน backend ในอนาคต แก้ไฟล์นี้ไฟล์เดียว
   Apps Script ส่ง CORS (ACAO:*) -> fetch ธรรมดาอ่านได้จากทุก origin รวม file:// (ไม่ใช้ JSONP) */

let PTLIVE = {};                                  // {deviceCode: {t,s1,s2,a,avg}} ค่าปัจจุบันจาก heartbeat (a = ระดับเตือน 0/1/2)
let PTDEV  = {};                                  // {deviceCode: {lo,hi,intv_min,...}} ค่าตั้งที่ "เครื่องใช้อยู่จริง" (ชีต Devices)
let PTPEND = {};                                  // {deviceCode: [คำสั่ง]} คำสั่งที่ยังรอเครื่องมารับ
let PTNOTIFY = null;                              // ค่าตั้งการแจ้งเตือน {line,lineUntil,push,pushUntil,short,mute} (null = ยังไม่เคยตั้ง = เปิดทั้ง 2 ช่อง/แบบเต็ม)
let PTCAPS = [];                                  // ความสามารถของ Apps Script ที่ deploy อยู่ (รุ่นเก่า = [] -> ปุ่มที่ต้องใช้รุ่นใหม่ถูกปิด)
let PTNET  = {};                                  // {deviceCode: [{from,to,c,th,dt,late,lost,n}]} ประวัติเน็ตหลุด 3 วัน (NetLog) · ไม่มี key = ยังโหลดไม่ได้ ≠ ไม่เคยหลุด
// ผลจาก action=state ครั้งเดียว -> ค่าสด + ค่าตั้งของเครื่อง + คำสั่งค้าง (Apps Script รุ่นเก่าไม่มี devices/pend = คงของเดิม)
function setState(st){ PTLIVE = st.live || {}; if(st.devices) PTDEV = st.devices; PTPEND = st.pend || {};
  PTCAPS = st.caps || [];
  if(st.notify) PTNOTIFY = st.notify;                                           // Apps Script รุ่นใหม่ส่งมาแยกทุกครั้ง
  else if(st.app && st.app.notify != null){ try{ PTNOTIFY = JSON.parse(st.app.notify); }catch(e){} }
  if(st.alerts && typeof afIngest === "function") afIngest(st.alerts);          // แชทรีเฟรชจาก log จริง (ติดมากับ state)
  saveLiveCache(); }
const ptCan = f => PTCAPS.indexOf(f) >= 0;          // Apps Script ที่ deploy อยู่รองรับฟีเจอร์นี้ไหม (รุ่นเก่า = ไม่ -> ใช้วิธีเดิม)
// รหัสสั่งงาน (CMD_KEY) ที่ใส่ไว้ใน ⚙ ของเบราว์เซอร์นี้ — ทุกการแก้ (ผัง · ชื่อตู้ · จับคู่ · หมายเหตุ · คำสั่ง · LINE) ต้องมี
const ptKey = () => ptStr("pt_cmdkey").trim() || PT_DEFAULT_CMDKEY;
const ptCanEdit = () => !!ptKey();
const AUTH_ERR = { DENIED: "รหัสสั่งงานไม่ถูกต้อง — แก้ได้ใน ⚙ ตั้งค่าระบบ", NO_CMD_KEY: "ชีตยังไม่ได้ตั้งรหัสสั่งงาน — รัน setupTriggers ใน Apps Script" };

// ค่าเซนเซอร์: เฟิร์มแวร์ส่ง 0 เมื่อ "หัววัดอ่านไม่ได้" → ถือเป็น "ไม่มีค่า" (null) ไม่ใช่ 0°C
// (ตู้เย็นวัคซีนช่วง 2–8°C ไม่มีทางอ่านได้ 0.00 เป๊ะ — 0 = ไม่มีหัววัด/อ่านพลาด)
function sensorVal(v){ const n = parseFloat(v); return (isNaN(n) || n === 0) ? null : n; }

// สร้าง timestamp จาก date+time ของ reading — รองรับทั้งรูปแบบสะอาด (หลัง redeploy)
// และรูปแบบเก่าที่ Sheets serialize เป็น Date (ย้อน +7h ของวันที่ และ LMT +6:42:04 ของเวลา)
function readingTs(date, time){
  let Y, Mo, D, H, Mi, S;
  if(/^\d{4}-\d{2}-\d{2}$/.test(date)){ const p = date.split("-"); Y = +p[0]; Mo = +p[1]-1; D = +p[2]; }
  else { const d = new Date(date); if(isNaN(d)) return null;
    const z = new Date(d.getTime() + 7*3600000); Y = z.getUTCFullYear(); Mo = z.getUTCMonth(); D = z.getUTCDate(); }
  if(/^\d{2}:\d{2}:\d{2}/.test(time)){ const p = time.split(":"); H = +p[0]; Mi = +p[1]; S = parseInt(p[2],10)||0; }
  else { const t = new Date(time); if(isNaN(t)) return null;
    const z = new Date(t.getTime() + (6*3600+42*60+4)*1000); H = z.getUTCHours(); Mi = z.getUTCMinutes(); S = z.getUTCSeconds(); }
  const dt = new Date(Y, Mo, D, H, Mi, S); return isNaN(dt) ? null : dt.getTime();
}
function mapRow(r){ return { ts: readingTs(r.date, r.time), date: r.date, time: r.time,
  s1: sensorVal(r.s1), s2: sensorVal(r.s2), avg: sensorVal(r.avg),
  al: (r.al === "" || r.al == null) ? null : +r.al }; }   // range = the device's (Devices sheet), not per row

// ---- HTTP ----
const PT_exec = () => { const s = ptStr("pt_exec").trim(); return (s && PT_OLD_EXEC.indexOf(s) < 0) ? s : PT_DEFAULT_EXEC; };
function withTimeout(ms){ const c = new AbortController(); const t = setTimeout(() => c.abort(), ms || 20000); return { signal: c.signal, done: () => clearTimeout(t) }; }
function okJson(t){ if(!t || t.indexOf("<") === 0) throw new Error("html"); const o = JSON.parse(t); if(!o || typeof o !== "object") throw new Error("badjson"); return o; }
async function req(params, tries){                 // GET -> JSON (มี retry)
  const base = PT_exec(); if(!base) throw new Error("no-url");
  const url = base + (base.indexOf("?") < 0 ? "?" : "&") + params; tries = tries || 3; let e;
  for(let i = 0; i < tries; i++){ const w = withTimeout();
    try{ const r = await fetch(url, { method:"GET", signal:w.signal }); w.done(); return okJson(await r.text()); }
    catch(err){ w.done(); e = err; await new Promise(r => setTimeout(r, 500*(i+1))); } }
  throw e;
}
async function writeKey(key, val){                 // POST -> ยืนยันด้วย JSON reply
  const base = PT_exec(); if(!base) throw new Error("no-url");
  const body = "action=set&key=" + encodeURIComponent(key) + "&value=" + encodeURIComponent(val) + "&ck=" + encodeURIComponent(ptKey()); let e;
  for(let i = 0; i < 3; i++){ const w = withTimeout();
    try{ const r = await fetch(base, { method:"POST", signal:w.signal,
           headers:{ "Content-Type":"application/x-www-form-urlencoded" }, body });
         w.done(); const o = okJson(await r.text()); if(o.ok) return true;
         const er = new Error(o.error||"set-fail"); er.auth = !!AUTH_ERR[o.error]; throw er; }
    catch(err){ w.done(); e = err; if(err.auth) throw err;                       // รหัสผิด/ไม่มี = ลองซ้ำก็ไม่ผ่าน
      await new Promise(r => setTimeout(r, 600*(i+1))); } }
  throw e;
}

// ---- อ่านอุณหภูมิจริง ----
const API = {
  // state: ค่าตั้งที่แชร์ + ค่าปัจจุบันของทุกเครื่อง (ครั้งเดียวได้ทั้งหมด)
  //   lite = รีเฟรชตามรอบ: ไม่เอาผัง/หมายเหตุ/ค่าตั้ง (ใช้แค่ตอนเปิดเว็บ) -> Apps Script ไม่ต้องอ่านแท็บ AppState
  async state(lite){ const st = await req("action=state" + (lite && ptCan("lite") ? "&lite=1" : ""));
    if(!st || st.ok === false) throw new Error("state-fail"); return st; },
  // days: 24 ชม. ของ "หลายตู้ในคำขอเดียว" (เดิมยิงตู้ละ 1 คำขอ -> 20 ตู้ = 20 คำขอทุก 5 นาที) · Apps Script เก็บผลไว้ 5 นาที
  async days(codes){ const list = (codes || []).filter(Boolean); if(!list.length) return {};
    list.forEach(c => { DAYS_R[c] = Math.max(DAYS_R[c] || 0, +((PTLIVE[c] || {}).r) || 0); });   // แถวใหม่ที่ชีตรู้ ณ ตอนขอ
    const r = await req("action=days&devs=" + list.map(encodeURIComponent).join(","));
    if(!r.ok) throw new Error(r.error || "days-fail");
    const o = {}; list.forEach(c => { o[c] = ((r.days || {})[c] || []).map(mapRow).filter(x => x.ts != null).sort((a,b) => a.ts - b.ts); });
    if(r.net) list.forEach(c => { if(Array.isArray(r.net[c])) PTNET[c] = r.net[c]; });   // ประวัติเน็ตหลุดมากับคำขอเดียวกัน
    return o; },
  // data: readings 24 ชม. ของเครื่องหนึ่ง (Apps Script รุ่นใหม่: ผ่าน days ซึ่งมีแคช)
  async day(code){ if(!code) return [];
    if(ptCan("days")) return (await API.days([code]))[code] || [];
    const r = await req("action=data&device=" + encodeURIComponent(code) + "&n=" + DAY_N);
    return (r.rows || []).map(mapRow).filter(x => x.ts != null).sort((a,b) => a.ts - b.ts); },
  // report: readings ทั้งเดือน
  async month(code, ym){ if(!code) return []; const r = await req("action=report&device=" + encodeURIComponent(code) + "&ym=" + ym);
    return (r.rows || []).map(mapRow).filter(x => x.ts != null); },
  // cmd: เข้าคิวคำสั่งให้เครื่อง (อ่านคำตอบได้ -> รู้ทันทีถ้าถูกปฏิเสธ เช่น Apps Script รุ่นเก่า / รหัสผิด)
  async cmd(code, cmd, params){
    let q = "action=cmd&device=" + encodeURIComponent(code) + "&cmd=" + encodeURIComponent(cmd);
    Object.keys(params || {}).forEach(k => { q += "&" + k + "=" + encodeURIComponent(params[k]); });
    const key = ptKey(); if(key) q += "&key=" + encodeURIComponent(key);
    const r = await req(q, 2); if(!r.ok) throw new Error(r.error || "cmd-fail"); return r; },
  // auth: รหัสที่พิมพ์ถูกไหม -> "" ถูก · "DENIED" · "NO_CMD_KEY" · null = Apps Script รุ่นเก่า (ตรวจไม่ได้)
  async auth(k){ const r = await req("action=auth&ck=" + encodeURIComponent(k || ""), 2); return (r && r.ok && typeof r.auth === "string") ? r.auth : null; },
  // notify: บันทึกค่าตั้งการแจ้งเตือน LINE (ใช้รหัสสั่งงานเดียวกับคำสั่งเครื่อง) -> คืนค่าที่ server เก็บจริง
  //   ส่งซ้ำได้ปลอดภัย: ค่าเดิมซ้ำ = server ไม่ประกาศใน LINE ซ้ำ
  async notify(obj){
    let q = "action=notify&value=" + encodeURIComponent(JSON.stringify(obj));
    const key = ptKey(); if(key) q += "&key=" + encodeURIComponent(key);
    const r = await req(q, 2); if(!r.ok) throw new Error(r.error || "notify-fail"); return r; },
};

// เอาค่าปัจจุบันจาก PTLIVE ใส่แต่ละตู้ (ตาม device code ที่จับคู่)
function applyLive(){
  FRIDGES.forEach(d => { const v = d.id ? PTLIVE[d.id] : null;
    d.live = v ? { s1: sensorVal(v.s1), s2: sensorVal(v.s2), t: v.t, a: v.a } : null; });
  try{ if(typeof afScan === "function") afScan(); }catch(e){}   // ตรวจการเปลี่ยนสถานะ -> ฟีด + แจ้งเตือนเบราว์เซอร์
}
// 24 ชม. ของทุกตู้ = "สำเนาเดียว" (d.day) ที่การ์ด · กราฟ · ต่ำสุด/สูงสุด · ป๊อปอัป · แท็บการเชื่อมต่อ ใช้ร่วมกัน
let DAYS_AT = 0, DAYS_TRY = 0;                    // ได้ครบล่าสุดเมื่อไร / ลองดึงล่าสุดเมื่อไร (ms)
let DAYS_R = {};                                  // {deviceCode: live.r ตอนขอ 24 ชม. ครั้งล่าสุด} — ชีตบอกเวลาที่แถวล่าสุดเข้า (r)
// มีแถว/ประวัติใหม่เข้าชีตหลังจากที่ดึง 24 ชม. ครั้งล่าสุด -> ดึงใหม่เลย ไม่ต้องรอรอบ 10 นาที
const daysStale = () => uniquePairedCodes().some(c => { const r = +((PTLIVE[c] || {}).r) || 0; return r > (DAYS_R[c] || 0); });
// โหลด readings 24 ชม. ของทุกตู้ที่จับคู่แล้ว (only = เฉพาะบางเครื่อง: ใช้กับ Apps Script รุ่นเก่าที่ต้องยิงตู้ละคำขอ)
async function loadDays(only){
  const list = only || uniquePairedCodes(); if(!list.length) return;
  const full = !only; if(full) DAYS_TRY = Date.now();
  let byCode = {}, got = 0;
  if(ptCan("days")){ try{ byCode = await API.days(list); got = list.length; }catch(e){ list.forEach(c => { byCode[c] = d_keep(c); }); } }   // คำขอเดียวทุกตู้
  else await Promise.all(list.map(async code => { try{ byCode[code] = await API.day(code); got++; }catch(e){ byCode[code] = d_keep(code); } }));
  if(full && got) DAYS_AT = Date.now();
  FRIDGES.forEach(d => { if(d.id && byCode[d.id]) d.day = byCode[d.id]; });
  saveDayCache(); try{ render(); }catch(e){}
  try{ if(typeof DETAIL !== "undefined" && DETAIL) refreshDetail(); }catch(e){}   // ป๊อปอัปที่เปิดอยู่วาดใหม่จากสำเนาเดียวกัน
}
function d_keep(code){ const f = FRIDGES.find(x => x.id === code); return (f && f.day) || null; }

// ---- แคชค่าจริงใน localStorage → เปิดเว็บครั้งต่อไปเห็นทันที ไม่ต้องรอเน็ต ----
function uniquePairedCodes(){ const c = {}; FRIDGES.forEach(d => { if(d.id) c[d.id] = 1; }); return Object.keys(c); }
function saveLiveCache(){ try{ localStorage.setItem("pt_live_cache", JSON.stringify({ live: PTLIVE, dev: PTDEV, ntf: PTNOTIFY, caps: PTCAPS, t: Date.now() })); }catch(e){} }
function saveDayCache(){ try{ const o = {}; FRIDGES.forEach(d => { if(d.id && d.day) o[d.id] = d.day; }); localStorage.setItem("pt_day_cache", JSON.stringify(o));
  localStorage.setItem("pt_net_cache", JSON.stringify(PTNET)); }catch(e){} }
function restoreCache(){
  try{ const lc = JSON.parse(localStorage.getItem("pt_live_cache")); if(lc && lc.live) PTLIVE = lc.live; if(lc && lc.dev) PTDEV = lc.dev;
    if(lc && lc.ntf) PTNOTIFY = lc.ntf; if(lc && lc.caps) PTCAPS = lc.caps; }catch(e){}
  try{ const dc = JSON.parse(localStorage.getItem("pt_day_cache")) || {}; FRIDGES.forEach(d => { if(d.id && dc[d.id] && !d.day) d.day = dc[d.id]; }); }catch(e){}
  try{ const nc = JSON.parse(localStorage.getItem("pt_net_cache")); if(nc && typeof nc === "object") PTNET = nc; }catch(e){}
  applyLive();
}

// ===== ซิงก์ค่าตั้งที่แชร์ (แผนผัง / ตั้งค่า / หมายเหตุ) =====
// localStorage = แคชทันใจ · ชีต = แหล่งจริง · โหลดตอนเปิด, push ตอนบันทึก (debounce)
// "โหลดไม่สำเร็จ" ไม่เท่ากับ "ว่าง" — โหลดพลาดจะไม่ล้างค่าในเครื่อง
const PTSYNC = (function(){
  const exec = PT_exec;
  const setStatus = (txt, cls) => { const el = document.getElementById("syncst"); if(!el) return;
    el.textContent = txt; el.className = "syncst " + (cls||""); el.style.display = exec() ? "" : "none"; };
  function bundle(which){
    if(which === "config") return ptStr("pt_cfg") || "";
    if(which === "layout"){ const maps = {}, rows = {}; for(let i=0;i<60;i++){ const m = localStorage.getItem("pt_map2_g"+i); if(m) maps[i]=m; const r = localStorage.getItem("pt_rows_g"+i); if(r) rows[i]=r; }
      return JSON.stringify({ v: PT_SCHEMA, view: ptStr("pt_view")||"list", maps, rows }); }
    if(which === "notes"){ const o = {}; for(let i=0;i<localStorage.length;i++){ const k = localStorage.key(i); if(k && k.indexOf("pt_nx_")===0){ const v = localStorage.getItem(k); if(v) o[k]=v; } }
      return JSON.stringify({ v: PT_SCHEMA, n: o }); }
    return "";
  }
  function applyBundle(which, raw){ if(raw == null) return; try{
    if(which === "config"){ if(raw) localStorage.setItem("pt_cfg", raw); }
    else if(which === "layout"){ const o = JSON.parse(raw); if(!o) return; if(o.view) localStorage.setItem("pt_view", o.view);
      for(let i=0;i<60;i++){ localStorage.removeItem("pt_map2_g"+i); localStorage.removeItem("pt_rows_g"+i); }
      if(o.maps) Object.keys(o.maps).forEach(i => localStorage.setItem("pt_map2_g"+i, o.maps[i]));
      if(o.rows) Object.keys(o.rows).forEach(i => localStorage.setItem("pt_rows_g"+i, o.rows[i])); }
    else if(which === "notes"){ const o = JSON.parse(raw), n = (o && o.n) || {};
      const del = []; for(let i=0;i<localStorage.length;i++){ const k = localStorage.key(i); if(k && k.indexOf("pt_nx_")===0) del.push(k); }
      del.forEach(k => localStorage.removeItem(k)); Object.keys(n).forEach(k => localStorage.setItem(k, n[k])); }
  }catch(e){} }
  // ส่งตั้งต้นให้ชีตที่ยังว่าง เฉพาะเมื่อในเครื่องมีของจริง — เบราว์เซอร์ใหม่ที่ว่างเปล่าต้องไม่ส่งค่าว่างขึ้นไปก่อน
  // แล้วเครื่องที่มีข้อมูลโหลดค่าว่างนั้นมาทับของตัวเอง
  function hasLocal(which){ try{ const o = JSON.parse(bundle(which) || "null"); if(!o) return false;
    if(which === "config") return (o.fr || []).length > 0;
    if(which === "layout") return Object.keys(o.maps).length + Object.keys(o.rows).length > 0;
    return Object.keys(o.n).length > 0; }catch(e){ return false; } }
  const qGet = () => { try{ return JSON.parse(localStorage.getItem("pt_wq")) || {}; }catch(e){ return {}; } };
  const qSet = o => { try{ Object.keys(o).length ? localStorage.setItem("pt_wq", JSON.stringify(o)) : localStorage.removeItem("pt_wq"); }catch(e){} };
  // รหัสผิด/ไม่มี -> ทิ้งจากคิว (ส่งซ้ำก็ไม่ผ่าน · เปิดเว็บครั้งหน้าค่าจากชีตทับคืน)
  async function flush(){ const q = qGet(); if(!Object.keys(q).length || !exec()) return;
    for(const which of Object.keys(q)){ try{ await writeKey(which, bundle(which)); delete q[which]; qSet(q); }
      catch(e){ if(!e.auth) return; delete q[which]; qSet(q); setStatus(AUTH_ERR[e.message] + " · ไม่ได้บันทึกขึ้นชีต","off"); } } }
  const timers = {};
  // ไม่มีรหัส = ไม่ส่ง (เช่น สลับมุมมองรายการ/ผัง -> มีผลแค่เบราว์เซอร์นี้)
  function push(which){ if(!exec() || !ptCanEdit()) return;
    clearTimeout(timers[which]); timers[which] = setTimeout(async () => {
      setStatus("กำลังซิงก์…","busy");
      try{ await writeKey(which, bundle(which)); const q = qGet(); delete q[which]; qSet(q); setStatus("ซิงก์แล้ว " + now().slice(0,5),"ok"); }
      catch(e){ if(e.auth){ setStatus(AUTH_ERR[e.message] + " · ไม่ได้บันทึกขึ้นชีต","off"); return; }
        const q = qGet(); q[which] = 1; qSet(q); setStatus("ออฟไลน์ · จะซิงก์ให้เมื่อกลับมา","off"); }
    }, 1200);
  }
  let hydrateTries = 0;
  async function hydrate(){
    if(!exec()){ setStatus("","off"); return; }
    setStatus(hydrateTries ? "กำลังลองใหม่…" : "กำลังโหลด…","busy");
    // เริ่มดึง 24 ชม. ของตู้ที่จับคู่ไว้ (จาก config ในแคช) "พร้อมกับ" state เลย — ขนาน ลด round-trip
    // (Apps Script รุ่นใหม่ที่เคยเห็นแล้ว -> ทุกตู้ในคำขอเดียว · ยังไม่รู้/รุ่นเก่า -> ตู้ละคำขอแบบเดิม
    //  ห้ามยิง days ไปที่รุ่นเก่า: รุ่นเก่าตีความ action ที่ไม่รู้จักเป็นการบันทึกแถว)
    const pre = {}, codes0 = uniquePairedCodes(); DAYS_TRY = Date.now();
    if(ptCan("days") && codes0.length){ const all = API.days(codes0).catch(() => null); codes0.forEach(c => { pre[c] = all.then(o => o ? o[c] : null); }); }
    else codes0.forEach(c => { pre[c] = API.day(c).catch(() => null); });
    try{
      await flush();                                 // push ค่าที่ค้างก่อน
      const st = await API.state();
      const app = st.app || {};
      if(app.config != null) applyBundle("config", app.config);     // key หาย -> คงของเดิม (โหลดพลาด≠ว่าง)
      if(app.layout != null) applyBundle("layout", app.layout);
      if(app.notes  != null) applyBundle("notes",  app.notes);
      // ชีตใหม่ยังไม่มีชื่อตู้ / ผัง / หมายเหตุ (เช่น เพิ่งย้ายชีต) -> เบราว์เซอร์ที่มีรหัสส่งของในเครื่องขึ้นไปตั้งต้น
      if(ptCanEdit()) ["config","layout","notes"].forEach(w => { if(app[w] == null && hasLocal(w)) push(w); });
      setState(st);
      loadCfg(); buildGroups(); applyLive();
      if(view !== "alerts") view = ptStr("pt_view") || view;   // อยู่หน้าแชทอยู่ -> ซิงก์อย่าเตะออก
      render();
      setStatus("ซิงก์แล้ว " + now().slice(0,5),"ok");
      hydrateTries = 0;
      // ผูกผล 24 ชม. ที่ยิงไว้ (ถ้า config เปลี่ยน device ที่ยังไม่ prefetch ค่อยดึงใหม่)
      await Promise.all(uniquePairedCodes().map(async c => {
        let rows = pre[c] ? await pre[c] : null;
        if(rows == null){ try{ rows = await API.day(c); }catch(e){ rows = null; } }
        if(rows) FRIDGES.forEach(d => { if(d.id === c) d.day = rows; });
      }));
      DAYS_AT = DAYS_TRY = Date.now();
      saveDayCache(); render();
    }catch(e){
      // โหลดพลาด: ไม่ล้างค่า (ยังโชว์แคชล่าสุด) + ลองใหม่อัตโนมัติเร็ว ๆ 2/4/6/8 วิ
      if(hydrateTries < 4){ hydrateTries++; setStatus("เชื่อมชีตไม่ได้ · ใช้ข้อมูลล่าสุดในเครื่อง · กำลังลองใหม่…","off"); setTimeout(hydrate, 2000 * hydrateTries); }
      else setStatus("เชื่อมชีตไม่ได้ · ใช้ข้อมูลล่าสุดในเครื่อง","off");
    }
  }
  // รีเฟรช: ดึงค่าปัจจุบัน + 24 ชม. ใหม่ (ไม่แตะค่าตั้ง)
  async function refresh(){
    if(!exec()) return;
    setStatus("กำลังรีเฟรช…","busy");
    try{ const st = await API.state(true); setState(st); applyLive(); render();
      await loadDays(); setStatus("อัปเดตแล้ว " + now().slice(0,5),"ok"); }
    catch(e){ setStatus("รีเฟรชไม่สำเร็จ","off"); }
  }
  const test = () => req("action=state", 2);
  return { push, hydrate, flush, refresh, test, exec };
})();
