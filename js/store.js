/* store.js — โมเดลข้อมูล: จุดติดตั้ง (UNITS), ตู้เย็น (FRIDGES), การจัดกลุ่ม, โหลด/บันทึกค่าตั้ง
   ตู้เย็นไม่มีข้อมูลสุ่มอีกต่อไป — ค่าจริงถูกเติมเข้า d.live / d.day / d.month โดย api.js */

// ตู้ 1 ตัว: uid=รหัสภายใน (คงที่), id=รหัสเครื่องวัดที่จับคู่ (แก้ได้), _u=ดัชนีจุดติดตั้ง
// live = ค่าปัจจุบันจาก heartbeat · day = readings 24 ชม. · month = {ym,rows} แคชรายเดือน
function mk(uid, name, dev, u){
  return { uid, id: dev || "", name, _u: u || 0, live: null, day: null, month: null };
}
let UNITS = [{ name: "คลังยา", sub: "อาคารคลังยา ชั้น 1" }];
const FRIDGES = [];                       // เริ่มว่าง — เติมจากค่าตั้งบนชีต/ในเครื่อง

let groups = [];
function buildGroups(){
  groups = UNITS.map(u => ({ unit: u.name, sub: u.sub, fridges: [] }));
  FRIDGES.forEach(d => { let ui = d._u; if(ui < 0 || ui >= UNITS.length) ui = 0; groups[ui].fridges.push(d); });
}
function newFridge(uid, name, dev, u){ return mk(uid, name || "ตู้เย็นใหม่", dev || "", u || 0); }

function loadCfg(){ try{
  const c = JSON.parse(localStorage.getItem("pt_cfg")); if(!c) return;
  if(Array.isArray(c.units) && c.units.length) UNITS = c.units.map(u => ({ name: u.name||"", sub: u.sub||"" }));
  if(Array.isArray(c.fr)){
    const by = {}; FRIDGES.forEach(d => by[d.uid] = d);
    const next = c.fr.map(o => { let d = by[o.uid] || newFridge(o.uid, o.name, o.dev);
      if(o.name) d.name = o.name; d.id = o.dev || ""; d._u = typeof o.u === "number" ? o.u : 0; return d; });
    FRIDGES.length = 0; FRIDGES.push(...next);
  }
}catch(e){} }

function saveCfg(){ try{
  const fr = FRIDGES.map(d => ({ uid: d.uid, name: d.name, dev: d.id, u: d._u }));
  localStorage.setItem("pt_cfg", JSON.stringify({ units: UNITS, fr }));
}catch(e){} try{ PTSYNC.push("config"); }catch(e){} }

// ---- สรุปค่าของตู้จากข้อมูลจริง ----
// ค่าปัจจุบัน (ล่าสุด): จาก live ถ้ามี, ไม่งั้นจุดท้ายของ day · คืน null เมื่อยังไม่มีข้อมูล
function last(d){
  if(d.live && (d.live.s1 != null || d.live.s2 != null)) return { s1: d.live.s1, s2: d.live.s2, t: d.live.t || null };
  if(d.day && d.day.length){ const r = d.day[d.day.length-1]; return { s1: r.s1, s2: r.s2, t: r.ts || null }; }
  return null;
}
// ค่าตั้งที่เครื่องรายงานล่าสุด (ชีต Devices) — null = เครื่องยังไม่เคยรายงาน (เฟิร์มแวร์รุ่นเก่า)
function devCfg(d){ return (d && d.id && typeof PTDEV !== "undefined" && PTDEV[d.id]) || null; }
function devRange(d){ const c = devCfg(d);
  return (c && c.lo !== "" && c.hi !== "" && c.lo != null && c.hi != null) ? { lo: +c.lo, hi: +c.hi } : { lo: LO, hi: HI }; }

// สถานะของตู้ — ตัดสินจาก "ค่าเฉลี่ย" ของ 2 หัววัด (อยู่ในตู้เดียวกัน) เทียบช่วงที่เครื่องใช้อยู่
//   alarm (แดง)  = เครื่องยืนยันแล้ว: หลุดต่อเนื่องครบเวลาที่ตั้ง หรือเย็นจัดจนเสี่ยงแข็งตัว
//   wait  (ส้ม)  = ค่าเฉลี่ยหลุดอยู่ แต่ยังไม่ครบเวลาเตือน (ส่วนใหญ่กลับเข้าช่วงเองใน ~10 นาที)
// เครื่องรุ่นเก่าที่ยังไม่รายงานระดับการเตือน -> หลุดเมื่อไหร่ถือว่าเตือน (แบบเดิม)
function stat(d){
  const l = last(d); if(!l) return { txt: "ยังไม่มีข้อมูล", alarm: false, nodata: true };
  const vals = [l.s1, l.s2].filter(v => v != null);
  if(!vals.length) return { txt: "ยังไม่มีข้อมูล", alarm: false, nodata: true };
  const avg = vals.reduce((a,b) => a + b, 0) / vals.length, r = devRange(d);
  const out = avg < r.lo || avg > r.hi, dir = avg > r.hi ? "สูงกว่าปกติ" : "ต่ำกว่าปกติ";
  const lv = d.live, fresh = lv && lv.t && (Date.now() - lv.t) < ONLINE_MS;
  if(!devCfg(d)) return out ? { txt: dir, alarm: true } : { txt: "ปกติ", alarm: false };
  const level = fresh ? (+lv.a || 0) : (out ? 1 : 0);
  if(level >= 2) return { txt: out ? dir : "แจ้งเตือนอยู่", alarm: true };
  if(out) return { txt: dir + " · รอยืนยัน", alarm: false, wait: true };
  return { txt: "ปกติ", alarm: false };
}
// ต่ำสุด/สูงสุดใน 24 ชม. จาก day (คืน null เมื่อไม่มี)
function dayMinMax(d){
  if(!d.day || !d.day.length) return { mn: null, mx: null };
  let mn = Infinity, mx = -Infinity;
  d.day.forEach(r => { [r.s1, r.s2].forEach(v => { if(v != null){ if(v < mn) mn = v; if(v > mx) mx = v; } }); });
  return isFinite(mn) ? { mn, mx } : { mn: null, mx: null };
}
