/* devcfg.js — ตั้งค่าเครื่องวัดจากหน้าเว็บ (ป๊อปอัป) + สรุป "ค่าที่เครื่องใช้อยู่ตอนนี้" ในแท็บควบคุม
   ส่งค่าทั้งหมดในคำสั่งเดียว (SETCFG) -> เครื่องรับภายใน ~5 นาที (รอบรายงานตัว) -> เครื่องรายงานกลับเข้าชีต Devices
   -> หน้าเว็บเห็นว่าเครื่อง "ใช้ค่าใหม่แล้ว" (ไม่ต้องเดาว่าคำสั่งถึงไหม) */

const DC_MIN  = [5, 10, 15, 20, 30, 60];          // หาร 60 ลงตัว -> เวลาบันทึกลงตัวตามนาฬิกาเสมอ
const DC_CONF = [0, 10, 20, 30, 40, 60];          // แจ้งเตือนเมื่อค่าเฉลี่ยหลุดต่อเนื่อง (นาที), 0 = ทันที
// จุดเตือนทันที: เย็นจัด ≤ 0 °C / ร้อนจัด ≥ 12 °C (ข้อมูล 21–24 พ.ย. ค่าเฉลี่ยสูงสุด 8.4 °C ->
// 12 เผื่อการเปิดประตูตู้ แต่ถ้าคอมเพรสเซอร์ดับ/ลืมปิดประตูจะถึงเร็ว) — เครื่องต้องเห็นเกินติดกัน 2 ครั้ง (~2 นาที)
const DC_DEF  = { lo: 2, hi: 8, intv: 30, aintv: 10, conf: 30, frz: 1, frzc: 0, hot: 1, hotc: 12, cal1: 0, cal2: 0, buz: 1 };
const DC_KEYS = Object.keys(DC_DEF);

// ค่าที่เครื่องรายงานล่าสุด -> รูปแบบเดียวกับฟอร์ม (null = เครื่องยังไม่เคยรายงาน)
function dcFromDev(c){
  if(!c) return null; const n = (v, f) => (v === "" || v == null || isNaN(+v)) ? f : +v;
  return { lo: n(c.lo, 2), hi: n(c.hi, 8), intv: n(c.intv_min, 30), aintv: n(c.aintv_min, 10),
           conf: n(c.alert_after_min, 30), frz: n(c.freeze_on, 1) ? 1 : 0, frzc: n(c.freeze_c, 0),
           hot: n(c.heat_on, 1) ? 1 : 0, hotc: n(c.heat_c, 12),
           cal1: n(c.cal1, 0), cal2: n(c.cal2, 0), buz: n(c.buzzer, 1) ? 1 : 0 };
}
const dcGuards = c => [c.frz ? '≤ ' + c.frzc.toFixed(1) : '', c.hot ? '≥ ' + c.hotc.toFixed(1) : ''].filter(Boolean).join(' หรือ ');

// ---- ข้อมูลเครื่อง (สุขภาพ) จากชีต Devices — ใช้ทั้งในป๊อปอัปตั้งค่าและแท็บการเชื่อมต่อ ----
const DC_RESET = { POWERON: "ไฟเข้าใหม่ (ไฟดับ/ถอดปลั๊ก)", BROWNOUT: "ไฟตกชั่วขณะ", SW: "สั่งเริ่มใหม่", EXT: "กดปุ่มรีเซ็ต",
                   PANIC: "โปรแกรมขัดข้อง", INT_WDT: "เครื่องค้าง", TASK_WDT: "เครื่องค้าง", WDT: "เครื่องค้าง" };
