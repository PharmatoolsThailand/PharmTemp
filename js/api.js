/* api.js — ชั้นข้อมูลเดียวที่คุยกับ Google Sheet (Apps Script Web App)
   UI เรียกผ่าน API.* / PTSYNC.* เท่านั้น — ถ้าเปลี่ยน backend ในอนาคต แก้ไฟล์นี้ไฟล์เดียว
   Apps Script ส่ง CORS (ACAO:*) -> fetch ธรรมดาอ่านได้จากทุก origin รวม file:// (ไม่ใช้ JSONP) */

let PTLIVE = {};                                  // {deviceCode: {t,s1,s2,a}} ค่าปัจจุบันจาก heartbeat

function toNum(v){ const n = parseFloat(v); return isNaN(n) ? null : n; }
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
  s1low: toNum(r.s1low), s1hi: toNum(r.s1hi), s2low: toNum(r.s2low), s2hi: toNum(r.s2hi),
  a1: +r.a1 ? 1 : 0, a2: +r.a2 ? 1 : 0 }; }

// ---- HTTP ----
const PT_exec = () => (ptStr("pt_exec").trim() || PT_DEFAULT_EXEC);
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
  const body = "action=set&key=" + encodeURIComponent(key) + "&value=" + encodeURIComponent(val); let e;
  for(let i = 0; i < 3; i++){ const w = withTimeout();
    try{ const r = await fetch(base, { method:"POST", signal:w.signal,
           headers:{ "Content-Type":"application/x-www-form-urlencoded" }, body });
         w.done(); const o = okJson(await r.text()); if(o.ok) return true; throw new Error(o.error||"set-fail"); }
    catch(err){ w.done(); e = err; await new Promise(r => setTimeout(r, 600*(i+1))); } }
  throw e;
}

// ---- อ่านอุณหภูมิจริง ----
const API = {
  // state: ค่าตั้งที่แชร์ + ค่าปัจจุบันของทุกเครื่อง (ครั้งเดียวได้ทั้งหมด)
  async state(){ const st = await req("action=state"); if(!st || st.ok === false) throw new Error("state-fail"); return st; },
  // data: readings 24 ชม. ของเครื่องหนึ่ง
  async day(code){ if(!code) return []; const r = await req("action=data&device=" + encodeURIComponent(code) + "&n=" + DAY_N);
    return (r.rows || []).map(mapRow).filter(x => x.ts != null).sort((a,b) => a.ts - b.ts); },
  // report: readings ทั้งเดือน
  async month(code, ym){ if(!code) return []; const r = await req("action=report&device=" + encodeURIComponent(code) + "&ym=" + ym);
    return (r.rows || []).map(mapRow).filter(x => x.ts != null); },
};

// เอาค่าปัจจุบันจาก PTLIVE ใส่แต่ละตู้ (ตาม device code ที่จับคู่)
function applyLive(){
  FRIDGES.forEach(d => { const v = d.id ? PTLIVE[d.id] : null;
    d.live = v ? { s1: sensorVal(v.s1), s2: sensorVal(v.s2), t: v.t, a: v.a } : null; });
}
// โหลด readings 24 ชม. ของทุกตู้ที่จับคู่แล้ว (parallel, แคชใน d.day) แล้ว re-render
async function loadDays(){
  const list = uniquePairedCodes(); if(!list.length) return;
  const byCode = {};
  await Promise.all(list.map(async code => { try{ byCode[code] = await API.day(code); }catch(e){ byCode[code] = d_keep(code); } }));
  FRIDGES.forEach(d => { if(d.id && byCode[d.id]) d.day = byCode[d.id]; });
  saveDayCache(); try{ render(); }catch(e){}
}
function d_keep(code){ const f = FRIDGES.find(x => x.id === code); return (f && f.day) || null; }

