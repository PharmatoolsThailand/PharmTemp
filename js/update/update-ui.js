/* update-ui.js — หน้าจออัปเดต: เชื่อมต่อ -> ดูว่าเครื่องไหน รุ่นอะไร -> อัปเดต -> ยืนยันว่ารุ่นใหม่ทำงานแล้ว
   ประวัติการอัปเดตเก็บใน localStorage ของคอมเครื่องนี้ (ไว้ไล่ดูว่าทำครบทุกเครื่องหรือยัง) */
(() => {
  const $ = id => document.getElementById(id);
  const FW = window.PT_FW;
  const HKEY = "pt_upd_hist";
  let port = null, dev = null, busy = false;

  // ---------- small helpers ----------
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const logEl = $("log");
  function log(text) {
    logEl.textContent += String(text).replace(/\r/g, "") + (/\n$/.test(text) ? "" : "\n");
    const lines = logEl.textContent.split("\n");
    if (lines.length > 800) logEl.textContent = lines.slice(-700).join("\n");
    logEl.scrollTop = logEl.scrollHeight;
  }
  function status(text, kind) { const s = $("status"); s.textContent = text || ""; s.className = "status" + (kind ? " " + kind : ""); }
  function note(text, kind) { const n = $("devNote"); n.hidden = !text; n.textContent = text || ""; n.className = "note" + (kind ? " " + kind : ""); }
  function progress(pct, text) {
    $("prog").hidden = pct == null;
    if (pct == null) return;
    $("bar").style.width = Math.max(0, Math.min(100, pct)) + "%";
    $("progTxt").textContent = text || "";
  }
  function setBusy(b) {
    busy = b;
    $("btnConnect").disabled = b || !canRun();
    $("btnUpdate").disabled = b || !port;
    $("btnFull").disabled = b || !port;
    $("btnBootLog").disabled = b || !port;
  }
  const canRun = () => "serial" in navigator && !!FW;
  const when = t => new Date(t).toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

  // ---------- confirm (two buttons, no backdrop close) ----------
  function ask(title, text, yesLabel) {
    return new Promise(res => {
      $("cTitle").textContent = title; $("cText").textContent = text; $("cYes").textContent = yesLabel || "ยืนยัน";
      $("confirm").hidden = false;
      const done = v => { $("confirm").hidden = true; $("cYes").onclick = $("cNo").onclick = null; res(v); };
      $("cYes").onclick = () => done(true);
      $("cNo").onclick = () => done(false);
    });
  }

  // ---------- history (this computer only) ----------
  function loadHist() { try { return JSON.parse(localStorage.getItem(HKEY) || "[]"); } catch (e) { return []; } }
  function addHist(h) {
    const list = [h].concat(loadHist()).slice(0, 60);
    try { localStorage.setItem(HKEY, JSON.stringify(list)); } catch (e) {}
    renderHist();
  }
  function renderHist() {
    const list = loadHist();
    $("hist").innerHTML = list.length ? list.map(h =>
      "<tr><td>" + esc(when(h.t)) + "</td><td>" + esc(h.dev) + "</td><td>" + esc((h.from || "?") + " → " + h.to) +
      "</td><td class='" + (h.ok ? "ok" : "bad") + "'>" + esc(h.res) + "</td></tr>").join("")
      : "<tr><td colspan='4' class='muted'>ยังไม่มี</td></tr>";
  }

  // ---------- what the device told us ----------
  function showDevice(info) {
    const p = info.ptinfo;
    dev = {
      name: p ? p.dev : null, mac: p ? p.mac : null,
      fw: info.fw || (info.banner ? "ก่อน 2026.12" : null),
      wifi: p ? (p.wifi ? p.wifi + (p.online ? " · ออนไลน์" : " · ยังไม่ต่อ") : "ยังไม่ได้ตั้ง") : null,
      q: p ? p.q : null, heard: !!(p || info.banner),
    };
    $("devBox").hidden = false;
    $("dName").textContent = dev.name || (dev.heard ? "ไม่ทราบ (รุ่นเก่าไม่บอกชื่อ)" : "–");
    $("dFw").textContent = dev.fw || "อ่านไม่ได้";
    $("dWifi").textContent = dev.wifi || "–";
    $("dMac").textContent = dev.mac || "–";
    if (info.history.length) $("bootHist").textContent = (info.boot ? "บูตครั้งที่ " + info.boot.n + " · " + info.boot.reason + "\n\n" : "") + info.history.join("\n");

    const latest = dev.fw === FW.ver;
    $("btnUpdate").textContent = latest ? "อัปเดตซ้ำ" : "อัปเดต";
    if (!dev.heard) note("ไม่ได้ยินข้อความจากเครื่อง — ตรวจว่าเสียบสายที่บอร์ดฐานและเลือกพอร์ตถูก (ถ้าโปรแกรมในเครื่องเสีย ยังกดอัปเดตได้)", "");
    else if (latest) note("เครื่องนี้เป็นรุ่นล่าสุดแล้ว", "ok");
    else if (!p) note("รุ่นเก่าเก็บค่าที่ยังไม่ได้ส่งไว้ในหน่วยความจำที่หายเมื่อรีสตาร์ท — ถ้าเครื่องเน็ตหลุดอยู่ ให้รอให้ส่งค่าขึ้นชีตก่อน (ดูเวลาล่าสุดในแดชบอร์ด)", "");
    else if (p.q > 0) note("มีค่ารอส่ง " + p.q + " แถว — เก็บในหน่วยความจำถาวร อัปเดตแล้วไม่หาย", "ok");
    else note("", "");
  }

  async function readInfo(mode, maxMs) {
    log("— อ่านข้อความจากเครื่อง (" + mode + ") —");
    return PTSER.readInfo(port, mode, line => log(line), maxMs);
  }

  // ---------- actions ----------
  async function connect() {
    if (busy) return;
    try { port = await PTSER.pick(); }
    catch (e) { status(port ? "" : "ยังไม่ได้เลือกพอร์ต", ""); return; }
    setBusy(true); progress(null); note("", ""); $("devBox").hidden = true; $("bootHist").textContent = "–";
    status("กำลังอ่านข้อมูลเครื่อง… (เครื่องรุ่นเก่าจะรีสตาร์ท 1 ครั้ง)");
    try {
      const info = await readInfo("ask", 25000);
      showDevice(info);
      status(dev.heard ? "พร้อมอัปเดต" : "", "");
    } catch (e) {
      log(e.stack || e.message);
      status("เปิดพอร์ตไม่ได้ — ปิดโปรแกรมอื่นที่ใช้พอร์ตนี้อยู่ (Arduino IDE / Serial Monitor) แล้วลองใหม่", "bad");
      port = null;
    }
    setBusy(false);
  }

  async function flash(mode) {
    if (busy || !port) return;
    const name = (dev && dev.name) || "เครื่องนี้";
    const ok = mode === "full"
      ? await ask("ติดตั้งครั้งแรก — ลบทุกอย่าง?", "ลบ WiFi ชื่อเครื่อง ค่าตั้ง และค่าที่ค้างส่งทั้งหมดใน " + name + " แล้วติดตั้ง PharmTemp " + FW.ver + " ใหม่ ติดตั้งเสร็จต้องตั้ง WiFi ใหม่", "ลบและติดตั้ง")
      : await ask("อัปเดต " + name + "?", "เขียน PharmTemp " + FW.ver + " ลงเครื่อง (~2 นาที เครื่องหยุดวัดระหว่างนั้น) ห้ามถอดสายจนขึ้นว่าเสร็จ", "อัปเดต");
    if (!ok) return;
    setBusy(true); note("", "");
    const from = dev ? dev.fw : null, label = (dev && (dev.name || dev.mac)) || "ไม่ทราบชื่อ";
    status("กำลังเขียนเฟิร์มแวร์ — ห้ามถอดสาย");
    try {
      await PTFLASH.run(port, mode, { log, progress });
    } catch (e) {
      log(e.stack || e.message);
      if (e.code === "PARTITION") {
        status("เครื่องนี้ยังเป็นโครงสร้างหน่วยความจำแบบโรงงาน — ใช้ “ติดตั้งครั้งแรก” ในหัวข้อขั้นสูง (ยังไม่ได้เขียนอะไรลงเครื่อง)", "bad");
        addHist({ t: Date.now(), dev: label, from, to: FW.ver, ok: false, res: "ต้องติดตั้งครั้งแรก" });
      } else {
        status("เขียนไม่สำเร็จ: " + e.message + " — กดอัปเดตอีกครั้งได้เลย เครื่องกู้ได้เสมอ (ระหว่างนี้ถ้าเขียนไม่ครบ เครื่องจะยังไม่ทำงาน)", "bad");
        addHist({ t: Date.now(), dev: label, from, to: FW.ver, ok: false, res: "ไม่สำเร็จ" });
      }
      progress(null); setBusy(false); return;
    }
    status("เขียนเสร็จ — รอเครื่องเริ่มทำงานและต่อ WiFi (ไม่เกิน 45 วินาที)…");
    let info = null;
    try { info = await readInfo("listen", 45000); } catch (e) { log(e.message); }
    const p = info && info.ptinfo;
    if (p && p.fw === FW.ver) {
      showDevice(info);
      const wifi = p.wifi ? (p.online ? "ต่อ WiFi " + p.wifi + " แล้ว" : "ยังต่อ WiFi " + p.wifi + " ไม่ได้ (จะลองเองต่อ)") : "ยังไม่ได้ตั้ง WiFi — กดปุ่ม Switch ค้าง 5 วินาทีเพื่อตั้ง";
      status("✓ " + p.dev + " ใช้รุ่น " + FW.ver + " แล้ว · " + wifi + " — ถอดสาย แล้วเสียบเครื่องถัดไป", "ok");
      addHist({ t: Date.now(), dev: p.dev + (mode === "full" ? " (ติดตั้งใหม่)" : ""), from, to: FW.ver, ok: true, res: "สำเร็จ" });
    } else {
      status("เขียนสำเร็จ แต่ยังไม่ได้ยินเครื่องตอบรุ่นใหม่ — ดูที่จอเครื่อง ถ้าขึ้นหน้าวัดอุณหภูมิปกติถือว่าใช้ได้ (หรือกดเชื่อมต่อใหม่เพื่อตรวจ)", "bad");
      addHist({ t: Date.now(), dev: label, from, to: FW.ver, ok: false, res: "เขียนแล้ว ยังไม่ยืนยัน" });
    }
    progress(null); setBusy(false);
  }

  async function bootLog() {
    if (busy || !port) return;
    setBusy(true); status("กำลังรีสตาร์ทเครื่องเพื่ออ่านประวัติรีบูต…");
    try {
      const info = await readInfo("reset", 30000);
      showDevice(info);
      $("bootHist").textContent = info.history.length
        ? (info.boot ? "บูตครั้งที่ " + info.boot.n + " · " + info.boot.reason + "\n\n" : "") + info.history.join("\n")
        : "เครื่องไม่ได้ส่งประวัติรีบูตมา";
      status("อ่านประวัติรีบูตแล้ว", "ok");
    } catch (e) { log(e.message); status("อ่านไม่ได้: " + e.message, "bad"); }
    setBusy(false);
  }

  // ---------- tabs: WiFi | USB (remembered on this computer) ----------
  function tab(t) {
    $("wifiCard").hidden = t !== "wifi"; $("usbCard").hidden = t !== "usb";
    $("tabWifi").classList.toggle("on", t === "wifi"); $("tabUsb").classList.toggle("on", t === "usb");
    try { localStorage.setItem("pt_upd_tab", t); } catch (e) {}
  }

  // ---------- init ----------
  let t0 = "wifi"; try { t0 = localStorage.getItem("pt_upd_tab") === "usb" ? "usb" : "wifi"; } catch (e) {}
  tab(t0); $("tabWifi").onclick = () => tab("wifi"); $("tabUsb").onclick = () => tab("usb");
  window.PTUPD = { log, addHist, ask };                // lan.js (WiFi) shares the log, history and confirm box
  if (FW) PTLAN.init();
  if (!("serial" in navigator)) $("noSerial").hidden = false;
  if (!FW) $("noFw").hidden = false;
  else { $("fwVer").textContent = FW.ver; $("fwBuilt").textContent = "สร้าง " + FW.built; }
  $("btnConnect").onclick = connect;
  $("btnUpdate").onclick = () => flash("update");
  $("btnFull").onclick = () => flash("full");
  $("btnBootLog").onclick = bootLog;
  window.addEventListener("beforeunload", e => { if (busy) { e.preventDefault(); e.returnValue = ""; } });
  setBusy(false);
  renderHist();
  if (canRun()) PTFLASH.lib().catch(e => status(e.message, "bad"));
})();
