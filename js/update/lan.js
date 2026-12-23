/* lan.js — อัปเดตผ่าน WiFi: โน้ตบุ๊กเครื่องนี้ส่งไฟล์ตรงถึงเครื่องวัด (ไฟล์ไม่ขึ้นเว็บไหนเลย)
   1 รายชื่อเครื่อง + IP จากชีต  2 เช็กว่าติดต่อเครื่องได้ (http://IP:8080/ota)
   3 สั่ง OTA ผ่านชีต -> เครื่องเปิดรับไฟล์ 15 นาที (รับคำสั่งรอบ poll ≤ 5 นาที)
   4 ส่งไฟล์ + ลายเซ็น -> เครื่องตรวจลายเซ็นแล้วรีสตาร์ต  5 รุ่นใหม่ส่งชีตได้ = สถานะ ok (ไม่ได้ใน 15 นาที เครื่องกลับรุ่นเดิมเอง) */
const PTLAN = (() => {
  const $ = id => document.getElementById(id);
  const PORT = 8080, ARM_WAIT = 7 * 60000, CONFIRM_WAIT = 18 * 60000;
  const FAIL = { closed: "เครื่องยังไม่เปิดรับไฟล์", probation: "เครื่องยังทดสอบรุ่นก่อนหน้าไม่เสร็จ (รอ 15 นาที)",
    signature: "ลายเซ็นไม่ผ่าน — ไฟล์นี้ไม่ได้เซ็นด้วยคีย์ของโน้ตบุ๊กที่เก็บเฟิร์มแวร์", file: "ไม่ใช่ไฟล์โปรแกรมของเครื่อง",
    size: "ไฟล์ไม่ครบ", request: "คำขอไม่ถูกต้อง", slot: "เตรียมพื้นที่เขียนไม่ได้", write: "เขียนหน่วยความจำไม่สำเร็จ",
    check: "ไฟล์เสีย (ตรวจค่าไม่ผ่าน)", cut: "การส่งขาดกลางทาง" };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ls = k => { try { return (localStorage.getItem(k) || "").trim(); } catch (e) { return ""; } };
  const exec = () => { const s = ls("pt_exec"); return s && PT_OLD_EXEC.indexOf(s) < 0 ? s : PT_DEFAULT_EXEC; };   // เหมือนแดชบอร์ด
  const key = () => ls("pt_cmdkey") || PT_DEFAULT_CMDKEY;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const mmss = ms => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  const ui = () => window.PTUPD || { log() {}, addHist() {}, ask: async () => true };
  let devs = [], busy = false, FW = null;

  async function getJson(url, ms) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 20000);
    try { const r = await fetch(url, { signal: c.signal }); const s = await r.text();
      if (!s || s[0] === "<") throw new Error("html"); return JSON.parse(s); }
    finally { clearTimeout(t); }
  }
  const devUrl = d => "http://" + d.ip + ":" + PORT + "/ota";
  const probe = d => d.ip ? getJson(devUrl(d), 4000).catch(() => null) : Promise.resolve(null);
  const sheet = () => getJson(exec() + "?action=state&lite=1", 30000);

  // ---------- รายชื่อเครื่อง ----------
  function rowState(d) {
    if (d.msg) return { c: d.msgC || "", t: d.msg };
    if (!d.ip) return { c: "bad", t: "ชีตยังไม่รู้ IP ของเครื่อง" };
    if (d.st === undefined) return { c: "", t: "กำลังตรวจ…" };
    if (!d.st) return { c: "bad", t: "ติดต่อไม่ได้ — ต้องอยู่ WiFi วงเดียวกัน" };
    if (d.st.fw === FW.ver) return { c: "ok", t: "✓ เป็นรุ่นนี้แล้ว" };
    return { c: "ok", t: "ติดต่อได้" };
  }
  const canPick = d => !!d.st && d.st.fw !== FW.ver && d.st.dev === d.id;
  function render() {
    const tb = $("lanRows"); if (!tb) return;
    tb.innerHTML = devs.length ? devs.map((d, i) => { const s = rowState(d);
      return "<tr><td><input type='checkbox' data-i='" + i + "'" + (d.pick ? " checked" : "") + (busy || !canPick(d) ? " disabled" : "") + "></td>" +
        "<td>" + esc(d.id) + "</td><td>" + esc((d.st && d.st.fw) || d.fw || "–") + "</td><td class='mono'>" + esc(d.ip || "–") + "</td>" +
        "<td class='" + s.c + "'>" + esc(s.t) + "</td></tr>"; }).join("")
      : "<tr><td colspan='5' class='muted'>ยังไม่มีเครื่องในชีต</td></tr>";
    tb.querySelectorAll("input[data-i]").forEach(cb => cb.onchange = () => { devs[+cb.dataset.i].pick = cb.checked; buttons(); });
    buttons();
  }
  function buttons() {
    $("lanReload").disabled = busy;
    $("lanGo").disabled = busy || !FW || !FW.appSig || !devs.some(d => d.pick && canPick(d));
  }
  function status(t, c) { const s = $("lanStatus"); s.textContent = t || ""; s.className = "status" + (c ? " " + c : ""); }

  async function load() {
    if (busy) return;
    busy = true; buttons(); status("กำลังโหลดรายชื่อเครื่องจากชีต…");
    try {
      const st = await sheet(), dv = st.devices || {};
      devs = Object.keys(dv).sort().map(id => ({ id, ip: String(dv[id].ip || ""), fw: String(dv[id].fw || ""), pick: false }));
      render(); status("");
      await Promise.all(devs.map(async d => { d.st = await probe(d); if (d.st && d.st.dev !== d.id) d.msg = "IP นี้ตอนนี้เป็นเครื่อง " + d.st.dev, d.msgC = "bad"; render(); }));
    } catch (e) { status("อ่านรายชื่อจากชีตไม่ได้: " + e.message, "bad"); }
    busy = false; render();
  }

  // ---------- อัปเดต 1 เครื่อง ----------
  function send(d, onPct) {
    const bin = Uint8Array.from(atob(FW.app), c => c.charCodeAt(0));
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest();
      x.open("POST", devUrl(d));                 // metadata rides in headers: the device's raw-upload path ignores URL query args
      x.setRequestHeader("Content-Type", "text/plain");
      x.setRequestHeader("x-ota-ver", FW.ver);
      x.setRequestHeader("x-ota-size", bin.length);
      x.setRequestHeader("x-ota-sig", FW.appSig);
      x.upload.onprogress = e => { if (e.lengthComputable) onPct(Math.round(e.loaded * 100 / e.total)); };
      x.onload = () => { const t = String(x.responseText || "");
        if (x.status === 200 && t.indexOf("OK ") === 0) res(); else { const k = t.replace(/^FAIL /, "").trim(); rej(new Error(FAIL[k] || t || ("HTTP " + x.status))); } };
      x.onerror = () => rej(new Error("ส่งไฟล์ไม่สำเร็จ (การเชื่อมต่อขาด)"));
      x.timeout = 180000; x.ontimeout = () => rej(new Error("ส่งไฟล์นานเกินไป (สัญญาณอ่อน?)"));
      x.send(new Blob([bin], { type: "text/plain" }));
    });
  }
  async function updateOne(d) {
    const line = t => { d.msg = t; d.msgC = ""; render(); };
    let s = await probe(d);
    if (!s) throw new Error("ติดต่อเครื่องไม่ได้ — โน้ตบุ๊กกับเครื่องวัดต้องอยู่ WiFi วงเดียวกัน");
    if (s.dev !== d.id) throw new Error("IP " + d.ip + " เป็นเครื่อง " + s.dev);
    const from = s.fw;
    if (!s.armed) {
      const r = await getJson(exec() + "?action=cmd&device=" + encodeURIComponent(d.id) + "&cmd=OTA&key=" + encodeURIComponent(key()), 30000);
      if (!r.ok) throw new Error(r.error === "DENIED" ? "รหัสสั่งงานไม่ถูกต้อง" : r.error === "NO_CMD_KEY" ? "ชีตยังไม่ได้ตั้งรหัสสั่งงาน" : "ส่งคำสั่งไม่สำเร็จ: " + r.error);
      ui().log(d.id + ": ส่งคำสั่ง OTA ผ่านชีตแล้ว");
      const t0 = Date.now();
      for (;;) {
        line("รอเครื่องรับคำสั่งจากชีต (ไม่เกิน ~5 นาที) · " + mmss(Date.now() - t0));
        await wait(5000);
        s = await probe(d);
        if (s && s.armed) break;
        if (Date.now() - t0 > ARM_WAIT) throw new Error("เครื่องไม่รับคำสั่งภายใน 7 นาที (เครื่องติดต่อชีตไม่ได้?)");
      }
    }
    await send(d, p => line("กำลังส่งไฟล์ " + p + "%"));
    ui().log(d.id + ": ส่งไฟล์ครบ ลายเซ็นผ่าน -> รีสตาร์ต");
    const t1 = Date.now(); let lastSheet = 0;
    for (;;) {
      await wait(4000);
      s = await probe(d);
      if (s && s.fw === FW.ver && s.st.indexOf("ok ") === 0) return from;
      if (s && s.fw !== FW.ver && s.st.indexOf("back ") === 0) throw new Error("รุ่นใหม่ติดต่อชีตไม่ได้ เครื่องกลับไปใช้รุ่นเดิมแล้ว");
      if (!s && Date.now() - lastSheet > 30000) {          // IP ใหม่หลังรีสตาร์ต -> ดูจากชีตแทน
        lastSheet = Date.now();
        try { const lv = ((await sheet()).live || {})[d.id] || {}; if (String(lv.ota || "") === "ok " + FW.ver) return from; } catch (e) {}
      }
      if (Date.now() - t1 > CONFIRM_WAIT) throw new Error("ไม่ได้รับการยืนยันจากเครื่องภายใน 18 นาที — ดูสถานะในแดชบอร์ด");
      line(!s ? "เครื่องกำลังรีสตาร์ต… · " + mmss(Date.now() - t1)
        : s.fw === FW.ver ? "บูตรุ่นใหม่แล้ว · รอยืนยันกับชีต · " + mmss(Date.now() - t1) : "รอเครื่องบูต… · " + mmss(Date.now() - t1));
    }
  }
  async function run() {
    const todo = devs.filter(d => d.pick && canPick(d)); if (!todo.length || busy) return;
    if (!(await ui().ask("อัปเดตผ่าน WiFi " + todo.length + " เครื่อง ?",
      "เป็นรุ่น " + FW.ver + " — " + todo.map(d => d.id).join(", ") + " · เครื่องวัดต่อระหว่างรอ หยุดแค่ช่วงรีสตาร์ต ~30 วินาที · ค่าตั้ง WiFi และค่าที่ค้างส่งอยู่ครบ · รุ่นใหม่ที่ส่งชีตไม่ได้จะกลับรุ่นเดิมเอง", "อัปเดต"))) return;
    busy = true; render(); let ok = 0;
    for (const d of todo) {
      try { const from = await updateOne(d); ok++; d.msg = "✓ อัปเดตเป็น " + FW.ver + " สำเร็จ"; d.msgC = "ok"; d.pick = false;
        d.st = await probe(d); ui().addHist({ t: Date.now(), dev: d.id, from, to: FW.ver, ok: true, res: "สำเร็จ (WiFi)" }); }
      catch (e) { d.msg = "✗ " + e.message; d.msgC = "bad"; ui().log(d.id + ": " + e.message);
        ui().addHist({ t: Date.now(), dev: d.id, from: (d.st && d.st.fw) || d.fw, to: FW.ver, ok: false, res: e.message }); }
      render();
    }
    busy = false; render();
    status(ok === todo.length ? "✓ อัปเดตครบ " + ok + " เครื่อง" : "อัปเดตสำเร็จ " + ok + " จาก " + todo.length + " เครื่อง", ok === todo.length ? "ok" : "bad");
  }
  function init() {
    FW = window.PT_FW;
    if (!FW || !FW.appSig) { status("ไฟล์เฟิร์มแวร์ชุดนี้ไม่มีลายเซ็น — สร้างใหม่ด้วย tools/make-fw-release.js", "bad"); return; }
    $("lanReload").onclick = load;
    $("lanGo").onclick = run;
    window.addEventListener("beforeunload", e => { if (busy) { e.preventDefault(); e.returnValue = ""; } });
    load();
  }
  return { init, load, updateOne, probe, rowState, canPick, _set: (d, f) => { devs = d; FW = f; } };
})();
