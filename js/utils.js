/* utils.js — ตัวช่วยเล็ก ๆ: จัดรูปเลข/เวลา, escape, ดาวน์โหลดไฟล์, อ่าน/เขียน localStorage, หมายเหตุ */
const pad = n => String(n).padStart(2, "0");
const f1  = v => (v == null ? "–" : v.toFixed(1));
const now = () => { const d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); };
function esc(s){ return (s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
function ptStr(k){ try{ return localStorage.getItem(k) || ""; }catch(e){ return ""; } }

// ระยะเวลา (นาที) -> ข้อความไทย
function fmtDur(m){ m = Math.round(m); if(m < 60) return m + " นาที";
  const h = Math.floor(m/60), mm = m%60; return h + " ชม." + (mm ? " " + mm + " น." : ""); }
function dtLbl(ts){ const x = new Date(ts); return x.getDate() + " " + CMON[x.getMonth()] + " " + pad(x.getHours()) + ":" + pad(x.getMinutes()); }
function hmLbl(ts){ const x = new Date(ts); return pad(x.getHours()) + ":" + pad(x.getMinutes()); }
// "19 พ.ย. 69 · 21:24 น."
function fmtDT(dt){ return dt.getDate() + " " + THM[dt.getMonth()] + " " + (dt.getFullYear()+543)%100
  + " · " + pad(dt.getHours()) + ":" + pad(dt.getMinutes()) + " น."; }

// ดาวน์โหลดไฟล์ (Excel/PDF-print ใช้เส้นทางอื่น)
function dl(content, name, type){ try{
  const b = new Blob([content], {type}), u = URL.createObjectURL(b), a = document.createElement("a");
  a.href = u; a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(u); a.remove(); }, 150);
}catch(e){} }

// ---- หมายเหตุอุณหภูมิ (เก็บต่อ ตู้+เดือน+เวลา) ----
function getNotes(key){ try{ const r = localStorage.getItem(key); if(!r) return {};
  const o = JSON.parse(r); return (o && typeof o === "object") ? o : {}; }catch(e){ return {}; } }
function saveNotes(key, o){ try{ Object.keys(o).length ? localStorage.setItem(key, JSON.stringify(o)) : localStorage.removeItem(key); }catch(e){}
  try{ PTSYNC.push("notes"); }catch(e){} }
function noteSorted(o){ return Object.keys(o).filter(t => o[t] && (""+o[t]).trim()).sort(); }
function noteHtml(o){ return noteSorted(o).map(t => '<span class="nln"><b>' + t.replace(":",".") + ' น.</b>' + esc(o[t]) + '</span>').join(""); }
function noteStr(o){ return noteSorted(o).map(t => t.replace(":",".") + " น. " + o[t]).join(" / "); }