// ---- แคชค่าจริงใน localStorage → เปิดเว็บครั้งต่อไปเห็นทันที ไม่ต้องรอเน็ต ----
function uniquePairedCodes(){ const c = {}; FRIDGES.forEach(d => { if(d.id) c[d.id] = 1; }); return Object.keys(c); }
function saveLiveCache(){ try{ localStorage.setItem("pt_live_cache", JSON.stringify({ live: PTLIVE, t: Date.now() })); }catch(e){} }
function saveDayCache(){ try{ const o = {}; FRIDGES.forEach(d => { if(d.id && d.day) o[d.id] = d.day; }); localStorage.setItem("pt_day_cache", JSON.stringify(o)); }catch(e){} }
function restoreCache(){
  try{ const lc = JSON.parse(localStorage.getItem("pt_live_cache")); if(lc && lc.live) PTLIVE = lc.live; }catch(e){}
  try{ const dc = JSON.parse(localStorage.getItem("pt_day_cache")) || {}; FRIDGES.forEach(d => { if(d.id && dc[d.id] && !d.day) d.day = dc[d.id]; }); }catch(e){}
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
  const qGet = () => { try{ return JSON.parse(localStorage.getItem("pt_wq")) || {}; }catch(e){ return {}; } };
  const qSet = o => { try{ Object.keys(o).length ? localStorage.setItem("pt_wq", JSON.stringify(o)) : localStorage.removeItem("pt_wq"); }catch(e){} };
  async function flush(){ const q = qGet(); if(!Object.keys(q).length || !exec()) return;
    for(const which of Object.keys(q)){ try{ await writeKey(which, bundle(which)); delete q[which]; qSet(q); }catch(e){ return; } } }
  const timers = {};
  function push(which){ if(!exec()) return;
    clearTimeout(timers[which]); timers[which] = setTimeout(async () => {
      setStatus("กำลังซิงก์…","busy");
      try{ await writeKey(which, bundle(which)); const q = qGet(); delete q[which]; qSet(q); setStatus("ซิงก์แล้ว " + now().slice(0,5),"ok"); }
      catch(e){ const q = qGet(); q[which] = 1; qSet(q); setStatus("ออฟไลน์ · จะซิงก์ให้เมื่อกลับมา","off"); }
    }, 1200);
  }
  let hydrateTries = 0;
  async function hydrate(){
    if(!exec()){ setStatus("","off"); return; }
    setStatus(hydrateTries ? "กำลังลองใหม่…" : "กำลังโหลด…","busy");
    // เริ่มดึง 24 ชม. ของตู้ที่จับคู่ไว้ (จาก config ในแคช) "พร้อมกับ" state เลย — ขนาน ลด round-trip
    const pre = {}; uniquePairedCodes().forEach(c => { pre[c] = API.day(c).catch(() => null); });
    try{
      await flush();                                 // push ค่าที่ค้างก่อน
      const st = await API.state();
      const app = st.app || {};
      if(app.config != null) applyBundle("config", app.config);     // key หาย -> คงของเดิม (โหลดพลาด≠ว่าง)
      if(app.layout != null) applyBundle("layout", app.layout);
      if(app.notes  != null) applyBundle("notes",  app.notes);
      PTLIVE = st.live || {}; saveLiveCache();
      loadCfg(); buildGroups(); applyLive();
      view = ptStr("pt_view") || view; render();
      setStatus("ซิงก์แล้ว " + now().slice(0,5),"ok");
      hydrateTries = 0;
      // ผูกผล 24 ชม. ที่ยิงไว้ (ถ้า config เปลี่ยน device ที่ยังไม่ prefetch ค่อยดึงใหม่)
      await Promise.all(uniquePairedCodes().map(async c => {
        let rows = pre[c] ? await pre[c] : null;
        if(rows == null){ try{ rows = await API.day(c); }catch(e){ rows = null; } }
        if(rows) FRIDGES.forEach(d => { if(d.id === c) d.day = rows; });
      }));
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
    try{ const st = await API.state(); PTLIVE = st.live || {}; saveLiveCache(); applyLive(); render();
      await loadDays(); setStatus("อัปเดตแล้ว " + now().slice(0,5),"ok"); }
    catch(e){ setStatus("รีเฟรชไม่สำเร็จ","off"); }
  }
  const test = () => req("action=state", 2);
  return { push, hydrate, flush, refresh, test, exec };
})();
