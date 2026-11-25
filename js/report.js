/* report.js — รายงานประจำเดือนจากข้อมูลจริง
   จับ readings ทั้งเดือนลงช่องเวลา 48 ช่อง (ทุก 30 นาที) ต่อวัน -> ค่าเฉลี่ยในช่อง (ว่าง = "–")
   + ส่งออก Excel / พิมพ์ PDF A4 */

const TIMES48 = (function(){ const a = []; for(let i=0;i<48;i++) a.push(pad(Math.floor(i/2)) + ":" + (i%2?"30":"00")); return a; })();

// จับ readings ของเดือน (Y,M) ลงช่อง 30 นาที -> ค่าเฉลี่ยของแต่ละช่อง (S1/S2/เฉลี่ย)
// ใช้ร่วมกันทั้ง "ตาราง" และ "กราฟรายเดือน" -> ตัวเลขบนกราฟกับในตารางตรงกันเสมอ
// คืน { [day*48+slot]: {ts: เวลาต้นช่อง (:00/:30), s1, s2, avg} }
function monthSlots(d, Y, M){
  const ym = Y + pad(M+1);
  const rows = (d.month && d.month.ym === ym) ? d.month.rows : [];
  const bins = {};
  rows.forEach(r => { if(r.ts == null) return;
    const x = new Date(r.ts); if(x.getFullYear() !== Y || x.getMonth() !== M) return;
    const k = x.getDate() * 48 + Math.floor((x.getHours()*60 + x.getMinutes()) / 30);
    const b = bins[k] || (bins[k] = { s1:[0,0], s2:[0,0], avg:[0,0] });
    ["s1","s2","avg"].forEach(f => { if(r[f] != null){ b[f][0] += r[f]; b[f][1]++; } }); });
  const mean = a => a[1] ? a[0] / a[1] : null, out = {};
  Object.keys(bins).forEach(k => { const day = Math.floor(k / 48), s = k % 48, b = bins[k];
    out[k] = { ts: new Date(Y, M, day, Math.floor(s/2), (s%2) * 30).getTime(),
               s1: mean(b.s1), s2: mean(b.s2), avg: mean(b.avg) }; });
  return out;
}

// รวม readings ของเดือน (Y,M) เป็นตาราง [{day, av:[48] (null ได้), note}]
function buildMonthData(d, Y, M){
  const days = new Date(Y, M+1, 0).getDate(), ym = Y + pad(M+1);
  const sl = monthSlots(d, Y, M);
  const md = [];
  for(let day = 1; day <= days; day++){
    const key = "pt_nx_" + d.id + "_" + ym + "_" + day, notes = getNotes(key);
    const av = []; for(let s = 0; s < 48; s++){ const c = sl[day*48 + s]; av.push(c ? c.avg : null); }
    md.push({ day, av, note: noteStr(notes), notes, key });
  }
  return { days, ym, md };
}

function exportXls(d, g, Y, M, md){
  let h = '<meta charset="utf-8"><table border="1"><tr><td colspan="' + (TIMES48.length+2) + '">PharmTemp · ' + d.name + ' (' + (d.id||'-') + ') · ' + g.unit + ' · ' + MONTHS[M] + ' ' + (Y+543) + ' · ช่วงมาตรฐาน 2-8°C (ค่าเฉลี่ยทุก 30 นาที)</td></tr>';
  h += '<tr><th>วันที่</th>' + TIMES48.map(t => '<th>' + t + '</th>').join("") + '<th>หมายเหตุ</th></tr>';
  md.forEach(r => { h += '<tr><td>' + r.day + '</td>' + r.av.map(v => v == null
      ? '<td></td>' : '<td' + (!inR(v) ? ' style="color:red"' : '') + '>' + v.toFixed(1) + '</td>').join("")
    + '<td>' + (r.note||"").replace(/</g,"&lt;") + '</td></tr>'; });
  dl("﻿" + h + "</table>", "PharmTemp_" + (d.id||'dev') + "_" + Y + pad(M+1) + ".xls", "application/vnd.ms-excel");
}

