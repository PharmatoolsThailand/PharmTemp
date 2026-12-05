/* charts.js — กราฟ SVG จากข้อมูลจริง
   mainChart: อุณหภูมิ 24 ชม. ล่าสุด พล็อตตาม "เวลาจริง" (มีช่องว่างเมื่อขาดการเชื่อมต่อ)
   monthChart: สรุปรายวันทั้งเดือน (แท่งต่ำ–สูงต่อวัน + เส้นค่าเฉลี่ย) */

const GAP_MS = 40 * 60 * 1000;        // ห่างเกินนี้ = ขาดช่วง -> ไม่ลากเส้นเชื่อม (สำหรับรอบ 30 นาที)
// ช่องว่างที่ถือว่า "ขาดข้อมูล" ต้องยืดตามรอบบันทึกของเครื่อง — ถ้าตั้งรอบ 60 นาที แถวห่างกัน 60 นาทีเป็นปกติ
// (ไม่งั้นกราฟขาดเป็นจุด ๆ และแท็บการเชื่อมต่อขึ้นว่าขาดการเชื่อมต่อทุกชั่วโมง)
// (typeof check: หน้า preview_fullmonth.html ไม่ได้โหลด store.js)
function gapMs(d){
  const c = (typeof devCfg === "function") ? devCfg(d) : null, m = c ? +c.intv_min : 0;
  return Math.max(GAP_MS, m > 0 ? m * 1.5 * 60000 : 0);
}

// แกน Y ปรับตามข้อมูล แต่ครอบช่วง 2–8°C เสมอ
function yRange(values){
  let lo = 0, hi = 12;
  values.forEach(v => { if(v != null){ if(v < lo) lo = v; if(v > hi) hi = v; } });
  return { lo: Math.floor(Math.min(lo, 0)), hi: Math.ceil(Math.max(hi, 12)) };
}
function gridStep(lo, hi){ const span = hi - lo; return Math.max(1, Math.ceil(span / 6)); }

function seriesPath(pts, key, x, y, gap){
  let p = "", prev = null; gap = gap || GAP_MS;
  pts.forEach(r => { const v = r[key]; if(v == null){ prev = null; return; }
    const cmd = (prev == null || r.ts - prev > gap) ? "M" : "L";
    p += cmd + x(r.ts).toFixed(1) + " " + y(v).toFixed(1) + " "; prev = r.ts; });
  return p;
}
function lastOf(pts, key){ for(let i = pts.length-1; i >= 0; i--) if(pts[i][key] != null) return pts[i]; return null; }

// จุดของกราฟ 24 ชม. = readings ที่บันทึกในชีต + "ค่าปัจจุบัน" (สัญญาณล่าสุดจากเครื่อง ~ทุก 1 นาที)
// ต่อท้าย -> ปลายเส้นตรงกับตัวเลขบนการ์ดหน้าหลักเสมอ ไม่ต้องรอแถวถัดไปของชีต (10–30 นาที)
function chartPts(d){
  const t1 = Date.now(), t0 = t1 - DAY_MS;
  const pts = (d.day || []).filter(r => r.ts >= t0 - 60000 && r.ts <= t1 + 60000);
  const lv = d.live;
  if(lv && lv.t && (lv.s1 != null || lv.s2 != null)){
    const lastTs = pts.length ? pts[pts.length-1].ts : 0;
    if(lv.t > lastTs + 60000 && lv.t >= t0 && lv.t <= t1 + 60000){
      const avg = (lv.s1 != null && lv.s2 != null) ? (lv.s1 + lv.s2) / 2 : (lv.s1 != null ? lv.s1 : lv.s2);
      pts.push({ ts: lv.t, s1: lv.s1, s2: lv.s2, avg, live: true });
    }
  }
  return pts;
}

