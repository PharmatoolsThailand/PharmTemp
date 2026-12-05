/* settings.js — หน้าตั้งค่า: เชื่อม Google Sheet, จัดจุดติดตั้ง, ตั้งชื่อตู้/จัดกลุ่ม/จับคู่เครื่องวัด
   ช่องจับคู่ "เครื่องวัด" แสดงเฉพาะอุปกรณ์ที่ส่งสัญญาณเข้ามาจริง (จาก PTLIVE) ไม่ใช่รายการสมมติ */

function realDevices(){ try{ return Object.keys(PTLIVE || {}).sort(); }catch(e){ return []; } }
function devOnline(code){ try{ const v = (PTLIVE||{})[code]; return !!(v && (Date.now()-v.t < ONLINE_MS)); }catch(e){ return false; } }

let S = null;
function openSettings(){
  S = { units: UNITS.map(u => ({ name:u.name, sub:u.sub })), fr: FRIDGES.map(d => ({ uid:d.uid, name:d.name, dev:d.id, u:d._u })) };
  renderSettings(); document.getElementById("setpop").classList.add("show");
}
function closeSettings(){ document.getElementById("setpop").classList.remove("show"); S = null; }
function renderSettings(){
  const _sc = (document.getElementById("setbody") || {}).scrollTop || 0;
  const uhtml = '<div class="ugrid"><div class="ghd">ชื่อห้องยา / จุด</div><div class="ghd">รายละเอียด (อาคาร / ชั้น)</div><div></div>' +
    S.units.map((u,i) => '<input class="si unm" data-i="' + i + '" data-k="name" value="' + esc(u.name) + '" placeholder="เช่น คลังยา">' +
      '<input class="si usb" data-i="' + i + '" data-k="sub" value="' + esc(u.sub||'') + '" placeholder="เช่น อาคารคลังยา ชั้น 1">' +
      '<button class="ub" data-del="' + i + '" type="button" title="ลบจุดนี้" aria-label="ลบ"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>').join("") + '</div>';
  const opts = i => S.units.map((u,ui) => '<option value="' + ui + '"' + (ui===i?' selected':'') + '>' + esc(u.name||('จุด '+(ui+1))) + '</option>').join("");
  const usedBy = (code, selfI) => code && S.fr.some((f,k) => k !== selfI && f.dev === code);
  const devOpts = (f,i) => { const list = realDevices(); let o = '<option value="">— ยังไม่จับคู่ —</option>';
    if(!list.length) o += '<option value="" disabled>(ยังไม่มีเครื่องส่งสัญญาณเข้ามา)</option>';
    list.forEach(code => { o += '<option value="' + esc(code) + '"' + (code===f.dev?' selected':'') + '>' + esc(code) + (usedBy(code,i)?' · จับคู่แล้ว':(devOnline(code)?' · ● ออนไลน์':'')) + '</option>'; });
    if(f.dev && !list.includes(f.dev)) o += '<option value="' + esc(f.dev) + '" selected>' + esc(f.dev) + ' · ไม่พบสัญญาณ</option>';
    return o; };
  const trash = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
  const frhtml = S.fr.length ? S.fr.map((f,i) => '<tr>' +
    '<td><input class="si fnm" data-i="' + i + '" value="' + esc(f.name) + '" placeholder="ชื่อตู้เย็น"></td>' +
    '<td><select class="si fu" data-i="' + i + '">' + opts(f.u) + '</select></td>' +
    '<td class="fdev"><select class="si fdv" data-i="' + i + '">' + devOpts(f,i) + '</select></td>' +
    '<td class="fact"><button class="ub" data-fdel="' + i + '" type="button" title="ลบตู้นี้" aria-label="ลบ">' + trash + '</button></td></tr>').join("")
    : '<tr><td colspan="4" class="femp">ยังไม่มีตู้เย็น — กด “เพิ่มตู้เย็น” ด้านล่าง</td></tr>';
  document.getElementById("setbody").innerHTML =
    '<p class="cnote warn" id="setlock"' + (ptCanEdit() ? ' style="display:none"' : '') + '>🔒 เบราว์เซอร์นี้ยังไม่ได้ใส่<b>รหัสสั่งงาน</b> — ดูได้ แต่บันทึกค่าตั้ง · ปรับผัง · เขียนหมายเหตุ · สั่งเครื่องไม่ได้</p>' +
    '<div class="setsec"><h3>เชื่อมต่อ Google Sheet</h3>' +
      '<p class="secdesc">วาง URL <b>/exec</b> ของ Apps Script — ผัง · ตั้งค่า · หมายเหตุ เก็บบนชีต ใช้ร่วมกันทุกเครื่อง · <b>รหัสสั่งงาน</b> ได้จากผู้ดูแล (Apps Script › setupTriggers)</p>' +
      '<input class="si" id="setexec" value="' + esc(PT_exec()) + '" placeholder="https://script.google.com/macros/s/.../exec">' +
      '<input class="si" id="setkey" style="margin-top:8px" value="' + esc(ptKey()) + '" placeholder="รหัสสั่งงาน (CMD_KEY) — ต้องมีจึงจะแก้ค่าตั้ง · หมายเหตุ · สั่งเครื่องได้" autocomplete="off">' +
      '<div class="settestrow"><button class="btn ghost" id="settest" type="button">🔌 ทดสอบ & ซิงก์</button><span id="settestr" class="secdesc"></span></div></div>' +
    '<div class="setsec"><h3>อัปเดตเฟิร์มแวร์เครื่องวัด</h3>' +
      '<p class="secdesc">ทำจาก <b>update.html บนโน้ตบุ๊กที่เก็บเฟิร์มแวร์</b> (ส่งผ่าน WiFi วงเดียวกับเครื่อง หรือสาย USB) — เฟิร์มแวร์ไม่อยู่บนเว็บนี้ · ค่าตั้ง, WiFi และค่าที่ค้างส่งอยู่ครบ</p>' +
      otaAllHtml() + '</div>' +
    '<div class="setsec"><h3>ห้องยา / จุดติดตั้ง</h3><p class="secdesc">แต่ละจุดจะแสดงเป็นแท็บบนหน้าหลัก</p>' + uhtml +
      '<button class="uadd" id="uadd" type="button"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>เพิ่มจุด</button></div>' +
    '<div class="setsec"><h3>ตู้เย็น · การจัดกลุ่ม · การจับคู่เครื่องวัด</h3>' +
      '<p class="secdesc">ตั้งชื่อตู้ เลือกห้องยาที่ติดตั้ง และจับคู่กับเครื่องวัดที่ส่งสัญญาณเข้ามา</p>' +
      '<div class="settblwrap"><table class="settbl"><colgroup><col><col class="cUnit"><col class="cDev"><col class="cAct"></colgroup>' +
      '<thead><tr><th>ชื่อตู้เย็น</th><th>ห้องยา / จุด</th><th>เครื่องวัด (จับคู่)</th><th></th></tr></thead><tbody>' + frhtml + '</tbody></table></div>' +
      '<button class="uadd" id="fadd" type="button"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>เพิ่มตู้เย็น</button>' +
      '<p class="sethint">“เครื่องวัด” เลือกจากอุปกรณ์ที่กำลังส่งสัญญาณเข้ามา · ตัวที่มี “(จับคู่แล้ว)” ถูกใช้กับตู้อื่นอยู่</p></div>' +
    '<div class="setsec"><h3>แผนผังห้องยา</h3>' +
      '<div class="setsplit"><div class="l"><b>จัดวางตำแหน่งตู้ในแผนผัง</b><span>ลากตู้ให้ตรงกับตำแหน่งจริงของห้องที่กำลังดูอยู่</span></div>' +
      '<button class="btn ghost" id="editlayout" type="button">✎ ปรับตำแหน่งในแผนผัง</button></div></div>';
  const body = document.getElementById("setbody");
  { const ex = document.getElementById("setexec"); if(ex) ex.oninput = () => { try{ localStorage.setItem("pt_exec", ex.value.trim()); }catch(e){} };
    const kk = document.getElementById("setkey"); if(kk) kk.oninput = () => { try{ localStorage.setItem("pt_cmdkey", kk.value.trim()); }catch(e){} setLockNote(); };
    const tb = document.getElementById("settest"), tr = document.getElementById("settestr");
    if(tb) tb.onclick = async () => { if(ex) try{ localStorage.setItem("pt_exec", ex.value.trim()); }catch(e){} if(kk) try{ localStorage.setItem("pt_cmdkey", kk.value.trim()); }catch(e){}
      tr.textContent = "กำลังเชื่อม…"; tr.style.color = "var(--muted)";
      try{ await PTSYNC.test();
        const a = await API.auth(ptKey()).catch(() => null);          // null = Apps Script รุ่นเก่า (ตรวจรหัสไม่ได้)
        const bad = a === "DENIED" || a === "NO_CMD_KEY";
        tr.textContent = "✓ เชื่อมต่อสำเร็จ" + (a === "" ? " · รหัสสั่งงานถูกต้อง" : a === "DENIED" ? (ptKey() ? " · ✗ รหัสสั่งงานไม่ถูกต้อง" : " · ยังไม่ได้ใส่รหัสสั่งงาน")
          : a === "NO_CMD_KEY" ? " · ชีตยังไม่ได้ตั้งรหัสสั่งงาน (รัน setupTriggers)" : "") + " — กำลังซิงก์";
        tr.style.color = bad ? "var(--warn)" : "var(--ok)"; PTSYNC.hydrate(); }
      catch(e){ tr.textContent = "✗ เชื่อมไม่สำเร็จ — ตรวจ URL อีกครั้ง"; tr.style.color = "var(--danger)"; }; }; }
  body.querySelectorAll(".unm,.usb").forEach(el => el.oninput = () => { S.units[+el.dataset.i][el.dataset.k] = el.value; });
  body.querySelectorAll(".fnm").forEach(el => el.oninput = () => { S.fr[+el.dataset.i].name = el.value; });
  body.querySelectorAll(".fdv").forEach(el => el.onchange = () => { S.fr[+el.dataset.i].dev = el.value; });
  body.querySelectorAll(".fu").forEach(el => el.onchange = () => { S.fr[+el.dataset.i].u = +el.value; });
  document.getElementById("editlayout").onclick = () => { if(needKey()) return; applySettings(); editMap = true; view = "plan"; try{ localStorage.setItem("pt_view","plan"); }catch(e){} try{ PTSYNC.push("layout"); }catch(e){} render(); };
  body.querySelectorAll("[data-del]").forEach(b => b.onclick = () => { const di = +b.dataset.del; if(S.units.length <= 1) return;
    confirmDialog('ลบจุด “' + (S.units[di].name||'จุดนี้') + '” ?', "ตู้ที่อยู่ในจุดนี้จะถูกย้ายไปจุดแรก", () => {
      S.units.splice(di,1); S.fr.forEach(f => { if(f.u === di) f.u = 0; else if(f.u > di) f.u--; }); renderSettings(); }); });
  body.querySelectorAll("[data-fdel]").forEach(b => b.onclick = () => { const i = +b.dataset.fdel;
    confirmDialog('ลบตู้เย็น “' + (S.fr[i].name||'ตู้นี้') + '” ?', 'การลบจะมีผลเมื่อกด “บันทึก”', () => { S.fr.splice(i,1); renderSettings(); }); });
  document.getElementById("uadd").onclick = () => { S.units.push({ name:"", sub:"" }); renderSettings(); };
  document.getElementById("fadd").onclick = () => { S.fr.push({ uid: "U" + Date.now().toString(36) + Math.floor(Math.random()*90), name:"", dev:"", u: Math.min(uIdx, S.units.length-1) }); renderSettings(); };
  body.scrollTop = _sc;
}
// ไม่มีรหัสสั่งงาน = แก้ค่าตั้งที่ใช้ร่วมกันไม่ได้ -> โชว์แถบล็อก + ชี้ไปช่องรหัส (คืน true = หยุด)
function setLockNote(){ const el = document.getElementById("setlock"); if(el) el.style.display = ptCanEdit() ? "none" : ""; }
function needKey(){ if(ptCanEdit()) return false;
  const el = document.getElementById("setlock"), k = document.getElementById("setkey"), b = document.getElementById("setbody");
  if(el){ el.style.display = ""; el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
  if(b) b.scrollTop = 0; if(k) k.focus();
  return true; }
function applySettings(){
  const keep = []; S.units.forEach((u,i) => { if((u.name||"").trim()) keep.push(i); });
  if(!keep.length){ UNITS = [{ name:"ทั่วไป", sub:"" }]; S.fr.forEach(f => f.u = 0); }
  else { const remap = {}; keep.forEach((oi,ni) => remap[oi] = ni);
    UNITS = keep.map(i => ({ name: S.units[i].name.trim(), sub: (S.units[i].sub||"").trim() }));
    S.fr.forEach(f => { f.u = remap[f.u] !== undefined ? remap[f.u] : 0; }); }
  const by = {}; FRIDGES.forEach(d => by[d.uid] = d);
  const next = S.fr.map(f => { const d = by[f.uid] || newFridge(f.uid, f.name, f.dev, f.u);
    d.name = (f.name||"").trim() || d.name; d.id = (f.dev||"").trim(); d._u = f.u; return d; });
  FRIDGES.length = 0; FRIDGES.push(...next);
  saveCfg(); buildGroups(); applyLive(); uIdx = Math.min(uIdx, UNITS.length-1); render(); closeSettings();
  loadDays();                                    // ดึง readings ของตู้ที่เพิ่ง ( re)จับคู่
}
