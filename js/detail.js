/* detail.js — หน้ารายละเอียดตู้ (ป๊อปอัป): สถิติปัจจุบัน, กราฟ 24 ชม., รายงานประจำเดือน,
   การเชื่อมต่อ (จริง), และแผงควบคุมเครื่องจากระยะไกล */

// ---- ควบคุมเครื่องจากระยะไกล (ส่งคำสั่งผ่าน Apps Script) ----
// แจ้งผลการส่งคำสั่งแบบชั่วคราว (ไม่เก็บเป็นประวัติ) — หายเองใน ~7 วิ
function clog(msg, err){ const el = document.getElementById("cmdmsg"); if(!el) return;
  el.textContent = (err ? "⚠ " : "✓ ") + msg; el.className = "cmdmsg show" + (err ? " err" : "");
  clearTimeout(clog._t); clog._t = setTimeout(() => { el.className = "cmdmsg"; }, err ? 12000 : 7000); }
// ส่งคำสั่งแล้ว "อ่านคำตอบ" — เดิมยิงแบบ no-cors แล้วขึ้น "ส่งแล้ว" เสมอ แม้ถูกปฏิเสธ (รหัสสั่งงานผิด / Apps Script ขัดข้อง)
async function sendCmd(d, cmd){
  const label = { MEASURE:"วัดอุณหภูมิทันที", RESTART:"เริ่มการทำงานเครื่องใหม่" }[cmd] || cmd;
  if(!PT_exec()){ clog('(ยังไม่ผูก URL) ส่งคำสั่ง “' + label + '” ไม่ได้', true); return; }
  try{ await API.cmd(d.id, cmd); clog('ส่งคำสั่ง “' + label + '” แล้ว — เครื่องจะทำงานภายใน ~5 นาที'); }
  catch(e){ clog('ส่งคำสั่ง “' + label + '” ไม่สำเร็จ — ' + (e.message === "DENIED" ? 'รหัสสั่งงาน (CMD_KEY) ไม่ถูกต้อง' : 'ลองใหม่อีกครั้ง (' + e.message + ')'), true); }
}
function wireCtrl(d){
  const btns = document.querySelectorAll('#sheet .cbtn'); if(!btns.length) return;
  btns.forEach(b => b.onclick = () => { const c = b.dataset.cmd;
    if(c === "CONFIG") openDevCfg(d);                          // ป๊อปอัปตั้งค่า (devcfg.js)
    else if(c === "RESTART"){ if(confirm("เริ่มการทำงานเครื่องวัดนี้ใหม่?\n(ค่าที่บันทึกไว้และการตั้งค่าไม่หาย · หยุดวัด ~10–30 วิ)")) sendCmd(d, "RESTART");
    } else sendCmd(d, c);
  });
}

// ป๊อปอัปที่เปิดอยู่ตอนนี้ (ให้ตัวจับเวลาใน main.js รีเฟรชข้อมูลได้) — null = ปิดอยู่
let DETAIL = null;

// ---- ข้อมูลของป๊อปอัป: ดึงครั้งเดียว ทุกส่วนอ่านสำเนาเดียวกัน (ลดภาระ Apps Script) ----
//  · 24 ชม. (กราฟ · ต่ำสุด/สูงสุด · แท็บการเชื่อมต่อ) = d.day ตัวเดียวกับการ์ดหน้าหลัก
//    (loadDays ดึงทุกตู้ในคำขอเดียว ทุก ~10 นาที) · เปิดป๊อปอัปตอนสำเนาเก่ากว่า 5 นาที -> ดึงใหม่ 1 ครั้ง
//    เดิม: ป๊อปอัปดึง 24 ชม. ของตู้นี้ซ้ำเองตอนเปิด + ทุก 2 นาทีระหว่างเปิดค้าง
//  · รายงานรายเดือน (กราฟเดือน · ตาราง 30 นาที · Excel · PDF) = d.month ตัวเดียว ดึงเมื่อ "เปิดแท็บรายงาน" เท่านั้น
//    เดือนปัจจุบัน: แถวใหม่เติมจาก 24 ชม. ที่มีอยู่แล้ว — เดิมอ่านทั้งเดือน (ทุกตู้ทั้งแท็บ) ใหม่ทุก 5 นาที
//    เดือนที่โหลดแล้วเก็บไว้ -> สลับเดือน / ปิด-เปิดป๊อปอัปใหม่ ไม่ดึงซ้ำ
const POP_FRESH_MS   = 5 * 60 * 1000;
const MONTH_TTL      = 6 * 3600 * 1000;   // เดือนปัจจุบันอ่านทั้งเดือนใหม่เฉพาะเมื่อเก่ากว่า 6 ชม. (เก็บตกแถวที่เครื่องส่งย้อนหลังเกิน 24 ชม.)
const MONTH_RETRY_MS = 90 * 1000;         // โหลดพลาด -> ลองใหม่ในรอบรีเฟรชถัดไป (~2 นาที)
const MCACHE = {}, MLOADING = {};         // {"<เครื่อง>|<yyyyMM>": {ym, rows, at, err}} · คำขอที่กำลังวิ่ง (กันยิงซ้ำ)
const ymOfTs = ts => { const t = new Date(ts); return t.getFullYear() + pad(t.getMonth()+1); };

