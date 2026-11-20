/* main.js — จุดเริ่มทำงาน: นาฬิกา, ปุ่มหัวข้อ, โหลดค่าตั้ง, ซิงก์ชีต, รีเฟรชค่าปัจจุบันอัตโนมัติ */

// ปุ่มในหน้าตั้งค่า
document.getElementById("settings").onclick = openSettings;
document.getElementById("setclose").onclick = closeSettings;
document.getElementById("setcancel").onclick = closeSettings;
document.getElementById("setsave").onclick = applySettings;
document.getElementById("setreset").onclick = () => { for(let i=0;i<60;i++) localStorage.removeItem("pt_map2_g"+i); try{ PTSYNC.push("layout"); }catch(e){} render(); closeSettings(); };

// นาฬิกาหัวข้อ
const clockEl = document.getElementById("clock");
setInterval(() => { clockEl.textContent = now(); }, 1000);
clockEl.textContent = now();

// ปุ่มรีเฟรช: ดึงค่าปัจจุบัน + 24 ชม. ใหม่จากชีต
document.getElementById("refresh").onclick = () => PTSYNC.refresh();

// เริ่มทันใจ: ค่าตั้ง + "ค่าจริงล่าสุดที่แคชไว้" (restoreCache) โชว์เลยไม่ต้องรอเน็ต
loadCfg(); buildGroups(); restoreCache(); render();
PTSYNC.hydrate();                                 // แล้วดึงของสดจากชีตทับทันที (auto-retry ถ้าพลาด)

// รีเฟรชค่าปัจจุบัน (live) ทุก 1 นาที — เบา (เรียก state ครั้งเดียว) + แคชไว้
setInterval(async () => { if(!PTSYNC.exec()) return;
  try{ const st = await API.state(); PTLIVE = st.live || {}; saveLiveCache(); applyLive(); render(); }catch(e){} }, 60000);
// ลองส่งค่าที่ค้าง (เขียนออฟไลน์) ทุก 1 นาที
setInterval(() => PTSYNC.flush(), 60000);

// วาดใหม่เมื่อปรับขนาดจอ (ให้ผังปรับขนาดตามความกว้างใหม่)
let _pw = window.innerWidth, _rz;
addEventListener("resize", () => { clearTimeout(_rz); _rz = setTimeout(() => { if(Math.abs(window.innerWidth - _pw) > 8){ _pw = window.innerWidth; render(); } }, 160); });
