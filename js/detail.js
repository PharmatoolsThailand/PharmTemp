/* detail.js — หน้ารายละเอียดตู้ (ป๊อปอัป): สถิติปัจจุบัน, กราฟ 24 ชม., รายงานประจำเดือน,
   การเชื่อมต่อ (จริง), และแผงควบคุมเครื่องจากระยะไกล */

// ---- ควบคุมเครื่องจากระยะไกล (ส่งคำสั่งผ่าน Apps Script) ----
// แจ้งผลการส่งคำสั่งแบบชั่วคราว (ไม่เก็บเป็นประวัติ) — หายเองใน ~7 วิ
function clog(msg){ const el = document.getElementById("cmdmsg"); if(!el) return;
  el.textContent = "✓ " + msg; el.className = "cmdmsg show";
  clearTimeout(clog._t); clog._t = setTimeout(() => { el.className = "cmdmsg"; }, 7000); }
function sendCmd(d, cmd, extra){
  const base = ptStr("pt_exec") || PT_DEFAULT_EXEC, key = ptStr("pt_cmdkey");
  const label = { MEASURE:"วัดอุณหภูมิทันที", SETLIMIT:"ตั้งช่วงอุณหภูมิ", SETINTERVAL:"ตั้งรอบการส่ง", RESTART:"เริ่มการทำงานเครื่องใหม่" }[cmd] || cmd;
  let q = "action=cmd&device=" + encodeURIComponent(d.id) + "&cmd=" + cmd;
  if(extra) q += "&" + extra; if(key) q += "&key=" + encodeURIComponent(key);
  if(base){ try{ fetch(base + (base.indexOf("?")<0?"?":"&") + q, { mode:"no-cors" }); }catch(e){}
    clog('ส่งคำสั่ง “' + label + '” แล้ว — เครื่องจะทำงานภายใน ~1 นาที'); }
  else clog('(ยังไม่ผูก URL) ส่งคำสั่ง “' + label + '” ไม่ได้', true);
}
function wireCtrl(d){
  const btns = document.querySelectorAll('#sheet .cbtn'); if(!btns.length) return;
  btns.forEach(b => b.onclick = () => { const c = b.dataset.cmd;
    if(c === "SETLIMIT"){
      const lo = prompt("ช่วงอุณหภูมิต่ำสุด (°C) — ทั้ง S1 และ S2", String(LO)); if(lo === null) return;
      const hi = prompt("ช่วงอุณหภูมิสูงสุด (°C) — ทั้ง S1 และ S2", String(HI)); if(hi === null) return;
      sendCmd(d, "SETLIMIT", "s1low=" + (+lo) + "&s1hi=" + (+hi) + "&s2low=" + (+lo) + "&s2hi=" + (+hi));
    } else if(c === "SETINTERVAL"){
      const nm = prompt("รอบส่งปกติ (นาที)", "30"); if(nm === null) return;
      const al = prompt("รอบส่งเมื่อค่าหลุด (นาที)", "10"); if(al === null) return;
      sendCmd(d, "SETINTERVAL", "intv=" + Math.max(1,+nm)*60 + "&aintv=" + Math.max(1,+al)*60);
    } else if(c === "RESTART"){ if(confirm("เริ่มการทำงานเครื่องวัดนี้ใหม่?\n(ค่าที่บันทึกไว้และการตั้งค่าไม่หาย · หยุดวัด ~10–30 วิ)")) sendCmd(d, "RESTART");
    } else sendCmd(d, c);
  });
}