// เติมแถวใหม่ของเดือนจาก 24 ชม. (สำเนากลาง) — ไม่ต้องอ่านทั้งเดือนซ้ำ · คืนจำนวนแถวที่เติม
function topUpMonth(m, day){
  if(!m || m.err || !day || !day.length) return 0;
  const seen = new Set(m.rows.map(r => r.ts)); let n = 0;
  day.forEach(r => { if(r.ts != null && !seen.has(r.ts) && ymOfTs(r.ts) === m.ym){ m.rows.push(r); seen.add(r.ts); n++; } });
  return n;
}
// รายงานเดือน ym ของตู้ d -> ตั้ง d.month (มีในเครื่องแล้วใช้เลย) · ไม่มี/หมดอายุ = ดึงเบื้องหลัง แล้วเรียก done()
function ensureMonth(d, ym, done){
  if(!d.id) return;
  const k = d.id + "|" + ym, m = MCACHE[k], now = Date.now(), cur = ymOfTs(now) === ym;
  if(m){ d.month = m; if(cur) topUpMonth(m, d.day); }
  const stale = !m || (m.err ? now - m.at > MONTH_RETRY_MS : (cur && now - m.at > MONTH_TTL));
  if(!stale || MLOADING[k]) return;
  MLOADING[k] = API.month(d.id, ym)
    .then(rows => { const e = { ym, rows, at: Date.now() }; if(ymOfTs(Date.now()) === ym) topUpMonth(e, d.day);
      delete MCACHE[k]; MCACHE[k] = e;
      const ks = Object.keys(MCACHE); if(ks.length > 24) delete MCACHE[ks[0]]; })      // เก็บไม่เกิน 24 เดือน-ตู้
    .catch(() => { if(m && !m.err) m.at = Date.now() - MONTH_TTL + MONTH_RETRY_MS;     // มีของเดิม -> ใช้ต่อ ลองใหม่ภายหลัง
                   else MCACHE[k] = { ym, rows: [], at: Date.now(), err: true }; })     // โหลดพลาด ≠ ไม่มีข้อมูล
    .finally(() => { delete MLOADING[k]; if(done) done(); });
}

// วาดป๊อปอัปที่เปิดอยู่ใหม่จากสำเนากลาง (คงแท็บ/ตำแหน่งเลื่อนเดิม) — ไม่ดึงข้อมูลเอง
// เรียกจาก main.js ทุก 2 นาที (ค่าปัจจุบัน) + จาก loadDays เมื่อได้ 24 ชม. ชุดใหม่
async function refreshDetail(){
  const cur = DETAIL; if(!cur || !cur.d.id) return;
  const d = cur.d;
  // ถ้ารายการตู้ถูกสร้างใหม่ระหว่างเปิด (ซิงก์ค่าตั้ง) ให้รับค่าสด + 24 ชม. จากตัวใหม่
  const f = FRIDGES.find(x => x.uid === d.uid && x !== d); if(f){ d.live = f.live; if(f.day) d.day = f.day; }
  if((typeof nCtx !== "undefined" && nCtx) ||                                    // กำลังพิมพ์หมายเหตุ
     (document.getElementById("cfpop") || {classList:{contains:()=>false}}).classList.contains("show")) return;
  await cur.redraw();
}