function mainChart(d){
  const { w, h, ml, mr, mt, mb, pw, ph, fs, sw } = CHART;
  const t1 = Date.now(), t0 = t1 - DAY_MS;
  const pts = chartPts(d);
  if(!pts.length)                    // ยังโหลดไม่เสร็จ ≠ ไม่มีข้อมูล
    return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '"><text x="' + (w/2) + '" y="' + (h/2) +
      '" text-anchor="middle" font-size="' + (fs*1.3) + '" fill="var(--muted)">' +
      (d.id && d.day == null ? 'กำลังโหลดข้อมูล 24 ชม. …' : 'ยังไม่มีข้อมูลในช่วง 24 ชม. ที่ผ่านมา') + '</text></svg>';
  const vals = []; pts.forEach(r => vals.push(r.s1, r.s2, r.avg));
  const { lo, hi } = yRange(vals), step = gridStep(lo, hi);       // แกน Y ปรับตามข้อมูล (ไม่ล็อก)
  const x = ts => ml + pw * (ts - t0) / DAY_MS, y = v => mt + ph * (1 - (v - lo) / (hi - lo));
  let grid = "", yl = "";
  for(let v = lo; v <= hi + 0.001; v += step){ grid += '<line x1="' + ml + '" y1="' + y(v) + '" x2="' + (w-mr) + '" y2="' + y(v) + '" stroke="var(--line)"/>';
    yl += '<text x="' + (ml-5) + '" y="' + (y(v)+fs*0.36) + '" text-anchor="end" font-size="' + fs + '" fill="var(--muted)">' + v + '</text>'; }
  const lim = (v,t) => (v < lo || v > hi) ? "" : '<line x1="' + ml + '" y1="' + y(v) + '" x2="' + (w-mr) + '" y2="' + y(v) + '" stroke="var(--danger)" stroke-width="' + (1.2*sw) + '" stroke-dasharray="7 4"/><text x="' + (w-mr+4) + '" y="' + (y(v)+fs*0.36) + '" font-size="' + fs + '" font-weight="700" fill="var(--danger)">' + t + '</text>';
  const limit = lim(HI,"8°") + lim(LO,"2°");
  const times = CHART.xt, nt = times.length - 1; let xl = "";
  times.forEach((t,k) => { const xx = (ml + pw*k/nt).toFixed(1);
    if(k>0 && k<nt) xl += '<line x1="' + xx + '" y1="' + mt + '" x2="' + xx + '" y2="' + (h-mb) + '" stroke="var(--line)" stroke-opacity=".55"/>';
    xl += '<text x="' + xx + '" y="' + (h-fs*0.7) + '" text-anchor="' + (k===0?'start':k===nt?'end':'middle') + '" font-size="' + fs + '" fill="var(--muted)">' + t + '</text>'; });
  const end = (key,c) => { const r = lastOf(pts,key); return r ? '<circle cx="' + x(r.ts).toFixed(1) + '" cy="' + y(r[key]).toFixed(1) + '" r="' + (2.4*sw) + '" fill="' + c + '"/>' : ""; };
  const gap = gapMs(d);
  // เครื่องขาดการติดต่อ: ค่าสุดท้าย -> ตอนนี้ = "รอเครื่องส่ง" (ค่าที่วัดช่วงนี้อยู่ในเครื่อง ไม่ใช่หาย) — แรเงาให้เห็นว่ารออยู่
  let pend = "";
  const ci = d.id ? connInfo(d) : null;
  if(ci && ci.seen && !ci.online){
    const x0 = x(Math.max(pts[pts.length-1].ts, t0)), x1 = ml + pw;
    if(x1 - x0 > 2) pend = '<defs><pattern id="pendh" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="7" fill="var(--muted)" opacity=".22"/></pattern></defs>' +
      '<rect x="' + x0.toFixed(1) + '" y="' + mt + '" width="' + (x1 - x0).toFixed(1) + '" height="' + ph + '" fill="url(#pendh)"/>' +
      // ป้ายอยู่ขอบบนชิดขวา -> ช่วงสั้นแค่ไหนก็อ่านได้ ไม่ทับเส้นกราฟ
      '<text x="' + x1.toFixed(1) + '" y="' + (mt - 2) + '" text-anchor="end" font-size="' + (fs * 0.9).toFixed(1) + '" font-weight="600" fill="var(--muted)">รอข้อมูลจากเครื่อง ▾</text>';
  }
  return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="กราฟอุณหภูมิ 24 ชม.">' + grid + yl + xl + limit + pend +
    '<path d="' + seriesPath(pts,"s2",x,y,gap) + '" fill="none" stroke="var(--c-s2)" stroke-width="' + (1.3*sw) + '"/>' +
    '<path d="' + seriesPath(pts,"avg",x,y,gap) + '" fill="none" stroke="var(--c-avg)" stroke-width="' + (1.1*sw) + '" stroke-dasharray="4 3"/>' +
    '<path d="' + seriesPath(pts,"s1",x,y,gap) + '" fill="none" stroke="var(--accent)" stroke-width="' + (1.5*sw) + '"/>' +
    end("s2","var(--c-s2)") + end("avg","var(--c-avg)") + end("s1","var(--accent)") +
    '<g class="hoverlay" style="display:none"><line class="hvl" y1="' + mt + '" y2="' + (h-mb) + '" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/><circle class="hd2" r="3.1" fill="var(--c-s2)"/><circle class="hda" r="3.1" fill="var(--c-avg)"/><circle class="hd1" r="3.1" fill="var(--accent)"/></g>' +
    '<rect class="hit" x="' + ml + '" y="' + mt + '" width="' + pw + '" height="' + ph + '" fill="transparent" style="cursor:crosshair"/></svg>';
}