async function openDetail(g, d){
  setChartDims();
  const sheet = document.getElementById("sheet"), overlay = document.getElementById("overlay");
  if(d.id && !d.day){ try{ d.day = await API.day(d.id); }catch(e){} }   // ให้มี readings 24 ชม. ก่อนวาด
  let mo = 0;
  const leg = '<div class="legend"><span><i style="background:var(--accent)"></i>S1</span><span><i style="background:var(--c-s2)"></i>S2</span><span><i style="background:var(--c-avg)"></i>เฉลี่ย</span><span><span class="band-key"></span>เส้นเกณฑ์ 2–8°C</span></div>';
  const close = () => overlay.classList.remove("show");

  async function draw(){
    const s = stat(d), l = last(d), avg = pairAvg(l);
    const { mn, mx } = dayMinMax(d);
    const dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() + mo);
    const Y = dt.getFullYear(), M = dt.getMonth(), ym = Y + pad(M+1);
    // ดึงข้อมูลเดือนนี้ถ้ายังไม่มีในแคช
    if(d.id && (!d.month || d.month.ym !== ym)){
      sheet.querySelector("#rtbl") && (sheet.querySelector("#rtbl").innerHTML = '<div class="rloading">กำลังโหลดรายงาน ' + MONTHS[M] + ' ' + (Y+543) + ' …</div>');
      try{ d.month = { ym, rows: await API.month(d.id, ym) }; }catch(e){ d.month = { ym, rows: [] }; }
    }
    const built = buildMonthData(d, Y, M), md = built.md, days = built.days;
    // นับเฉพาะ "วันที่มีข้อมูลจริง" — วันที่ยังไม่มีข้อมูลไม่นับว่าอยู่ในเกณฑ์
    let mMin = Infinity, mMax = -Infinity, daysOos = 0, daysData = 0;
    md.forEach(r => { let bad = false, has = false;
      r.av.forEach(v => { if(v == null) return; has = true; if(v < mMin) mMin = v; if(v > mMax) mMax = v; if(!inR(v)) bad = true; });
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
      '<div class="connlog"><div class="cl-h">ช่วงขาดการเชื่อมต่อ (จาก 24 ชม. ล่าสุด)</div>' + connLog + '</div></div>';
    const ctrlSec = d.id
      ? '<div class="dsec"><div class="chart-head"><h3>⚡ ควบคุมเครื่องวัด</h3>' + connBadge(d) + '</div>' +
          (ci.online ? '' : '<p class="cnote warn">⚠ เครื่องออฟไลน์ — คำสั่งจะทำงานเมื่อเครื่องกลับมาออนไลน์</p>') +
          '<div class="cgrid">' +
            '<button class="cbtn" data-cmd="MEASURE"><span class="ci">🌡️</span><span><b>วัดอุณหภูมิทันที</b><em>อ่านค่าและส่งเข้าชีตเดี๋ยวนี้</em></span></button>' +
            '<button class="cbtn" data-cmd="SETLIMIT"><span class="ci">🎯</span><span><b>ตั้งช่วงอุณหภูมิ</b><em>กำหนดค่าต่ำสุด–สูงสุดที่ยอมรับ</em></span></button>' +
            '<button class="cbtn" data-cmd="SETINTERVAL"><span class="ci">⏱️</span><span><b>ตั้งรอบการส่ง</b><em>รอบปกติ / รอบเมื่อค่าหลุด</em></span></button>' +
            '<button class="cbtn" data-cmd="RESTART"><span class="ci">🔄</span><span><b>เริ่มการทำงานเครื่องใหม่</b><em>ใช้เมื่อเครื่องค้าง · ค่าที่บันทึกไว้ไม่หาย</em></span></button>' +
          '</div><div class="cmdmsg" id="cmdmsg"></div></div>'
      : '<div class="dsec"><div class="chart-head"><h3>⚡ ควบคุมเครื่องวัด</h3></div><p class="cnote warn">⚠ ตู้นี้ยังไม่ได้จับคู่กับเครื่องวัด — ไปที่ <b>ตั้งค่า</b> เพื่อจับคู่ก่อน</p></div>';

    sheet.innerHTML =
      '<div class="dclose"><button class="rx" id="rclose" aria-label="ปิด">×</button></div>' +
      '<div class="dhead"><h2>' + esc(d.name) + '<span class="pill ' + (s.alarm?'alarm':'') + '">' + (s.alarm?'🔔 ':'') + s.txt + '</span>' + connBadge(d,1) + '</h2>' +
        '<div class="sub">' + (d.id?('เครื่อง '+esc(d.id)):'⚠ ยังไม่จับคู่เครื่องวัด') + ' · ' + esc(g.unit) + ' · ช่วงมาตรฐาน 2–8 °C</div></div>' +
      '<div class="dtabs">' +
        '<button class="dtab on" data-t="temp" type="button">🌡️ อุณหภูมิ · ควบคุม</button>' +
        '<button class="dtab" data-t="report" type="button">📄 รายงาน</button>' +
        '<button class="dtab" data-t="conn" type="button">📶 การเชื่อมต่อ' + (ci.online||!ci.hasDevice?'':'<span class="dtab-dot" title="ออฟไลน์"></span>') + '</button></div>' +
      // ===== แท็บ 1: อุณหภูมิ + ควบคุม =====
      '<div class="dpane" data-pane="temp">' +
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
      '<div class="dpane" data-pane="report" hidden>' +
        '<div class="dtop"><button class="navb" id="pv" aria-label="เดือนก่อน">‹</button><span class="dt">' + MONTHS[M] + ' ' + (Y+543) + '</span><button class="navb" id="nx" aria-label="เดือนถัดไป">›</button><span class="xgrp"><button class="xbtn" id="exl">⤓ Excel</button><button class="xbtn" id="epdf">⤓ PDF (A4)</button></span></div>' +
        '<div class="msum">' +
          '<div class="ms"><span>วันในเกณฑ์ (จากวันมีข้อมูล)</span><b class="ok">' + daysOk + '<i>/' + daysData + ' วัน</i></b></div>' +
          '<div class="ms' + (daysOos?' bad':'') + '"><span>วันที่พบหลุด</span><b>' + daysOos + '<i> วัน</i></b></div>' +
          '<div class="ms"><span>ต่ำสุดของเดือน</span><b style="color:' + cv(hasM?mMin:null) + '">' + f1(hasM?mMin:null) + '<i>°C</i></b></div>' +
          '<div class="ms"><span>สูงสุดของเดือน</span><b style="color:' + cv(hasM?mMax:null) + '">' + f1(hasM?mMax:null) + '<i>°C</i></b></div>' +
        '</div>' +
        '<div class="paper"><div class="mgtitle">กราฟอุณหภูมิทั้งเดือน · ' + MONTHS[M] + ' ' + (Y+543) + ' (แกน 0–12°C)</div>' + monthGraphPanels(d, Y, M) + '</div>' +
        '<h4 class="subh">ตารางรายละเอียดรายวัน · ค่าเฉลี่ยทุก 30 นาที</h4>' +
        '<div class="tblwrap" id="rtbl"><table class="rtable">' + colg + '<thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' +
        '<div class="dfoot"><b>หมายเหตุ:</b> ตัวเลข<span class="oos-v">สีแดง</span> = นอกช่วง 2–8 °C · ช่องว่าง (–) = ไม่มีข้อมูลในช่วงนั้น · <b>คลิกค่าอุณหภูมิ</b> เพื่อพิมพ์หมายเหตุของเวลานั้น — ตัวเลขที่มีขีดใต้ = มีหมายเหตุ · หมายเหตุจะแสดงในไฟล์ <b>PDF/Excel</b>' +
          '<div class="sign">ผู้ตรวจสอบ (เภสัชกร) ..............................................</div></div>' +
      '</div>' +
      // ===== แท็บ 3: การเชื่อมต่อ =====
      '<div class="dpane" data-pane="conn" hidden>' + connSec + '</div>';

    document.getElementById("rclose").onclick = close;
    wireCtrl(d);
    sheet.querySelectorAll(".dtab").forEach(b => b.onclick = () => {
      sheet.querySelectorAll(".dtab").forEach(x => x.classList.toggle("on", x === b));
      sheet.querySelectorAll(".dpane").forEach(p => { p.hidden = (p.dataset.pane !== b.dataset.t); });
      if(overlay) overlay.scrollTop = 0; });
    document.getElementById("pv").onclick = () => { mo--; draw(); };
    const nx = document.getElementById("nx"); nx.disabled = (mo >= 0); nx.onclick = () => { if(mo < 0){ mo++; draw(); } };
    document.getElementById("exl").onclick = () => exportXls(d, g, Y, M, md);
    document.getElementById("epdf").onclick = () => exportPdf(d, g, Y, M, md);
    sheet.querySelectorAll(".tp").forEach(c => c.onclick = () => {
      const tr = c.closest("tr"), day = tr.querySelector(".dcol").textContent;
      openNote({ key: c.dataset.key, time: c.dataset.time, cell: c, box: tr.querySelector(".nbox"),
        notes: getNotes(c.dataset.key), sub: day + " " + MONTHS[M] + " " + (Y+543) }); });
    wireChart(d);
  }
  await draw();
  overlay.classList.add("show");
}