async function openDetail(g, d){
  setChartDims();
  const sheet = document.getElementById("sheet"), overlay = document.getElementById("overlay");
  let mo = 0, tab = "temp";
  const leg = '<div class="legend"><span><i style="background:var(--accent)"></i>S1</span><span><i style="background:var(--c-s2)"></i>S2</span><span><i style="background:var(--c-avg)"></i>เฉลี่ย</span><span><span class="band-key"></span>เส้นเกณฑ์ 2–8°C</span></div>';
  const close = () => { overlay.classList.remove("show"); DETAIL = null; };
  const redraw = async () => { const st = overlay.scrollTop; await draw(); overlay.scrollTop = st; };

  async function draw(){
    const s = stat(d), l = last(d), avg = pairAvg(l);
    const { mn, mx } = dayMinMax(d);
    const dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() + mo);
    const Y = dt.getFullYear(), M = dt.getMonth(), ym = Y + pad(M+1);
    // รายงานเดือน: ดึงเฉพาะตอนแท็บรายงานเปิดอยู่ (เบื้องหลัง ไม่บล็อก) แล้ววาดใหม่เมื่อมาถึง
    if(d.id && tab === "report") ensureMonth(d, ym, () => { if(DETAIL && DETAIL.d === d) redraw(); });
    const mReady = !d.id || (d.month && d.month.ym === ym && !d.month.err);
    const mMsg = mReady ? '' : (d.month && d.month.ym === ym && d.month.err)
      ? '<div class="rloading">⚠ โหลดรายงาน ' + MONTHS[M] + ' ' + (Y+543) + ' ไม่สำเร็จ · จะลองใหม่อัตโนมัติภายใน 2 นาที</div>'
      : '<div class="rloading">กำลังโหลดรายงาน ' + MONTHS[M] + ' ' + (Y+543) + ' …</div>';
    const built = buildMonthData(d, Y, M), md = built.md, days = built.days;
    // นับเฉพาะ "วันที่มีข้อมูลจริง" — วันที่ยังไม่มีข้อมูลไม่นับว่าอยู่ในเกณฑ์
    // นับจาก "ทุกค่าที่วัด" (รวมวัดซ้ำ) — ค่าต่ำสุด/สูงสุดจริงต้องไม่หายเพราะไม่ตรงช่องตาราง
    let mMin = Infinity, mMax = -Infinity, daysOos = 0, daysData = 0;
    md.forEach(r => { let bad = false, has = false;
      r.all.forEach(v => { if(v == null) return; has = true; if(v < mMin) mMin = v; if(v > mMax) mMax = v; if(!inR(v)) bad = true; });
      if(has) daysData++; if(bad) daysOos++; });
    const daysOk = daysData - daysOos, hasM = isFinite(mMin);
    const colg = '<colgroup><col class="cdate">' + TIMES48.map(() => '<col>').join("") + '</colgroup>';
    const head = '<tr><th class="dcol">วันที่</th>' + TIMES48.map(t => '<th>' + t + '</th>').join("") + '</tr>';
    let body = "";
    md.forEach(r => { let anyRow = false, cells = "";
      for(let i=0;i<48;i++){ const v = r.av[i], o = inR(v) ? false : (v != null); if(o) anyRow = true;
        cells += '<td class="tp' + (o?' oos-v':'') + (r.notes[TIMES48[i]]?' noted':'') + (v==null?' nd':'') + '" data-time="' + TIMES48[i] + '" data-key="' + r.key + '">' + (v==null?'–':v.toFixed(1)) + '</td>'; }
      body += '<tr class="' + (anyRow?'oos':'') + '"><td class="dcol">' + r.day + '</td>' + cells + '</tr>'; });

    const lr = (d.day && d.day.length) ? d.day[d.day.length-1] : null;
    const updTs = d.live ? d.live.t : (lr ? lr.ts : null);
    const upd = updTs ? (pad(new Date(updTs).getHours()) + ":" + pad(new Date(updTs).getMinutes())) : "–";

    const ci = connInfo(d);
    const connLog = ci.events.length
      ? ci.events.map(e => '<div class="cl"><span class="cl-dot' + (e.up?'':' live') + '"></span><span class="cl-t">' + (e.up ? (dtLbl(e.down) + ' – ' + hmLbl(e.up)) : ('ตั้งแต่ ' + dtLbl(e.down) + ' · ยังขาดอยู่')) + '</span><b class="cl-d">' + fmtDur(e.mins) + '</b></div>').join("")
      : '<div class="cl none">ไม่พบช่วงขาดการเชื่อมต่อในข้อมูล 24 ชม. ล่าสุด ✓</div>';
    const connState = !ci.hasDevice ? 'ตู้นี้ยังไม่ได้จับคู่เครื่องวัด'
      : !ci.seen ? 'ยังไม่พบสัญญาณจากเครื่อง <b>' + esc(d.id) + '</b>'
      : ci.online ? ('ส่งข้อมูลล่าสุดเมื่อ <b>' + fmtDur(ci.lastSeenMin) + '</b>ที่แล้ว')
      : ('⚠ ขาดการเชื่อมต่อมาแล้ว <b>' + fmtDur(ci.lastSeenMin) + '</b> — ค่าช่วงนี้จะถูกส่งย้อนหลังเมื่อเครื่องกลับมาออนไลน์');
    const connSec = '<div class="dsec"><div class="chart-head"><h3>📶 การเชื่อมต่อ</h3>' + connBadge(d) + '</div>' +
      '<div class="connbar ' + (ci.online?'on':'off') + '">' + connState + '</div>' +
      '<div class="connlog"><div class="cl-h">ช่วงขาดการเชื่อมต่อ (จาก 24 ชม. ล่าสุด)</div>' + connLog + '</div>' +
      (d.id ? '<div class="dclabel dcgap">📟 ข้อมูลเครื่อง</div>' + devHealthHtml(d) : '') + '</div>';
    const ctrlSec = d.id
      ? '<div class="dsec"><div class="chart-head"><h3>⚡ ควบคุมเครื่องวัด</h3>' + connBadge(d) + '</div>' +
          (ci.online ? '' : '<p class="cnote warn">⚠ เครื่องออฟไลน์ — คำสั่งจะทำงานเมื่อเครื่องกลับมาออนไลน์</p>') +
          '<div class="dclabel">ค่าที่เครื่องใช้อยู่ตอนนี้</div>' + devCfgSummary(d) +
          '<div class="cgrid c3">' +
            '<button class="cbtn" data-cmd="CONFIG"><span class="ci">⚙️</span><span><b>ตั้งค่าเครื่อง</b><em>ช่วงอุณหภูมิ · รอบเวลา · การแจ้งเตือน · ปรับเทียบ</em></span></button>' +
            '<button class="cbtn" data-cmd="MEASURE"><span class="ci">🌡️</span><span><b>วัดอุณหภูมิทันที</b><em>อ่านค่าและส่งเข้าชีตเดี๋ยวนี้</em></span></button>' +
            '<button class="cbtn" data-cmd="RESTART"><span class="ci">🔄</span><span><b>เริ่มการทำงานเครื่องใหม่</b><em>ใช้เมื่อเครื่องค้าง · ค่าที่บันทึกไว้ไม่หาย</em></span></button>' +
          '</div><div class="cmdmsg" id="cmdmsg"></div></div>'
      : '<div class="dsec"><div class="chart-head"><h3>⚡ ควบคุมเครื่องวัด</h3></div><p class="cnote warn">⚠ ตู้นี้ยังไม่ได้จับคู่กับเครื่องวัด — ไปที่ <b>ตั้งค่า</b> เพื่อจับคู่ก่อน</p></div>';

    sheet.innerHTML =
      '<div class="dclose"><button class="rx" id="rclose" aria-label="ปิด">×</button></div>' +
      '<div class="dhead"><h2>' + esc(d.name) + '<span class="pill ' + (s.alarm?'alarm':s.wait?'wait':'') + '">' + (s.alarm?'🔔 ':'') + s.txt + '</span>' + connBadge(d,1) + '</h2>' +
        '<div class="sub">' + (d.id?('เครื่อง '+esc(d.id)):'⚠ ยังไม่จับคู่เครื่องวัด') + ' · ' + esc(g.unit) + ' · ช่วงมาตรฐาน 2–8 °C</div></div>' +
      '<div class="dtabs">' +
        '<button class="dtab' + (tab==='temp'?' on':'') + '" data-t="temp" type="button">🌡️ อุณหภูมิ · ควบคุม</button>' +
        '<button class="dtab' + (tab==='report'?' on':'') + '" data-t="report" type="button">📄 รายงาน</button>' +
        '<button class="dtab' + (tab==='conn'?' on':'') + '" data-t="conn" type="button">📶 การเชื่อมต่อ' + (ci.online||!ci.hasDevice?'':'<span class="dtab-dot" title="ออฟไลน์"></span>') + '</button></div>' +
      // ===== แท็บ 1: อุณหภูมิ + ควบคุม =====
      '<div class="dpane" data-pane="temp"' + (tab==='temp'?'':' hidden') + '>' +
      '<div class="dstats">' +
        '<div class="dstat"><span class="ks"><span class="kf">S1 · เซนเซอร์ 1</span><span class="ks2">S1</span></span><b style="color:' + cv(l?l.s1:null) + '">' + f1(l?l.s1:null) + '<i>°C</i></b></div>' +
        '<div class="dstat"><span class="ks"><span class="kf">S2 · เซนเซอร์ 2</span><span class="ks2">S2</span></span><b style="color:' + cv(l?l.s2:null) + '">' + f1(l?l.s2:null) + '<i>°C</i></b></div>' +
        '<div class="dstat accent"><span class="ks"><span class="kf">ค่าเฉลี่ย (ปัจจุบัน)</span><span class="ks2">เฉลี่ย</span></span><b style="color:' + cv(avg) + '">' + f1(avg) + '<i>°C</i></b></div>' +
        '<div class="dstat"><span class="ks"><span class="kf">ต่ำสุด · 24 ชม.</span><span class="ks2">ต่ำสุด</span></span><b style="color:' + cv(mn) + '">' + f1(mn) + '<i>°C</i></b></div>' +
        '<div class="dstat"><span class="ks"><span class="kf">สูงสุด · 24 ชม.</span><span class="ks2">สูงสุด</span></span><b style="color:' + cv(mx) + '">' + f1(mx) + '<i>°C</i></b></div>' +
        '<div class="dstat"><span class="ks"><span class="kf">อัปเดตล่าสุด</span><span class="ks2">อัปเดต</span></span><b class="tsm">' + upd + '<i> น.</i></b></div>' +
      '</div>' +
      '<div class="dsec"><div class="chart-head"><h3>อุณหภูมิย้อนหลัง 24 ชั่วโมง</h3>' + leg + '</div><div class="chartwrap">' + mainChart(d) + '<div class="ctip" id="ctip"></div></div></div>' +
      ctrlSec +
      '</div>' +
      // ===== แท็บ 2: รายงาน (กราฟ + ตาราง เหมือนหน้ากระดาษ) =====
      '<div class="dpane" data-pane="report"' + (tab==='report'?'':' hidden') + '>' +
        '<div class="dtop"><button class="navb" id="pv" aria-label="เดือนก่อน">‹</button><span class="dt">' + MONTHS[M] + ' ' + (Y+543) + '</span><button class="navb" id="nx" aria-label="เดือนถัดไป">›</button><span class="xgrp"><button class="xbtn" id="exl"' + (mReady?'':' disabled') + '>⤓ Excel</button><button class="xbtn" id="epdf"' + (mReady?'':' disabled') + '>⤓ PDF (A4)</button></span></div>' +
        (mReady ? (
        '<div class="msum">' +
          '<div class="ms"><span>วันในเกณฑ์ (จากวันมีข้อมูล)</span><b class="ok">' + daysOk + '<i>/' + daysData + ' วัน</i></b></div>' +
          '<div class="ms' + (daysOos?' bad':'') + '"><span>วันที่พบหลุด</span><b>' + daysOos + '<i> วัน</i></b></div>' +
          '<div class="ms"><span>ต่ำสุดของเดือน</span><b style="color:' + cv(hasM?mMin:null) + '">' + f1(hasM?mMin:null) + '<i>°C</i></b></div>' +
          '<div class="ms"><span>สูงสุดของเดือน</span><b style="color:' + cv(hasM?mMax:null) + '">' + f1(hasM?mMax:null) + '<i>°C</i></b></div>' +
        '</div>' +
        '<div class="paper"><div class="mgtitle">กราฟอุณหภูมิทั้งเดือน · ' + MONTHS[M] + ' ' + (Y+543) + ' (ทุกค่าที่วัด รวมการวัดซ้ำ)</div>' + monthGraphPanels(d, Y, M) + '</div>' +
        '<h4 class="subh">ตารางรายละเอียดรายวัน · ค่าที่วัดตรงเวลารอบ (เฉลี่ย 2 หัววัด)</h4>' +
        '<div class="tblwrap" id="rtbl"><table class="rtable">' + colg + '<thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' +
        '<div class="dfoot"><b>หมายเหตุ:</b> ตัวเลข<span class="oos-v">สีแดง</span> = นอกช่วง 2–8 °C · ช่องว่าง (–) = ไม่มีข้อมูลในช่วงนั้น · <b>คลิกค่าอุณหภูมิ</b> เพื่อพิมพ์หมายเหตุของเวลานั้น — ตัวเลขที่มีขีดใต้ = มีหมายเหตุ · หมายเหตุจะแสดงในไฟล์ <b>PDF/Excel</b>' +
          '<div class="sign">ผู้ตรวจสอบ (เภสัชกร) ..............................................</div></div>'
        ) : mMsg) +
      '</div>' +
      // ===== แท็บ 3: การเชื่อมต่อ =====
      '<div class="dpane" data-pane="conn"' + (tab==='conn'?'':' hidden') + '>' + connSec + '</div>';

    document.getElementById("rclose").onclick = close;
    wireCtrl(d);
    sheet.querySelectorAll(".dtab").forEach(b => b.onclick = () => { tab = b.dataset.t;
      if(tab === "report"){ draw(); if(overlay) overlay.scrollTop = 0; return; }   // เปิดแท็บรายงาน = ใช้เดือนที่มี/เริ่มโหลด + เติมแถวใหม่
      sheet.querySelectorAll(".dtab").forEach(x => x.classList.toggle("on", x === b));
      sheet.querySelectorAll(".dpane").forEach(p => { p.hidden = (p.dataset.pane !== b.dataset.t); });
      if(overlay) overlay.scrollTop = 0; });
    document.getElementById("pv").onclick = () => { mo--; draw(); };
    const nx = document.getElementById("nx"); nx.disabled = (mo >= 0); nx.onclick = () => { if(mo < 0){ mo++; draw(); } };
    document.getElementById("exl").onclick = () => { if(mReady) exportXls(d, g, Y, M, md); };
    document.getElementById("epdf").onclick = () => { if(mReady) exportPdf(d, g, Y, M, md); };
    sheet.querySelectorAll(".tp").forEach(c => c.onclick = () => {
      const tr = c.closest("tr"), day = tr.querySelector(".dcol").textContent;
      openNote({ key: c.dataset.key, time: c.dataset.time, cell: c, box: tr.querySelector(".nbox"),
        notes: getNotes(c.dataset.key), sub: day + " " + MONTHS[M] + " " + (Y+543) }); });
    wireChart(d);
  }
  await draw();                       // เปิดทันทีด้วยข้อมูลที่มีในเครื่อง (ไม่รอเน็ต)
  overlay.classList.add("show");
  DETAIL = { d, redraw };
  // 24 ชม. ใช้สำเนากลาง · เก่ากว่า 5 นาที -> ดึงใหม่ครั้งเดียว (รุ่นใหม่ = ทุกตู้ในคำขอเดียว) แล้ว loadDays วาดป๊อปอัปใหม่ให้
  if(d.id && Date.now() - DAYS_AT > POP_FRESH_MS && Date.now() - DAYS_TRY > 30000) loadDays(ptCan("days") ? null : [d.id]);
}
