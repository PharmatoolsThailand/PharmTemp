/* api.js — คุยกับ Google Sheet (Apps Script Web App) อ่านอย่างเดียว
   action=state คืน {live:{code:{s1,s2,avg,a,r,t}}, devices:{code:{lo,hi}}, caps, now}
   Apps Script ส่ง CORS (ACAO:*) → fetch อ่านได้ทุก origin รวม file:// */

// เฟิร์มแวร์ส่ง 0 เมื่อหัววัดอ่านไม่ได้ → ถือเป็น "ไม่มีค่า" (null) ไม่ใช่ 0°C
function sensorVal(v){ const n = parseFloat(v); return (isNaN(n) || n === 0) ? null : n; }

async function fetchState(){
  const base = execUrl();
  const url = base + (base.indexOf("?") < 0 ? "?" : "&") + "action=state";
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 25000);
  try{
    const r = await fetch(url, { method:"GET", signal:c.signal });
    const txt = await r.text();
    if(!txt || txt[0] === "<") throw new Error("html");
    const o = JSON.parse(txt);
    if(!o || o.ok === false) throw new Error("state-fail");
    return o;
  } finally { clearTimeout(t); }
}