// พิมพ์ผ่าน iframe แยกที่มี CSS ในตัวเอง — ไม่พึ่ง @media print ของหน้าหลัก (กัน cache/overlay กวน)
// และได้ A4 แนวนอน + ตารางรายงานใบเดียวเสมอ ไม่ว่าหน้าหลักจะเปิด popup อยู่หรือไม่
const PRINT_CSS =
  '@page{size:A4 landscape;margin:8mm}' +
  '*{box-sizing:border-box}' +
  "html,body{margin:0;color:#000;font-family:'Noto Sans Thai','Leelawadee UI',Tahoma,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
  '.phead{text-align:center;margin:0 0 6px}' +
  '.ph1{font-size:13pt;font-weight:700;line-height:1.3}' +
  '.ph2{font-size:11.5pt;font-weight:600;margin-top:1px}' +
  '.ph3{font-size:9pt;margin-top:5px;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:0 2px}' +
  '.ph3 span{white-space:nowrap}' +
  '.pt{width:100%;border-collapse:collapse;font-size:5.4pt;table-layout:fixed}' +
  '.pt th,.pt td{border:.4pt solid #000;padding:.4px;text-align:center;overflow:hidden}' +
  '.pt thead th{background:#e8e8e8;font-size:4.9pt;white-space:nowrap;text-align:center}' +
  '.pt .d{width:15px;font-weight:bold;font-size:6pt}' +
  '.pt .nt{width:74px;font-size:5.3pt;white-space:normal;text-align:left}' +
  '.pt thead th.nt{text-align:center}' +
  '.pt td.r{color:#c00;font-weight:bold}' +
  '.pfoot{display:flex;justify-content:space-between;margin-top:8px;font-size:9pt}' +
  '.page2{page-break-before:always;break-before:page}' +
  '.p2head{text-align:center;margin:0 0 7px}' +
  '.p2sub{font-size:9pt;margin-top:4px}' +
  '.mgrow{margin:1px 0 5px}' +
  '.mglab{font-size:8.5pt;font-weight:600;margin:0 0 1px;color:#333}' +
  '.mg{width:100%;height:auto;display:block}' +
  '.mglegend{display:flex;gap:16px;justify-content:center;font-size:9pt;margin-top:3px}' +
  '.mglegend i{display:inline-block;width:14px;height:3px;vertical-align:middle;margin-right:4px}';

// หัวกระดาษร่วม — ใช้ตัวเดียวกันทั้งหน้า 1 (ตาราง) และหน้า 2 (กราฟ) ให้วางเหมือนกันเป๊ะ
function reportHeaderHtml(d, g, Y, M){
  return '<div class="phead">' +
      '<div class="ph1">ฝ่ายงานเภสัชกรรม โรงพยาบาลสมเด็จพระยุพราชเดชอุดม</div>' +
      '<div class="ph2">แบบฟอร์มบันทึกอุณหภูมิตู้เย็น</div>' +
      '<div class="ph3"><span>ชื่อตู้เย็น : <b>' + esc(d.name) + '</b></span>' +
        '<span>ชื่อเครื่องวัด : <b>' + esc(d.id || '-') + '</b></span>' +
        '<span>สถานที่ : <b>' + esc(g.unit) + '</b></span>' +
        '<span>ประจำเดือน : <b>' + MONTHS[M] + ' พ.ศ. ' + (Y+543) + '</b></span></div>' +
    '</div>';
}
function reportBodyHtml(d, g, Y, M, md){
  const rows = md.map(r => { let tds = "";
    for(let i=0;i<48;i++){ const v = r.av[i]; tds += v == null ? '<td></td>' : '<td class="' + (!inR(v)?'r':'') + '">' + v.toFixed(1) + '</td>'; }
    return '<tr><td class="d">' + r.day + '</td>' + tds + '<td class="nt">' + (r.note||"").replace(/</g,"&lt;") + '</td></tr>'; }).join("");
  return reportHeaderHtml(d, g, Y, M) +
    '<table class="pt"><thead><tr><th class="d">วันที่</th>' + TIMES48.map(t => '<th>' + t + '</th>').join("") + '<th class="nt">หมายเหตุ</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<div class="pfoot"><span>หมายเหตุ : อุณหภูมิตู้เย็นภาวะปกติ 2 - 8 °C &nbsp;·&nbsp; ตัวเลขสีแดง = นอกช่วง &nbsp;·&nbsp; ช่องว่าง = ไม่มีข้อมูล</span><span class="sign">ผู้ตรวจสอบ (เภสัชกร) ...............................</span></div>';
}

