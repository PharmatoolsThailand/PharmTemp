/* connlog.js — แท็บ "การเชื่อมต่อ" ในป๊อปอัปตู้: ประวัติขาดการเชื่อมต่อที่ "เครื่องจดเอง" (ชีต NetLog)
   แถบเวลา 24 ชม. + สรุป 7 วัน + รายการใหม่สุดก่อน
   ต้องมีทั้ง Apps Script ที่รองรับ (caps "net") และเฟิร์มแวร์ตั้งแต่ NET_FW — ไม่ครบใช้วิธีเดิม (เดาจากช่องว่างในกราฟ)
   ซึ่งมองไม่เห็นการหลุดที่เครื่องส่งค่าย้อนหลังครบแล้ว (ช่องว่างหายหมด) */

const NET_FW = "2026.12.02";                     // รุ่นแรกที่เครื่องจดประวัติเน็ตหลุดเอง
const NET_TH = { noap:"หา WiFi ไม่เจอ", weak:"สัญญาณ WiFi ขาด", auth:"รหัส WiFi ไม่ผ่าน", wifi:"ต่อ WiFi ไม่สำเร็จ",
  inet:"ต่อ WiFi ได้ แต่ออกเน็ตไม่ได้", slow:"เน็ตช้า ชีตตอบไม่ทัน", sheet:"Google Sheet ขัดข้อง",
  power:"เครื่องดับ / ถอดปลั๊ก", reset:"เครื่องเริ่มทำงานใหม่" };
const netOff = e => e.c === "power" || e.c === "reset";     // เครื่องไม่ได้ทำงาน (ไม่ได้วัด) ≠ แค่ส่งไม่ได้
const netLbl = e => NET_TH[e.c] || e.th || e.c || "ไม่ทราบสาเหตุ";

// "log" = มีประวัติจากเครื่อง · "wait" = ยังโหลดไม่ได้ · "old" = Apps Script หรือเฟิร์มแวร์ยังเป็นรุ่นเก่า
function netSource(d){
  if(!d.id || !ptCan("net")) return "old";
  const c = devCfg(d); if(c && c.fw && String(c.fw) < NET_FW) return "old";
  return PTNET[d.id] ? "log" : "wait";
}
function netData(d){
  const t1 = Date.now(), w7 = t1 - 7 * 86400000;
  const all = (PTNET[d.id] || []).filter(e => e.to >= w7);
  const longs = all.filter(e => !(e.n > 0)), blips = all.filter(e => e.n > 0);
  return { longs, blips,
    nBlip: blips.reduce((a, e) => a + e.n, 0),
    downMin: longs.reduce((a, e) => a + (Math.min(e.to, t1) - Math.max(e.from, w7)) / 60000, 0),
    lost: longs.reduce((a, e) => a + (e.lost || 0), 0),
    nOff: longs.filter(netOff).length };
}