function wireChart(d){
  const svg = document.querySelector('#sheet .chart'); if(!svg) return;
  const ov = svg.querySelector('.hoverlay'); if(!ov) return;
  const vl = svg.querySelector('.hvl'), hd1 = svg.querySelector('.hd1'), hd2 = svg.querySelector('.hd2'), hda = svg.querySelector('.hda');
  const tip = document.getElementById('ctip'); if(!tip) return;
  const { w, ml, mr, pw, mt, ph } = CHART;
  const t1 = Date.now(), t0 = t1 - DAY_MS;
  const pts = chartPts(d); if(!pts.length) return;
  const vals = []; pts.forEach(r => vals.push(r.s1, r.s2, r.avg));
  const { lo, hi } = yRange(vals);
  const xOf = ts => ml + pw * (ts - t0) / DAY_MS, yOf = v => mt + ph * (1 - (v - lo) / (hi - lo));
  const show = cx => { const rc = svg.getBoundingClientRect();
    const vx = (cx - rc.left) / rc.width * w;                     // viewBox x
    const ts = t0 + DAY_MS * Math.max(0, Math.min(1, (vx - ml) / pw));
    let best = pts[0], bd = Infinity; pts.forEach(r => { const dd = Math.abs(r.ts - ts); if(dd < bd){ bd = dd; best = r; } });
    const X = xOf(best.ts); ov.style.display = ""; vl.setAttribute("x1",X); vl.setAttribute("x2",X);
    const put = (c,v) => { if(v==null){ c.style.display="none"; } else { c.style.display=""; c.setAttribute("cx",X); c.setAttribute("cy",yOf(v)); } };
    put(hd1,best.s1); put(hd2,best.s2); put(hda,best.avg);
    const dt = new Date(best.ts);
    let html = '<div class="tt">' + pad(dt.getHours()) + ':' + pad(dt.getMinutes()) + ' น. · ' + dt.getDate() + ' ' + THM[dt.getMonth()] + (best.live ? ' · ค่าปัจจุบัน' : '') + '</div>';
    if(best.s1 != null) html += '<div class="tr"><i style="background:var(--accent)"></i>S1<b>' + f1(best.s1) + '°</b></div>';
    if(best.s2 != null) html += '<div class="tr"><i style="background:var(--c-s2)"></i>S2<b>' + f1(best.s2) + '°</b></div>';
    if(best.avg != null) html += '<div class="tr"><i style="background:var(--c-avg)"></i>เฉลี่ย<b>' + f1(best.avg) + '°</b></div>';
    tip.innerHTML = html; tip.style.display = "block"; tip.style.left = Math.max(9, Math.min(91, X/w*100)) + "%"; };
  svg.addEventListener("mousemove", e => show(e.clientX));
  svg.addEventListener("mouseleave", () => { ov.style.display = "none"; tip.style.display = "none"; });
  svg.addEventListener("touchmove", e => { if(e.touches[0]) show(e.touches[0].clientX); }, { passive: true });
}