// สุขภาพจากสัญญาณล่าสุดของเครื่อง (heartbeat ทุก 5 นาที · เฟิร์มแวร์ 2026.12 ขึ้นไป — รุ่นเก่าไม่มีแถวเหล่านี้)
function liveHealthRows(d, row){
  const lv = (d.id && PTLIVE[d.id]) || {}, has = k => lv[k] != null && lv[k] !== "";
  return (has("q") ? row("ค่าที่รอส่งในเครื่อง", (+lv.q ? '<span class="dcw">' + (+lv.q) + ' แถว</span>' : 'ไม่มี · ส่งครบ') +
             (+lv.qd ? ' · <span class="dcbad">หายเพราะที่เก็บเต็ม ' + (+lv.qd) + ' แถว</span>' : '')) : '') +
    (has("ck") ? row("นาฬิกาในเครื่อง", lv.ck === "1" || lv.ck === 1 ? 'ตรงเวลาแล้ว' : '<span class="dcw">ยังไม่รู้เวลา (รอเน็ต) · ค่าที่วัดเก็บไว้เติมย้อนหลัง</span>') : '') +
    (has("ne") && +lv.ne ? row("ประวัติการเชื่อมต่อรอส่ง", (+lv.ne) + ' รายการ') : '') +
    (has("hm") ? row("หน่วยความจำว่าง", (+lv.hp) + ' KB · ก้อนใหญ่สุด ' + (+lv.hm) + ' KB' + (+lv.hm < 30 ? ' <span class="dcw">(เหลือน้อย)</span>' : '')) : '');
}
function devHealthHtml(d){
  const c = devCfg(d); if(!c) return '<div class="dcsum none">ยังไม่ได้รับข้อมูลจากเครื่อง</div>';
  const v = (x, f) => (x === "" || x == null) ? "–" : f(x);
  const upd = c.updated_at ? new Date(c.updated_at) : null;
  const bv = +c.batt_v, batt = !c.batt_v ? "–" : bv >= 4.35 ? "เสียบไฟอยู่ (" + bv.toFixed(2) + " V)"
    : "~" + Math.max(0, Math.min(100, Math.round((bv - 3.3) / 0.9 * 100))) + "% (" + bv.toFixed(2) + " V)";
  const rr = String(c.last_reset || "").trim();
  const row = (k, val) => '<div class="dcr"><span>' + k + '</span><b>' + val + '</b></div>';
  return '<div class="dcsum">' +
    row("เฟิร์มแวร์", v(c.fw, x => esc(String(x)))) +
    row("WiFi", v(c.wifi, x => esc(String(x))) + (c.rssi_pct !== "" && c.rssi_pct != null ? ' · สัญญาณ ' + c.rssi_pct + '%' : '')) +
    row("IP", v(c.ip, x => esc(String(x))) + (c.ip_mode ? ' (' + esc(String(c.ip_mode)) + ')' : '')) +
    row("แบตเตอรี่", batt) +
    row("รีบูตครั้งล่าสุดเพราะ", rr ? (DC_RESET[rr] || esc(rr)) : "–") +
    row("เปิดเครื่องมาแล้ว", v(c.uptime_min, x => fmtDur(+x))) +
    liveHealthRows(d, row) +
    row("ค่าดิบก่อนปรับเทียบ", 'S1 ' + v(c.raw1, x => (+x).toFixed(2)) + ' · S2 ' + v(c.raw2, x => (+x).toFixed(2)) + ' °C') +
    row("เขตเวลา", v(c.tz, x => 'GMT+' + x)) +
    '<div class="dcr sm"><span>เครื่องรายงานล่าสุด</span><b>' + (upd ? pad(upd.getHours()) + ':' + pad(upd.getMinutes()) + ' น. ' + upd.getDate() + ' ' + THM[upd.getMonth()] : '–') + '</b></div></div>';
}
const dcSame = (a, b) => DC_KEYS.every(k => Math.abs((+a[k]) - (+b[k])) < 0.005);
const dcSign = v => (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(v).toFixed(1);
const dcAlarmOk = (intv, a) => a <= intv && intv % a === 0;
const dcHM = m => pad(Math.floor(m / 60) % 24) + ":" + pad(m % 60);

// ---- สรุปในแท็บ "อุณหภูมิ · ควบคุม" ----
function devCfgSummary(d){
  const c = dcFromDev(devCfg(d)), raw = devCfg(d);
  const pend = (PTPEND[d.id] || []).some(x => x.indexOf("SETCFG") === 0);
  // สถานะหลังกดส่ง: ตัดสินจาก "เครื่องรายงานกลับหลังเวลาที่ส่ง" (ไม่ใช่แค่ค่าตรงกัน) และหายเองใน 15 นาที
  // — เดิมค้างตลอด: ถ้าคนอื่นเปลี่ยนค่าทีหลัง จะขึ้น "รอเครื่องรับ" ไปเรื่อย ๆ
  if(d._dcSent && Date.now() - d._dcSent.at > 15 * 60000 && !pend) d._dcSent = null;
  let st = "";
  if(d._dcSent){
    const back = raw && raw.updated_at && raw.updated_at > d._dcSent.at;
    if(back && !pend) st = dcSame(c, d._dcSent.v) ? '<div class="dcst ok">✓ เครื่องใช้ค่าใหม่แล้ว</div>'
      : '<div class="dcst ok">✓ เครื่องรับค่าแล้ว — บางค่าถูกปรับให้ถูกต้อง (ดูค่าในเครื่องด้านบน)</div>';
    else st = '<div class="dcst wait">⏳ ส่งค่าใหม่แล้ว · รอเครื่องรับ (ภายใน ~5 นาที)</div>';
  } else if(pend) st = '<div class="dcst wait">⏳ มีค่าใหม่รอเครื่องรับ</div>';
  if(!c) return '<div class="dcsum none">ยังไม่ได้รับค่าตั้งจากเครื่อง — เครื่องจะรายงานเองหลังอัปเดตเฟิร์มแวร์รุ่น 2026.11.24 (และ deploy Apps Script ใหม่)</div>' + st;
  const upd = raw.updated_at ? new Date(raw.updated_at) : null;
  return '<div class="dcsum">' +
    '<div class="dcr"><span>ช่วงอุณหภูมิ (ค่าเฉลี่ย)</span><b>' + c.lo.toFixed(1) + ' – ' + c.hi.toFixed(1) + ' °C</b></div>' +
    '<div class="dcr"><span>รอบบันทึก</span><b>ทุก ' + c.intv + ' นาที · ค่าหลุด ทุก ' + c.aintv + ' นาที</b></div>' +
    '<div class="dcr"><span>แจ้งเตือน</span><b>' + (c.conf ? 'หลุดต่อเนื่อง ' + c.conf + ' นาที' : 'ทันทีที่หลุด') + '</b></div>' +
    '<div class="dcr"><span>เตือนทันที</span><b>' + (dcGuards(c) ? 'ค่าเฉลี่ย ' + dcGuards(c) + ' °C' : 'ปิด') + '</b></div>' +
    '<div class="dcr"><span>เสียงที่เครื่อง</span><b>' + (c.buz ? 'เปิด' : 'ปิด') + '</b></div>' +
    '<div class="dcr"><span>ปรับเทียบ</span><b>S1 ' + dcSign(c.cal1) + ' · S2 ' + dcSign(c.cal2) + ' °C</b></div>' +
    '<div class="dcr sm"><span>เครื่องรายงานล่าสุด</span><b>' + (upd ? pad(upd.getHours()) + ':' + pad(upd.getMinutes()) + ' น.' : '–') +
      (raw.fw ? ' · เฟิร์มแวร์ ' + esc(String(raw.fw)) : '') + '</b></div></div>' + st;
}

// ---- ป๊อปอัปตั้งค่า ----
function dcPop(){
  let p = document.getElementById("dcpop"); if(p) return p;
  p = document.createElement("div"); p.className = "npop"; p.id = "dcpop";
  p.setAttribute("role", "dialog"); p.setAttribute("aria-modal", "true"); p.setAttribute("aria-label", "ตั้งค่าเครื่องวัด");
  p.innerHTML = '<div class="setcard dccard"><div class="sethd"><b id="dcttl">⚙️ ตั้งค่าเครื่อง</b><button class="rx" id="dcclose" aria-label="ปิด" type="button">×</button></div>' +
    '<div class="dcbody" id="dcbody"></div>' +
    '<div class="setfoot"><button class="btn" id="dcdef" type="button">↺ ค่าเริ่มต้น</button><span class="dcmsg" id="dcmsg"></span>' +
    '<button class="btn" id="dccancel" type="button">ยกเลิก</button><button class="btn pri" id="dcsend" type="button">📤 ส่งไปที่เครื่อง</button></div></div>';
  document.body.appendChild(p);
  return p;
}

function openDevCfg(d){
  const pop = dcPop(), body = pop.querySelector("#dcbody");
  const dev = dcFromDev(devCfg(d));                              // ค่าในเครื่องตอนนี้ (null = ยังไม่เคยรายงาน)
  const orig = dev || Object.assign({}, DC_DEF);
  const curCal = { cal1: orig.cal1, cal2: orig.cal2 };           // ค่าชดเชยที่เครื่องใช้อยู่ (ใช้คำนวณตัวอย่าง)
  let v = Object.assign({}, orig), busy = false;
  pop.querySelector("#dcttl").textContent = "⚙️ ตั้งค่าเครื่อง " + (d.id || "");

  const step = (k, val, unit, extra) => '<div class="dcstep' + (Math.abs(v[k] - orig[k]) > 0.005 ? ' chg' : '') + '">' +
    '<button type="button" data-k="' + k + '" data-d="-1" aria-label="ลด">−</button>' +
    '<input data-k="' + k + '" inputmode="decimal" value="' + val + '"' + (extra || '') + '>' +
    '<button type="button" data-k="' + k + '" data-d="1" aria-label="เพิ่ม">+</button><i>' + unit + '</i></div>';
  const chips = (k, opts, lab, dis) => '<div class="dcchips">' + opts.map(o =>
    '<button type="button" class="dcchip' + (v[k] === o ? ' on' : '') + (v[k] === o && v[k] !== orig[k] ? ' chg' : '') + '" data-k="' + k + '" data-v="' + o + '"' +
    (dis && dis(o) ? ' disabled' : '') + '>' + lab(o) + '</button>').join("") + '</div>';
  const tog = (k, lab) => '<button type="button" class="dctog' + (v[k] ? ' on' : '') + (v[k] !== orig[k] ? ' chg' : '') + '" data-k="' + k + '" role="switch" aria-checked="' + (v[k] ? 'true' : 'false') + '"><i></i><span>' + lab + '</span></button>';

  function errOf(){
    if(!(v.lo < v.hi)) return "ค่าต่ำสุดต้องน้อยกว่าค่าสูงสุด";
    if(v.lo < -30 || v.hi > 30) return "ช่วงอุณหภูมิต้องอยู่ระหว่าง −30 ถึง 30 °C";
    if(!dcAlarmOk(v.intv, v.aintv)) return "รอบเมื่อค่าหลุดต้องหารรอบปกติลงตัว";
    if(Math.abs(v.cal1) > 5 || Math.abs(v.cal2) > 5) return "ค่าปรับเทียบต้องไม่เกิน ±5 °C";
    if(v.frz && (v.frzc < -20 || v.frzc > 10)) return "จุดเตือนเย็นจัดต้องอยู่ระหว่าง −20 ถึง 10 °C";
    if(v.frz && v.frzc >= v.lo) return "จุดเตือนเย็นจัดต้องต่ำกว่าค่าต่ำสุดของช่วง (" + v.lo.toFixed(1) + " °C)";
    if(v.hot && (v.hotc < 0 || v.hotc > 40)) return "จุดเตือนร้อนจัดต้องอยู่ระหว่าง 0 ถึง 40 °C";
    if(v.hot && v.hotc <= v.hi) return "จุดเตือนร้อนจัดต้องสูงกว่าค่าสูงสุดของช่วง (" + v.hi.toFixed(1) + " °C)";
    return "";
  }
  // หัวข้อหมวด + "ในเครื่องตอนนี้: …" ด้านขวา (เห็นค่าจริงของเครื่องตลอดเวลาที่แก้)
  const hd = (title, now) => '<h4><span>' + title + '</span>' + (dev && now ? '<em class="dcnow">ในเครื่อง: ' + now + '</em>' : '') + '</h4>';
  function render(){
    // ตัวอย่างเวลาบันทึก + ตัวอย่างการแจ้งเตือน (ให้เห็นภาพก่อนกดส่ง)
    const ex = n => [0, 1, 2, 3].map(i => dcHM(i * n)).join(" · ") + " …";
    const alertAt = v.conf ? Math.ceil(v.conf / v.aintv) * v.aintv : 0;
    const seq = []; for(let m = v.aintv; m < alertAt; m += v.aintv) seq.push(dcHM(m));
    const how = v.conf
      ? 'ตัวอย่าง: หลุดตอน <b>00:00</b> → วัดซ้ำ ' + (seq.length ? seq.join(", ") : '–') + ' → ถ้ายังหลุดตอน <b>' + dcHM(alertAt) + '</b> จึงเตือน' +
        (alertAt !== v.conf ? ' (รอบแรกที่ครบ ' + v.conf + ' นาที)' : '') + '<br>ระหว่างรอ: ไฟ LED ที่เครื่องติด แต่ยังไม่มีเสียง/LINE · ทุกค่าที่หลุดยังถูกบันทึกเป็นสีแดงตามจริง'
      : 'เตือนทันทีที่การบันทึกพบค่าเฉลี่ยหลุดช่วง (อาจเตือนบ่อยเมื่อเปิดประตูตู้ / คอมเพรสเซอร์ตัด)';
    const lv = d.live || {};
    const prev = (k, s) => (lv[s] == null) ? '<em>ยังไม่มีค่าสดจากเครื่อง</em>'
      : '<em>ตอนนี้อ่านได้ ' + lv[s].toFixed(1) + ' °C → หลังปรับ <b>' + (lv[s] - curCal[k] + v[k]).toFixed(1) + ' °C</b></em>';
    const err = errOf(), nChg = DC_KEYS.filter(k => Math.abs(v[k] - orig[k]) > 0.005).length;
    body.innerHTML =
      (dev ? '' : '<div class="dcbanner">ยังไม่ได้รับค่าตั้งจากเครื่อง — ค่าด้านล่างเป็นค่าเริ่มต้น (เครื่องจะรายงานเองหลังอัปเดตเฟิร์มแวร์รุ่น 2026.11.24)</div>') +
      '<section class="dcsec">' + hd('🎯 ช่วงอุณหภูมิที่ยอมรับ', dev ? dev.lo.toFixed(1) + '–' + dev.hi.toFixed(1) + ' °C' : '') +
        '<p class="dchint">ตัดสินจาก<b>ค่าเฉลี่ย</b>ของ 2 หัววัด (อยู่ในตู้เดียวกัน)</p>' +
        '<div class="dcrow2"><label>ต่ำสุด' + step("lo", v.lo.toFixed(1), "°C") + '</label><label>สูงสุด' + step("hi", v.hi.toFixed(1), "°C") + '</label></div></section>' +
      '<section class="dcsec">' + hd('⏱️ รอบเวลาบันทึก', dev ? 'ทุก ' + dev.intv + ' · หลุด ' + dev.aintv + ' นาที' : '') +
        '<p class="dchint">ลงเวลาตามนาฬิกาเสมอ — เลือกได้เฉพาะค่าที่หาร 60 นาทีลงตัว</p>' +
        '<div class="dclab">รอบปกติ</div>' + chips("intv", DC_MIN, o => o + " นาที") + '<div class="dcex">' + ex(v.intv) + '</div>' +
        '<div class="dclab">รอบเมื่อค่าหลุดช่วง</div>' + chips("aintv", DC_MIN, o => o + " นาที", o => !dcAlarmOk(v.intv, o)) + '<div class="dcex">' + ex(v.aintv) + '</div></section>' +
      '<section class="dcsec">' + hd('🔔 การแจ้งเตือน (เสียงที่เครื่อง + LINE)', dev ? (dev.conf ? 'หลุด ' + dev.conf + ' นาที' : 'ทันที') + (dev.buz ? '' : ' · ปิดเสียง') : '') +
        '<div class="dclab">แจ้งเตือนเมื่อค่าเฉลี่ยหลุดต่อเนื่อง</div>' + chips("conf", DC_CONF, o => o ? o + " นาที" : "ทันที") +
        '<div class="dcex dcexw">' + how + '</div>' +
        '<div class="dcrowt">' + tog("buz", "เสียงเตือนที่ตัวเครื่อง") + '</div></section>' +
      '<section class="dcsec">' + hd('🚨 เตือนทันที ไม่ต้องรอ', dev ? (dcGuards(dev) ? dcGuards(dev) + ' °C' : 'ปิด') : '') +
        '<p class="dchint">ค่าเฉลี่ยเกินจุดนี้ติดกัน 2 ครั้ง (~2 นาที) เตือนเลย — กันค่ากระโดดแวบเดียวตอนเปิดประตู</p>' +
        '<div class="dcrowt">' + tog("frz", "เย็นจัด (เสี่ยงวัคซีนแข็งตัว)") +
          (v.frz ? '<label class="dcinl">ค่าเฉลี่ย ≤' + step("frzc", v.frzc.toFixed(1), "°C") + '</label>' : '') + '</div>' +
        '<div class="dcrowt">' + tog("hot", "ร้อนจัด (ตู้ไม่ทำความเย็น / ประตูเปิดค้าง)") +
          (v.hot ? '<label class="dcinl">ค่าเฉลี่ย ≥' + step("hotc", v.hotc.toFixed(1), "°C") + '</label>' : '') + '</div></section>' +
      '<section class="dcsec">' + hd('🌡️ ปรับเทียบ (Calibrate)', dev ? 'S1 ' + dcSign(dev.cal1) + ' · S2 ' + dcSign(dev.cal2) : '') +
        '<p class="dchint">บวก/ลบเพิ่มจากค่าที่หัววัดอ่านได้ ทีละ 0.1 °C</p>' +
        '<div class="dccal"><label>S1' + step("cal1", (v.cal1 >= 0 ? "+" : "") + v.cal1.toFixed(1), "°C") + '</label>' + prev("cal1", "s1") + '</div>' +
        '<div class="dccal"><label>S2' + step("cal2", (v.cal2 >= 0 ? "+" : "") + v.cal2.toFixed(1), "°C") + '</label>' + prev("cal2", "s2") + '</div>' +
        '<p class="dcnote">ก่อนตั้งค่า: วางหัววัดกับกระเปาะเทอร์โมมิเตอร์อ้างอิง<b>ในแก้วน้ำใบเดียวกัน</b>ในตู้ ≥ 30 นาทีแล้วค่อยเทียบ ' +
        '(หรือแช่น้ำแข็งผสมน้ำ = 0.0 °C) — ถ้าเทียบตอนหัววัดอยู่ในอากาศ ค่าจะแกว่งตามคอมเพรสเซอร์ ทำให้ตั้งค่าผิด</p></section>' +
      '<section class="dcsec">' + hd('📟 ข้อมูลเครื่อง', '') + '<p class="dchint">เครื่องรายงานเข้าชีต Devices เอง (ตอนเปิดเครื่อง · หลังเปลี่ยนค่า · ทุกชั่วโมง)</p>' + devHealthHtml(d) + '</section>';
    const msg = pop.querySelector("#dcmsg"), send = pop.querySelector("#dcsend");
    msg.className = "dcmsg" + (err ? " err" : "");
    msg.textContent = err || (nChg ? "แก้ไข " + nChg + " รายการ" : "ยังไม่ได้แก้ไข");
    send.disabled = busy || !!err || !nChg;
  }

  const STEP = { lo: 0.5, hi: 0.5, frzc: 0.5, hotc: 0.5, cal1: 0.1, cal2: 0.1 };
  const round = (k, x) => Math.round(x / STEP[k]) * STEP[k];
  body.onclick = e => {
    const b = e.target.closest("button"); if(!b || b.disabled) return;
    const k = b.dataset.k; if(!k) return;
    if(b.dataset.d){ v[k] = +(round(k, v[k] + (+b.dataset.d) * STEP[k])).toFixed(2); }
    else if(b.dataset.v != null){ v[k] = +b.dataset.v;
      if(k === "intv" && !dcAlarmOk(v.intv, v.aintv)){                 // รอบปกติเปลี่ยน -> เลือกรอบหลุดที่ใช้ได้ให้อัตโนมัติ
        const ok = DC_MIN.filter(o => dcAlarmOk(v.intv, o)); v.aintv = ok.reduce((a, o) => Math.abs(o - 10) < Math.abs(a - 10) ? o : a, ok[0]); } }
    else if(b.classList.contains("dctog")) v[k] = v[k] ? 0 : 1;
    render();
  };
  body.onchange = e => { const i = e.target; if(i.tagName !== "INPUT") return;
    const x = parseFloat(String(i.value).replace("−", "-").replace(",", "."));
    if(!isNaN(x)) v[i.dataset.k] = +x.toFixed(2); render(); };
  const close = () => { pop.classList.remove("show"); openDevCfg.refresh = null; };
  // main.js เรียกทุก 1 นาที: วาดตัวอย่างปรับเทียบ/ข้อมูลเครื่องใหม่ตามค่าสด (ค่าที่กำลังแก้อยู่ใน v ไม่หาย)
  openDevCfg.refresh = () => { if(!busy && document.activeElement && document.activeElement.tagName === "INPUT" && body.contains(document.activeElement)) return; render(); };
  pop.querySelector("#dcclose").onclick = close;
  pop.querySelector("#dccancel").onclick = close;
  pop.querySelector("#dcdef").onclick = () => { v = Object.assign({}, DC_DEF); render(); };
  pop.querySelector("#dcsend").onclick = async () => {
    if(errOf()) return;
    busy = true; render(); const msg = pop.querySelector("#dcmsg"); msg.className = "dcmsg"; msg.textContent = "กำลังส่ง…";
    try{
      await API.cmd(d.id, "SETCFG", { lo: v.lo, hi: v.hi, intv: v.intv, aintv: v.aintv, conf: v.conf,
        frz: v.frz, frzc: v.frzc, hot: v.hot, hotc: v.hotc, cal1: v.cal1, cal2: v.cal2, buz: v.buz });
      d._dcSent = { v: Object.assign({}, v), at: Date.now() };
      (PTPEND[d.id] = PTPEND[d.id] || []).push("SETCFG");
      close(); if(typeof DETAIL !== "undefined" && DETAIL && DETAIL.d === d) DETAIL.redraw();
    }catch(err){
      busy = false; render();
      const m = { DENIED: AUTH_ERR.DENIED, NO_CMD_KEY: AUTH_ERR.NO_CMD_KEY,
                  BAD_CMD: "Apps Script ยังเป็นรุ่นเก่า — ต้อง deploy ใหม่ก่อนจึงจะตั้งค่าแบบนี้ได้",
                  BAD_INTERVAL: "รอบเวลาไม่ถูกต้อง", BAD_RANGE: "ช่วงอุณหภูมิไม่ถูกต้อง", BAD_CAL: "ค่าปรับเทียบไม่ถูกต้อง",
                  BAD_FREEZE: "จุดเตือนเย็นจัดไม่ถูกต้อง", BAD_HEAT: "จุดเตือนร้อนจัดไม่ถูกต้อง" }[err.message];
      msg.className = "dcmsg err"; msg.textContent = m || "ส่งไม่สำเร็จ (" + err.message + ") — ลองใหม่อีกครั้ง";
    }
  };
  render();
  pop.classList.add("show");
}