// แถบ 24 ชม.: พื้นเขียว = เชื่อมต่อ · แดง = เน็ตหลุด · เทาเข้ม = เครื่องดับ · ส้ม = สะดุดสั้น · ลาย = ขาดอยู่ตอนนี้
function netBar(d, nd, ci){
  const t1 = Date.now(), t0 = t1 - DAY_MS, pct = t => Math.max(0, Math.min(100, (t - t0) / DAY_MS * 100));
  let segs = "";
  const seg = (a, b, cls, tip) => { const l = pct(a), r = pct(b); if(r <= 0 || l >= 100) return;
    segs += '<span class="ntl-s ' + cls + '" style="left:' + l.toFixed(2) + '%;width:' + Math.max(0.5, r - l).toFixed(2) + '%" title="' + esc(tip) + '"></span>'; };
  nd.blips.forEach(e => seg(e.from, Math.max(e.to, e.from + 60000), "bl", "สะดุดสั้น ๆ " + e.n + " ครั้ง · " + hmLbl(e.from) + "–" + hmLbl(e.to)));
  nd.longs.forEach(e => seg(e.from, e.to, netOff(e) ? "pw" : "nt", hmLbl(e.from) + "–" + hmLbl(e.to) + " · " + netLbl(e)));
  const lv = PTLIVE[d.id], live = ci.seen && !ci.online && lv;
  if(live) seg(lv.t, t1, "live", "ขาดอยู่ตอนนี้ ตั้งแต่ " + hmLbl(lv.t));
  let ax = ""; for(let k = 0; k <= 4; k++) ax += '<span>' + (k === 4 ? "ตอนนี้" : hmLbl(t0 + k * DAY_MS / 4)) + '</span>';
  return '<div class="ntl"><div class="ntl-h">24 ชม. ล่าสุด</div><div class="ntl-bar">' + segs + '</div><div class="ntl-ax">' + ax + '</div>' +
    '<div class="ntl-key"><span><i class="ok"></i>เชื่อมต่อ</span><span><i class="nt"></i>เน็ตหลุด</span><span><i class="pw"></i>เครื่องดับ</span>' +
    '<span><i class="bl"></i>สะดุดสั้น</span>' + (live ? '<span><i class="live"></i>ขาดอยู่ตอนนี้</span>' : '') + '</div></div>';
}
function netDataTxt(e){
  if(netOff(e)) return '<span class="nl-d off">ไม่ได้วัดช่วงนี้</span>';
  if(e.lost > 0) return '<span class="nl-d bad">ค่าหาย ' + e.lost + ' แถว</span>';
  return '<span class="nl-d ok">ค่าครบ' + (e.late > 0 ? ' · ส่งช้า ' + e.late + ' แถว' : '') + '</span>';
}
function netRow(e){
  const same = new Date(e.from).toDateString() === new Date(e.to).toDateString();
  return '<div class="nl"><span class="nl-dot ' + (netOff(e) ? 'pw' : 'nt') + '"></span>' +
    '<span class="nl-t">' + dtLbl(e.from) + ' – ' + (same ? hmLbl(e.to) : dtLbl(e.to)) + '</span>' +
    '<b class="nl-dur">' + fmtDur(Math.max(1, (e.to - e.from) / 60000)) + '</b>' +
    '<span class="nl-why">' + esc(netLbl(e)) + (e.dt ? '<small>' + esc(String(e.dt)) + '</small>' : '') + '</span>' + netDataTxt(e) + '</div>';
}
function netSum(nd){
  if(!nd.longs.length && !nd.nBlip) return '<div class="nl-sum ok">7 วันล่าสุด: ไม่มีการขาดการเชื่อมต่อ ✓</div>';
  const nNet = nd.longs.length - nd.nOff;
  return '<div class="nl-sum">7 วันล่าสุด: <b>ขาด ' + nd.longs.length + ' ครั้ง</b> · รวม ' + fmtDur(Math.max(1, nd.downMin)) +
    (nd.nOff ? ' <span class="nl-part">(เน็ตหลุด ' + nNet + ' · เครื่องดับ ' + nd.nOff + ')</span>' : '') +
    ' · ' + (nd.lost ? '<span class="bad">ค่าอุณหภูมิหาย ' + nd.lost + ' แถว</span>' : '<span class="good">ค่าอุณหภูมิที่เครื่องวัดได้ส่งถึงชีตครบ</span>') + '</div>';
}

