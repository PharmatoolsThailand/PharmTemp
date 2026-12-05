/* serial-log.js — ฟังข้อความจากเครื่องผ่านสาย USB (Web Serial) โดยไม่แฟลช
   ใช้ตอนเชื่อมต่อ (รู้ชื่อเครื่อง/รุ่น) · อ่านประวัติรีบูต · และหลังแฟลช (ยืนยันว่ารุ่นใหม่ทำงานแล้ว) */
const PTSER = (() => {
  // CH340 (บอร์ดฐาน), CP210x, FTDI, Espressif USB
  const FILTERS = [{ usbVendorId: 0x1a86 }, { usbVendorId: 0x10c4 }, { usbVendorId: 0x0403 }, { usbVendorId: 0x303a }];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const pick = () => navigator.serial.requestPort({ filters: FILTERS });

  // reset the board through the USB-serial lines, as esptool does: RTS pulls EN low, then releases it
  async function pulseReset(port) {
    await port.setSignals({ dataTerminalReady: false, requestToSend: true });
    await sleep(120);
    await port.setSignals({ dataTerminalReady: false, requestToSend: false });
  }

  // Firmware 2026.12+ answers "INFO" at once with one line PTINFO {json}.  Older firmware ignores it
  // and only tells its version and reset history at boot, so when the device stays silent it is
  // reset and its boot log is read instead.
  //   mode "ask"    : INFO first, reset only if silent (connect)
  //   mode "reset"  : reset at once and read the whole boot log (reset history)
  //   mode "listen" : no reset, no question; wait for the boot that is already happening (after a flash)
  async function readInfo(port, mode, onLine, maxMs) {
    const info = { fw: null, banner: false, boot: null, history: [], ptinfo: null, reset: false };
    await port.open({ baudRate: 115200 });
    const reader = port.readable.getReader();
    const dec = new TextDecoder();
    const t0 = Date.now();
    let buf = "", stop = false, powerAt = 0;

    const send = async s => {
      const w = port.writable.getWriter();
      try { await w.write(new TextEncoder().encode(s)); } finally { w.releaseLock(); }
    };
    const handle = line => {
      onLine(line);
      let m;
      if ((m = line.match(/=== PharmTemp firmware(?: (\S+))? ===/))) { info.banner = true; info.fw = m[1] || null; info.history = []; }
      else if ((m = line.match(/>> BOOT #(\d+)\s+\S+ = (.+)$/))) info.boot = { n: +m[1], reason: m[2].trim() };
      else if (/^\s+#\d+\s/.test(line)) info.history.push(line.trim());
      else if (/^BOOT power:/.test(line)) powerAt = Date.now();
      else if ((m = line.match(/^PTINFO (\{.*\})\s*$/))) {
        try { info.ptinfo = JSON.parse(m[1]); if (!info.fw) info.fw = info.ptinfo.fw; stop = true; } catch (e) {}
      }
    };
    const watch = setInterval(() => {
      const now = Date.now();
      if (now - t0 > maxMs) stop = true;
      // old firmware: no PTINFO ever comes — the boot log is complete shortly after "BOOT power"
      if (powerAt && info.banner && !info.fw && now - powerAt > 2500) stop = true;
      if (stop) reader.cancel().catch(() => {});
    }, 200);

    if (mode === "reset") { info.reset = true; pulseReset(port).catch(() => {}); }
    if (mode === "ask") {
      setTimeout(() => { send("\nINFO\n").catch(() => {}); }, 600);
      setTimeout(() => {
        if (!info.ptinfo && !info.banner) { info.reset = true; pulseReset(port).catch(() => {}); }
      }, 2500);
    }
    try {
      while (!stop) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, "");
          buf = buf.slice(i + 1);
          if (line.trim()) handle(line);
        }
      }
    } finally {
      clearInterval(watch);
      try { reader.releaseLock(); } catch (e) {}
      try { await port.close(); } catch (e) {}
    }
    return info;
  }

  return { pick, readInfo };
})();
