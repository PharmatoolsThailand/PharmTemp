/* ota.js — เฟิร์มแวร์ของแต่ละเครื่อง (ดูอย่างเดียว): รุ่นที่ใช้ + สถานะการอัปเดตล่าสุดที่เครื่องรายงาน
   การอัปเดตทำจาก update.html บนโน้ตบุ๊กที่เก็บเฟิร์มแวร์ (ส่งตรงผ่าน WiFi หรือสาย USB) — เฟิร์มแวร์ไม่อยู่บนเว็บนี้
   สถานะ (live.ota): ready · recv <รุ่น> · boot/verify <รุ่น> · ok <รุ่น> · fail <เหตุ> · back <รุ่น> · expired */

function otaInfo(d){
  const c = devCfg(d), lv = (d.id && PTLIVE[d.id]) || {};
  return { cur: c && c.fw ? String(c.fw) : "", st: String(lv.ota || "") };
}
const OTA_FAIL = { signature: "ไฟล์ไม่ได้เซ็นจากโน้ตบุ๊กที่เก็บเฟิร์มแวร์", cut: "การส่งไฟล์ขาดกลางทาง", size: "ไฟล์ไม่ครบ",
                   check: "ไฟล์เสีย (ตรวจค่าไม่ผ่าน)", file: "ไม่ใช่ไฟล์โปรแกรมของเครื่อง", slot: "เตรียมพื้นที่เขียนไม่ได้",
                   write: "เขียนหน่วยความจำไม่สำเร็จ", request: "คำขอไม่ถูกต้อง", probation: "รุ่นก่อนหน้ายังทดสอบไม่เสร็จ" };
function otaStateTxt(st){
  const [k, v = ""] = st.split(" ");
  if(k === "ready")  return { c: "", t: "เปิดรับไฟล์จากโน้ตบุ๊ก (15 นาที)" };
  if(k === "recv")   return { c: "", t: "กำลังรับไฟล์รุ่น " + v };
  if(k === "boot" || k === "verify") return { c: "", t: "ใช้รุ่น " + v + " แล้ว · กำลังตรวจว่าส่งชีตได้" };
  if(k === "ok")     return { c: "ok", t: "✓ อัปเดตเป็นรุ่น " + v + " สำเร็จ" };
  if(k === "expired") return { c: "", t: "หมดเวลารอไฟล์ — ไม่ได้อัปเดต รุ่นเดิมทำงานปกติ" };
  if(k === "back")   return { c: "bad", t: "⚠ รุ่น " + v + " ไม่ผ่านการตรวจ (ส่งชีตไม่ได้ใน 15 นาที หรือค้าง) — เครื่องกลับไปใช้รุ่นเดิมแล้ว" };
  if(k === "fail")   return { c: "bad", t: "✗ อัปเดตไม่สำเร็จ: " + (OTA_FAIL[v] || v || "ไม่ทราบสาเหตุ") + " — รุ่นเดิมยังทำงานปกติ" };
  return null;
}

// ส่วน "เฟิร์มแวร์" ในแผงควบคุมของป๊อปอัปตู้
function otaBlock(d){
  if(!d.id) return "";
  const o = otaInfo(d), s = o.st ? otaStateTxt(o.st) : null;
  return '<div class="otarow"><div class="ota-l"><span class="ota-k">เฟิร์มแวร์</span><b>' + esc(o.cur || "–") + '</b></div></div>' +
    (s ? '<div class="ota-st ' + s.c + '">' + esc(s.t) + '</div>' : '');
}

// ⚙ ตั้งค่าระบบ: รุ่นของทุกเครื่องที่จับคู่แล้ว (ไล่ดูว่าอัปเดตครบหรือยัง)
function otaAllHtml(){
  const seen = {}, rows = [];
  FRIDGES.forEach(d => { if(d.id && !seen[d.id]){ seen[d.id] = 1; rows.push(d); } });
  if(!rows.length) return '';
  const line = d => { const o = otaInfo(d), s = o.st ? otaStateTxt(o.st) : null;
    return '<tr><td>' + esc(d.id) + '</td><td>' + esc(o.cur || '–') + '</td><td>' + (s ? '<small class="ota-st ' + s.c + '">' + esc(s.t) + '</small>' : '') + '</td></tr>'; };
  return '<div class="ota-all"><table class="settbl ota-tbl"><thead><tr><th>เครื่อง</th><th>รุ่นที่ใช้</th><th>การอัปเดตล่าสุด</th></tr></thead><tbody>' +
    rows.map(line).join('') + '</tbody></table></div>';
}