// ทั้งส่วน "การเชื่อมต่อ" (ci = connInfo(d) จาก ui.js)
function connSection(d, ci){
  const lv = d.id ? PTLIVE[d.id] : null;
  const state = !ci.hasDevice ? 'ตู้นี้ยังไม่ได้จับคู่เครื่องวัด'
    : !ci.seen ? 'ยังไม่พบสัญญาณจากเครื่อง <b>' + esc(d.id) + '</b>'
    : ci.online ? ('ส่งข้อมูลล่าสุดเมื่อ <b>' + fmtDur(ci.lastSeenMin) + '</b>ที่แล้ว')
    : ('⚠ ขาดการเชื่อมต่อมาแล้ว <b>' + fmtDur(ci.lastSeenMin) + '</b> — ถ้าเครื่องยังมีไฟ ค่าที่วัดช่วงนี้เก็บอยู่ในเครื่อง จะส่งตามมาเมื่อเน็ตกลับ');
  const src = netSource(d);
  let body;
  if(src === "log"){
    const nd = netData(d);
    const ongoing = (ci.seen && !ci.online && lv) ? '<div class="nl"><span class="nl-dot live"></span><span class="nl-t">ตั้งแต่ ' + dtLbl(lv.t) + ' · ยังขาดอยู่</span>' +
      '<b class="nl-dur">' + fmtDur(ci.lastSeenMin) + '</b><span class="nl-why">รอเครื่องกลับมาแจ้งสาเหตุ<small>ติดต่อครั้งล่าสุด ' + hmLbl(lv.t) + ' น.</small></span><span class="nl-d">รอส่ง</span></div>' : '';
    const rows = ongoing + nd.longs.slice().reverse().slice(0, 30).map(netRow).join("");
    body = netSum(nd) + netBar(d, nd, ci) +
      '<div class="connlog"><div class="cl-h">ประวัติ 7 วันล่าสุด · เครื่องจดเวลาและสาเหตุเอง</div>' +
      (rows || '<div class="cl none">ไม่พบการขาดการเชื่อมต่อใน 7 วันล่าสุด ✓</div>') +
      (nd.nBlip ? '<div class="nl-blip">+ สะดุดสั้น ๆ ไม่ถึง 1 นาที รวม ' + nd.nBlip + ' ครั้ง (ไม่ทำให้ค่าล่าช้า)</div>' : '') + '</div>';
  } else if(src === "wait"){
    body = '<div class="connlog"><div class="cl none">กำลังโหลดประวัติการเชื่อมต่อ …</div></div>';
  } else {
    const c = devCfg(d);
    const why = !ptCan("net") ? 'Apps Script ยังเป็นรุ่นเก่า — deploy รุ่นใหม่ จะเห็นเวลาและสาเหตุที่เครื่องจดไว้'
      : 'เครื่องนี้ใช้เฟิร์มแวร์ ' + esc(String(c && c.fw || "")) + ' ยังไม่จดประวัติเอง — อัปเดตเป็น ' + NET_FW + ' ขึ้นไป (⚙ ตั้งค่า › อัปเดตเฟิร์มแวร์)';
    const old = ci.events.length
      ? ci.events.map(e => '<div class="cl"><span class="cl-dot' + (e.up ? '' : ' live') + '"></span><span class="cl-t">' + (e.up ? (dtLbl(e.down) + ' – ' + hmLbl(e.up)) : ('ตั้งแต่ ' + dtLbl(e.down) + ' · ยังขาดอยู่')) + '</span><b class="cl-d">' + fmtDur(e.mins) + '</b></div>').join("")
      : '<div class="cl none">ไม่พบช่องว่างในข้อมูล 24 ชม. ล่าสุด</div>';
    body = (d.id ? '<p class="cnote warn">' + why + '</p>' : '') +
      '<div class="connlog"><div class="cl-h">ช่วงที่ไม่มีข้อมูล (เดาจากกราฟ 24 ชม. — ช่วงที่ส่งย้อนหลังครบแล้วจะไม่เห็น)</div>' + old + '</div>';
  }
  return '<div class="dsec"><div class="chart-head"><h3>📶 การเชื่อมต่อ</h3>' + connBadge(d) + '</div>' +
    '<div class="connbar ' + (ci.online ? 'on' : 'off') + '">' + state + '</div>' + body +
    (d.id ? '<div class="dclabel dcgap">📟 ข้อมูลเครื่อง</div>' + devHealthHtml(d) : '') + '</div>';
}
