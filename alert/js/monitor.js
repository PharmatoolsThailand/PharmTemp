/* monitor.js — คำนวณสถานะแต่ละตู้จากค่าสด + ตรวจการเปลี่ยนสถานะ → สร้างรายการแจ้งเตือน
   สถานะ: ok (ปกติ) · alarm (a=2 ยืนยันแล้ว) · offline (ขาดการติดต่อ) — a=1 (หลุดช่วงยังไม่ยืนยัน) ไม่เด้ง เหมือนฝั่ง LINE */

function rangeOf(code){
  const d = AL.devices && AL.devices[code];
  const lo = d && d.lo != null && d.lo !== "" ? +d.lo : LO;
  const hi = d && d.hi != null && d.hi !== "" ? +d.hi : HI;
  return { lo, hi };
}

// คืน {key, kind, temp, at}
// "เห็นล่าสุด" ยึด v.t (เวลาเครื่องรายงาน) เทียบ Date.now() ให้ตรงกับ dashboard — ไม่ใช้ v.r (อัปเดตเป็นรอบ หน่วง)
function statusOf(code, v){
  const t = +v.t || 0;
  if(!t || (Date.now() - t) > ONLINE_MS) return { key:"offline", kind:null, temp:null, at:t };
  const s1 = sensorVal(v.s1), s2 = sensorVal(v.s2);
  let avg = sensorVal(v.avg);
  if(avg == null){ const xs = [s1, s2].filter(x => x != null); avg = xs.length ? xs.reduce((a,b) => a+b, 0)/xs.length : null; }
  if((+v.a || 0) >= 2){
    const { lo, hi } = rangeOf(code);
    let kind = "oor";
    if(avg != null){ if(avg > hi) kind = "hot"; else if(avg < lo) kind = "cold"; }
    return { key:"alarm", kind, temp:avg, at:t };
  }
  return { key:"ok", kind:null, temp:avg, at:t };
}

function statusAll(){
  const out = {};
  Object.keys(AL.live || {}).forEach(code => { out[code] = statusOf(code, AL.live[code]); });
  return out;
}

const KIND_TH   = { hot:"อุณหภูมิสูง", cold:"อุณหภูมิต่ำ", oor:"อุณหภูมิหลุดช่วง" };
const KIND_ICON = { hot:"🔥", cold:"🧊", oor:"⚠️" };

// แปลงสถานะ → ข้อความสำหรับฟีด/แจ้งเตือน
function evText(code, st, prevKey){
  if(st.key === "alarm"){
    const tp = st.temp != null ? st.temp.toFixed(1) + "°C" : "—";
    const { lo, hi } = rangeOf(code);
    return { icon:KIND_ICON[st.kind] || "⚠️", type:"alarm", kind:st.kind,
             title:code, line:(KIND_TH[st.kind] || "ผิดปกติ") + " " + tp, sub:"เกณฑ์ " + lo + "–" + hi + "°C" };
  }
  if(st.key === "offline"){
    return { icon:"📴", type:"offline", kind:null,
             title:code, line:"ขาดการติดต่อ", sub:"ไม่มีสัญญาณเกิน " + (ONLINE_MS/60000) + " นาที" };
  }
  const tp = st.temp != null ? " " + st.temp.toFixed(1) + "°C" : "";
  return { icon:"✅", type:"recover", kind:null,
           title:code, line:(prevKey === "offline" ? "กลับมาออนไลน์" : "กลับสู่ปกติ") + tp, sub:"" };
}

// เทียบสถานะเดิม (AL.prev) กับใหม่ → event ที่ต้องเด้ง
function detectEvents(curr){
  const prev = AL.prev || {};
  const events = [];
  Object.keys(curr).forEach(code => {
    const c = curr[code], p = prev[code];
    const pk = p ? p.key : "ok";                         // เครื่องที่เพิ่งโผล่ = เทียบกับ "ปกติ"
    let changed = c.key !== pk;
    if(!changed && c.key === "alarm" && p && p.kind !== c.kind) changed = true;   // ร้อน↔เย็น ถือว่าเปลี่ยน
    if(!changed) return;
    if(c.key === "alarm" || c.key === "offline") events.push(evText(code, c, pk));
    else if(c.key === "ok" && (pk === "alarm" || pk === "offline")) events.push(evText(code, c, pk));
  });
  return events;
}