// ---- กราฟเส้นทั้งเดือน แตก 4 แถว · แกน Y ปรับตามข้อมูล (ไม่ล็อก แต่ครอบ 2–8 เสมอ) ----
function monthPanelSvg(pts, t0, t1, lo, hi, gap){
  const w = 1200, h = 138, ml = 30, mr = 40, mt = 9, mb = 17, fs = 9;
  const pw = w - ml - mr, ph = h - mt - mb, step = gridStep(lo, hi);
  const x = ts => ml + pw * (ts - t0) / (t1 - t0), y = v => mt + ph * (1 - (v - lo) / (hi - lo));
  let grid = "", yl = "";
  for(let v = lo; v <= hi + 0.001; v += step){ grid += '<line x1="' + ml + '" y1="' + y(v) + '" x2="' + (w-mr) + '" y2="' + y(v) + '" stroke="#e3e7ea" stroke-width="0.7"/>';
    yl += '<text x="' + (ml-4) + '" y="' + (y(v)+fs*0.36) + '" text-anchor="end" font-size="' + fs + '" fill="#8a9298">' + v + '</text>'; }
  const lim = (v,t) => (v < lo || v > hi) ? "" : '<line x1="' + ml + '" y1="' + y(v) + '" x2="' + (w-mr) + '" y2="' + y(v) + '" stroke="#d6322c" stroke-width="1.1" stroke-dasharray="7 4"/><text x="' + (w-mr+4) + '" y="' + (y(v)+fs*0.36) + '" font-size="' + fs + '" font-weight="700" fill="#d6322c">' + t + '</text>';
  let xl = "";
  for(let t = t0; t <= t1; t += DAY_MS){ const xx = x(t).toFixed(1);
    xl += '<line x1="' + xx + '" y1="' + mt + '" x2="' + xx + '" y2="' + (h-mb) + '" stroke="#eef1f3" stroke-width="0.7"/>' +
          '<text x="' + xx + '" y="' + (h-fs*0.4) + '" text-anchor="middle" font-size="' + fs + '" fill="#8a9298">' + new Date(t).getDate() + '</text>'; }
  const pathOf = (key,color,wd,dash) => '<path d="' + seriesPath(pts, key, x, y, gap) + '" fill="none" stroke="' + color + '" stroke-width="' + wd + '"' + (dash?' stroke-dasharray="'+dash+'"':'') + '/>';
  return '<svg class="mg" viewBox="0 0 ' + w + ' ' + h + '">' + grid + yl + xl + lim(HI,'8°') + lim(LO,'2°') +
    pathOf('s2','#1899b0',1.1) + pathOf('avg','#e58a2a',1,'4 3') + pathOf('s1','#2d6cdf',1.5) + '</svg>';
}
// panels + legend (ใช้ได้ทั้งพิมพ์กระดาษ และโชว์ในแท็บรายงานบนหน้าจอ)
// พล็อต "จุดละ 30 นาที" เท่ากับช่องในตาราง (ไม่พล็อตทุก reading — เส้นไม่เบียด อ่านง่าย)
function monthGraphPanels(d, Y, M){
  const sl = monthSlots(d, Y, M);
  const rows = Object.keys(sl).map(k => sl[k]).sort((a,b) => a.ts - b.ts);
  const dim = new Date(Y, M+1, 0).getDate(), PANELS = 4, per = Math.ceil(dim/PANELS);
  const ranges = []; for(let i=0;i<PANELS;i++){ const a = i*per+1, b = Math.min((i+1)*per, dim); if(a <= dim) ranges.push([a,b]); }
  const vals = []; rows.forEach(r => vals.push(r.s1, r.s2, r.avg));   // แกน Y เดียวกันทุกแถว (เทียบกันได้)
  const yr = yRange(vals);
  let body = '';
  ranges.forEach(rg => {
    const t0 = new Date(Y, M, rg[0], 0, 0, 0).getTime(), t1 = new Date(Y, M, rg[1], 23, 59, 59).getTime();
    const pts = rows.filter(r => r.ts >= t0 && r.ts <= t1);
    const svg = pts.length ? monthPanelSvg(pts, t0, t1, yr.lo, yr.hi, gapMs(d))
      : '<svg class="mg" viewBox="0 0 1200 138"><text x="600" y="72" text-anchor="middle" font-size="12" fill="#9aa2a8">ไม่มีข้อมูลในช่วงนี้</text></svg>';
    body += '<div class="mgrow"><div class="mglab">วันที่ ' + rg[0] + '–' + rg[1] + '</div>' + svg + '</div>';
  });
  return body + '<div class="mglegend"><span><i style="background:#2d6cdf"></i>S1</span><span><i style="background:#1899b0"></i>S2</span><span><i style="background:#e58a2a"></i>เฉลี่ย</span><span><i style="background:#d6322c"></i>เกณฑ์ 2–8°C</span></div>';
}
function monthGraphHtml(d, g, Y, M){
  return '<div class="page2">' + reportHeaderHtml(d, g, Y, M) + monthGraphPanels(d, Y, M) + '</div>';
}

function exportPdf(d, g, Y, M, md){
  const doc = '<!doctype html><html lang="th"><head><meta charset="UTF-8">' +
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700&display=swap">' +
    '<title>รายงานอุณหภูมิ ' + esc(d.name) + ' ' + MONTHS[M] + ' ' + (Y+543) + '</title>' +
    '<style>' + PRINT_CSS + '</style></head><body>' + reportBodyHtml(d, g, Y, M, md) + monthGraphHtml(d, g, Y, M) + '</body></html>';
  let f = document.getElementById("printframe"); if(f) f.remove();
  f = document.createElement("iframe"); f.id = "printframe";
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(f);
  const fw = f.contentWindow, fd = fw.document;
  fd.open(); fd.write(doc); fd.close();
  const go = () => { try{ fw.focus(); fw.print(); }catch(e){ try{ window.print(); }catch(_){} } };
  // รอให้ฟอนต์/ตารางเรนเดอร์ก่อนพิมพ์
  if(fw.document.fonts && fw.document.fonts.ready) fw.document.fonts.ready.then(() => setTimeout(go, 150));
  else if(fd.readyState === "complete") setTimeout(go, 400);
  else fw.onload = () => setTimeout(go, 400);
}