// ---- กราฟสรุปรายเดือน: md = [{day, av:[48] (อาจมี null), all:[ทุกค่าของวัน]}] ----
// ต่ำสุด–สูงสุดของวันใช้ "ทุกค่าที่วัด" (รวมวัดซ้ำ) ไม่ใช่แค่ค่าตรงเวลารอบ
function monthChart(md){
  const m = window.innerWidth <= 640;
  const w = m?480:1180, h = m?230:172, ml = 28, mr = m?18:30, mt = 12, mb = 22;
  const pw = w-ml-mr, ph = h-mt-mb, fs = m?12:10, n = md.length;
  const allv = []; md.forEach(r => (r.all || r.av).forEach(v => { if(v != null) allv.push(v); }));
  const { lo, hi } = yRange(allv), step = gridStep(lo, hi);
  const X = i => ml + (n>1 ? pw*i/(n-1) : pw/2), Y = v => mt + ph*(1-(v-lo)/(hi-lo));
  const band = '<rect x="' + ml + '" y="' + Y(HI).toFixed(1) + '" width="' + pw + '" height="' + (Y(LO)-Y(HI)).toFixed(1) + '" fill="var(--ok-soft)"/>';
  let grid = "", yl = "";
  for(let v = lo; v <= hi+0.001; v += step){ grid += '<line x1="' + ml + '" y1="' + Y(v) + '" x2="' + (w-mr) + '" y2="' + Y(v) + '" stroke="var(--line)"/>';
    yl += '<text x="' + (ml-5) + '" y="' + (Y(v)+fs*0.36).toFixed(1) + '" text-anchor="end" font-size="' + fs + '" fill="var(--muted)">' + v + '</text>'; }
  const lim = v => (v<lo||v>hi) ? "" : '<line x1="' + ml + '" y1="' + Y(v) + '" x2="' + (w-mr) + '" y2="' + Y(v) + '" stroke="var(--danger)" stroke-width="1.1" stroke-dasharray="6 4"/><text x="' + (w-mr+3) + '" y="' + (Y(v)+fs*0.36).toFixed(1) + '" font-size="' + fs + '" font-weight="700" fill="var(--danger)">' + v + '°</text>';
  const bw = Math.max(2.4, Math.min(m?7:9, pw/Math.max(1,n)*0.52));
  let bars = "", dots = "", avgp = "", started = false;
  md.forEach((r,i) => { const vv = (r.all || r.av).filter(v => v != null); if(!vv.length) return;
    const mn = Math.min(...vv), mx = Math.max(...vv), av = vv.reduce((a,b)=>a+b,0)/vv.length;
    const oos = mn < LO || mx > HI, xx = X(i).toFixed(1);
    bars += '<line x1="' + xx + '" y1="' + Y(mx).toFixed(1) + '" x2="' + xx + '" y2="' + Y(mn).toFixed(1) + '" stroke="' + (oos?'var(--danger)':'var(--accent)') + '" stroke-width="' + bw.toFixed(1) + '" stroke-linecap="round" opacity="' + (oos?'.92':'.5') + '"/>';
    avgp += (started?"L":"M") + xx + " " + Y(av).toFixed(1) + " "; started = true;
    dots += '<circle cx="' + xx + '" cy="' + Y(av).toFixed(1) + '" r="' + (m?2.3:1.9) + '" fill="' + (oos?'var(--danger)':'var(--c-avg)') + '"/>'; });
  const marks = [1]; for(let dd=5; dd<n; dd+=5) marks.push(dd); if(marks[marks.length-1] !== n) marks.push(n);
  let xl = ""; marks.forEach(dd => { const xx = X(dd-1).toFixed(1); xl += '<text x="' + xx + '" y="' + (h-fs*0.45) + '" text-anchor="middle" font-size="' + fs + '" fill="var(--muted)">' + dd + '</text>'; });
  return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="กราฟสรุปอุณหภูมิรายวันทั้งเดือน">' + band + grid + yl + lim(HI) + lim(LO) + bars + '<path d="' + avgp + '" fill="none" stroke="var(--c-avg)" stroke-width="1.3" opacity=".85"/>' + dots + xl + '</svg>';
}
