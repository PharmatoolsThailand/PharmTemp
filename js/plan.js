/* plan.js — มุมมองแผนผังห้อง: ตารางปรับขนาดตามจำนวนตู้, จำตำแหน่งที่ลากต่อห้อง (0..1), ลากจัดวาง */

// grid ปรับอัตโนมัติ: ตู้ย่อขนาดตามจำนวน เพื่อให้ห้องที่มี 4–5 ตู้เรียงแถวเดียวไม่ทับกัน
function planGrid(n){ n = Math.max(1, n);
  const m = matchMedia("(max-width:640px)").matches;
  if(!m){ const cols = Math.min(4, n); return { m:false, cols, rows: Math.ceil(n/cols), gap:12, top:42, bot:52, vgap:22 }; }
  const rows = n <= 5 ? 1 : Math.ceil(n/5);
  return { m:true, cols: Math.min(5, Math.ceil(n/rows)), rows, gap:6, top:28, bot:44, vgap:16 };
}
const unitKey = gi => "pt_map2_g" + gi;               // v2: ตำแหน่งเก็บเป็นเศษส่วน 0..1
function getLayout(gi){ try{ return JSON.parse(localStorage.getItem(unitKey(gi))) || {}; }catch(e){ return {}; } }
function saveLayout(gi, o){ try{ localStorage.setItem(unitKey(gi), JSON.stringify(o)); }catch(e){} try{ PTSYNC.push("layout"); }catch(e){} }
function roomRows(gi){ try{ const v = parseInt(localStorage.getItem("pt_rows_g"+gi)); return v > 0 ? v : 0; }catch(e){ return 0; } }
function saveRoomRows(gi, v){ try{ v > 0 ? localStorage.setItem("pt_rows_g"+gi, v) : localStorage.removeItem("pt_rows_g"+gi); }catch(e){} try{ PTSYNC.push("layout"); }catch(e){} }
function autoPos(idx, G){ const c = idx % G.cols, r = Math.floor(idx / G.cols);
  return { x: G.cols > 1 ? c/(G.cols-1) : 0.5, y: G.rows > 1 ? Math.min(1, r/(G.rows-1)) : 0 }; }
function tpos(p, G){ return "left:calc((100% - var(--tw)) * " + p.x + ");top:calc(" + G.top + "px + (100% - var(--th) - " + G.top + "px - " + G.bot + "px) * " + p.y + ")"; }

function fitPlan(G){ const plan = document.querySelector("#groups .plan"); if(!plan) return;
  const tiles = plan.querySelectorAll(".ftile");
  if(!G.m){ plan.style.removeProperty("--tw"); plan.style.removeProperty("--th");
    tiles.forEach(t => { t.classList.remove("md","sm"); t.classList.add("lg"); });
    plan.style.height = (G.top + G.bot + G.rows*96 + (G.rows-1)*G.vgap) + "px"; return; }
  const pw = plan.clientWidth;
  const w = Math.max(54, Math.min(104, Math.floor((pw - (G.cols-1)*G.gap) / G.cols)));
  const cls = w >= 86 ? "lg" : (w >= 66 ? "md" : "sm"), hh = cls === "lg" ? 86 : (cls === "md" ? 80 : 66);
  plan.style.setProperty("--tw", w + "px"); plan.style.setProperty("--th", hh + "px");
  plan.style.height = (G.top + G.bot + G.rows*hh + (G.rows-1)*G.vgap) + "px";
  tiles.forEach(t => { t.classList.remove("lg","md","sm"); t.classList.add(cls); });
}

function wireTiles(gi){
  const plan = document.querySelector("#groups .plan"); if(!plan) return;
  const G = planGrid(groups[gi].fridges.length), TOPPAD = G.top, BOT = G.bot;
  plan.querySelectorAll(".ftile").forEach(t => {
    const fi = +t.dataset.f; let drag = false, sx, sy, ox, oy, moved = false;
    t.onclick = () => { if(!editMap && !moved) openDetail(groups[gi], groups[gi].fridges[fi]); };
    t.onpointerdown = e => { if(!editMap) return; drag = true; moved = false; sx = e.clientX; sy = e.clientY; ox = t.offsetLeft; oy = t.offsetTop;
      t.style.zIndex = 20; t.setPointerCapture(e.pointerId); e.preventDefault(); };
    t.onpointermove = e => { if(!drag) return;
      let nx = ox + (e.clientX - sx), ny = oy + (e.clientY - sy);
      nx = Math.max(0, Math.min(plan.clientWidth - t.offsetWidth, nx));
      ny = Math.max(TOPPAD, Math.min(plan.clientHeight - t.offsetHeight - BOT, ny));
      t.style.left = nx + "px"; t.style.top = ny + "px";
      if(Math.abs(e.clientX-sx) > 4 || Math.abs(e.clientY-sy) > 4) moved = true; };
    t.onpointerup = () => { if(!drag) return; drag = false; t.style.zIndex = "";
      const availX = plan.clientWidth - t.offsetWidth, availY = plan.clientHeight - t.offsetHeight - TOPPAD - BOT;
      const fx = availX > 0 ? t.offsetLeft/availX : 0, fy = availY > 0 ? (t.offsetTop-TOPPAD)/availY : 0;
      const lay = getLayout(gi); lay[fi] = { x: +fx.toFixed(4), y: +Math.max(0,Math.min(1,fy)).toFixed(4) }; saveLayout(gi, lay);
      setTimeout(() => { moved = false; if(editMap) render(); }, 0); };
  });
}
