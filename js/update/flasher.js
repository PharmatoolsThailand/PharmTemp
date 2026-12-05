/* flasher.js — เขียนเฟิร์มแวร์ลงเครื่องผ่านสาย USB ด้วย esptool-js (ไลบรารีของ Espressif)
   อัปเดต       = เขียนเฉพาะโปรแกรม (0x10000) + ตัวเลือกพาร์ทิชันที่บูต (0xE000)
                  -> NVS (WiFi, ชื่อเครื่อง, ค่าตั้ง, คีย์เครื่อง) และไฟล์ค่าที่ค้างส่งไม่ถูกแตะ
   ติดตั้งครั้งแรก = ลบทั้งชิป แล้วเขียน bootloader + ตารางพาร์ทิชัน + โปรแกรม */
const PTFLASH = (() => {
  // = the ROM's own 115200, so esptool-js never changes speed: in a browser that means closing and
  // reopening the port, and on Windows the reopen raises DTR/RTS — through the carrier's auto-reset
  // circuit that restarted the chip into its normal program, the flasher stub was gone and the next
  // command failed ("Unable to verify flash chip connection … Serial data stream stopped", 2026-12-05,
  // 5 tries).  Costs ~1.5 min per device instead of ~45 s.  (esptool on the command line changes speed
  // without reopening, so 230400 works there.)
  const BAUD = 115200;
  let libWait = null;
  function lib() {
    if (window.ESPTOOL) return Promise.resolve(window.ESPTOOL);
    if (!libWait) libWait = new Promise((res, rej) => {
      window.addEventListener("esptool-ready", () => res(window.ESPTOOL), { once: true });
      setTimeout(() => rej(new Error("โหลดตัวเขียนเฟิร์มแวร์ (esptool-js) ไม่สำเร็จ — ตรวจว่าคอมต่ออินเทอร์เน็ต")), 20000);
    });
    return libWait;
  }
  const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const md5 = u8 => CryptoJS.MD5(CryptoJS.lib.WordArray.create(u8)).toString();
  const sameBytes = (a, b) => a.length >= b.length && b.every((x, i) => a[i] === x);

  // mode: "update" | "full" ; ui: { log(text), progress(pct, text) }
  async function run(port, mode, ui) {
    const { ESPLoader, Transport } = await lib();
    if (typeof CryptoJS === "undefined") throw new Error("โหลดตัวตรวจไฟล์ (crypto-js) ไม่สำเร็จ — ตรวจว่าคอมต่ออินเทอร์เน็ต");
    const fw = window.PT_FW;
    const part = { app: fromB64(fw.app), bootApp0: fromB64(fw.bootApp0), bootloader: fromB64(fw.bootloader), table: fromB64(fw.partitions) };
    const terminal = { clean() {}, writeLine: s => ui.log(s), write: s => ui.log(s) };
    const transport = new Transport(port, false);
    const loader = new ESPLoader({ transport, baudrate: BAUD, terminal });
    try {
      ui.progress(0, "กำลังเข้าโหมดเขียนโปรแกรม…");
      await loader.main("default_reset");
      if (loader.chip.CHIP_NAME !== "ESP32") throw new Error("ชิปนี้ไม่ใช่ ESP32 แบบของเครื่อง PharmTemp (" + loader.chip.CHIP_NAME + ")");
      if (mode === "update") {
        // the program only fits where OUR partition table says; a factory-firmware device has another one
        const table = await loader.readFlash(0x8000, part.table.length);
        if (!sameBytes(table, part.table)) { const e = new Error("PARTITION"); e.code = "PARTITION"; throw e; }
      }
      const files = mode === "full"
        ? [{ address: 0x1000, data: part.bootloader }, { address: 0x8000, data: part.table },
           { address: 0xe000, data: part.bootApp0 }, { address: 0x10000, data: part.app }]
        : [{ address: 0xe000, data: part.bootApp0 }, { address: 0x10000, data: part.app }];
      const total = files.reduce((s, f) => s + f.data.length, 0);
      const done = files.map((f, i) => files.slice(0, i).reduce((s, g) => s + g.data.length, 0));
      await loader.writeFlash({
        fileArray: files, flashMode: "keep", flashFreq: "keep", flashSize: "keep",
        eraseAll: mode === "full", compress: true,
        reportProgress: (i, written, size) => {
          const pct = Math.round((done[i] + (size ? written / size : 1) * files[i].data.length) / total * 100);
          ui.progress(Math.min(99, pct), "กำลังเขียน… " + pct + "%");
        },
        calculateMD5Hash: md5,               // esptool re-reads each part and compares -> "Hash of data verified"
      });
      ui.progress(100, "เขียนครบและตรวจแล้วตรงกัน — กำลังเริ่มเครื่องใหม่");
      await loader.after("hard_reset");
    } finally {
      try { await transport.disconnect(); } catch (e) {}
    }
  }

  return { run, lib };
})();
