/* config.js — ค่าคงที่ทั้งระบบ (ช่วงอุณหภูมิมาตรฐาน, ชื่อเดือน, ขนาดกราฟ, URL ปลายทาง)
   แก้ช่วง 2–8°C หรือ URL ชีตได้ที่นี่ · ตั้งค่าในหน้าเว็บ (⚙) จะ override URL ต่อเครื่อง */
const LO = 2, HI = 8;                 // ช่วงอุณหภูมิที่ยอมรับ (°C)
const DAY_MS = 24 * 60 * 60 * 1000;   // หน้าต่างกราฟ 24 ชม.
const DAY_N = 288;                    // จำนวนจุดสูงสุดที่ขอจากชีต (24 ชม. @ ~5 นาที)

const THM  = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
const CMON = THM;
const MONTHS = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน",
                "กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];

// ไอคอนตู้เย็น (ใช้ซ้ำในการ์ด/แผนผัง)
const FRIDGE_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.2"/><line x1="6" y1="10" x2="18" y2="10"/><line x1="9" y1="5.5" x2="9" y2="7.5"/><line x1="9" y1="12.5" x2="9" y2="15"/></svg>';

// ปลายทาง Google Sheet (ฝังไว้ให้เชื่อมได้ทันที — เปลี่ยนได้ใน ⚙ ตั้งค่า)
// หมายเหตุ: บน host สาธารณะ URL นี้เห็นได้ใน source — ตั้ง CMD_KEY ใน Script Properties กันคนแปลกหน้าสั่งเครื่อง
const PT_DEFAULT_EXEC = "https://script.google.com/macros/s/AKfycbxr73cxWZH2z12IKc0COLq6vCeFHa9NLVB5_m0UfuQOQtwQpVcOzj0WDG6bTNblterx/exec";
// ชีตเดิมก่อนย้าย (5 ธ.ค. 2569) — เบราว์เซอร์ที่เคยบันทึก URL นี้ไว้ใน ⚙ ย้ายไปชีตใหม่เอง
const PT_OLD_EXEC = ["https://script.google.com/macros/s/AKfycby5KdtbJpuQnwW7Ptznuwqe37MS6RJF3iO3g_FMaybmAvdeZa_oqxgvA77lE5VvGAR-xA/exec"];
// รหัสสั่งงานฝังไว้ตามที่ผู้ดูแลเลือก (5 ธ.ค. 2569) — ใครเปิด source หน้านี้ได้ก็เห็น; เปลี่ยนรหัส = แก้ทั้งที่นี่และ CMD_KEY ใน Script Properties
const PT_DEFAULT_CMDKEY = "cfdhy2cxtkr4";
const PT_SCHEMA = 1;                 // เลขรุ่นโครงสร้าง bundle ที่เก็บบนชีต
const PT_KEEP_MONTHS = 12;            // ต้องตรงกับ KEEP_MONTHS ใน Apps Script — ชีตลบแท็บเดือนที่เก่ากว่านี้ทุกวันที่ 1
const ONLINE_MS = 20 * 60 * 1000;     // เห็นสัญญาณภายใน 20 นาที = ออนไลน์ (เครื่องรายงานตัวทุก 5 นาที -> พลาด 3 ครั้งติดขึ้นออฟไลน์)
                                      // ใช้กับ "การ์ด/ผัง" เท่านั้น — การแจ้งเตือนขาดการติดต่อเป็นของ server (SILENT_MIN 30 นาที) หน้าเว็บไม่เตือนเอง

// ---- กราฟ 24 ชม. (ขนาดปรับตามจอ) ----
const CHART = { w:1180, h:150, ml:28, mr:34, mt:12, mb:20, fs:8, sw:1 };
function setChartDims() {
  const m = window.innerWidth <= 640;
  if (m) Object.assign(CHART, { w:480, h:300, ml:32, mr:30, mt:14, mb:26, fs:13, sw:1.7,
    xt:["00:00","06:00","12:00","18:00","ตอนนี้"] });
  else   Object.assign(CHART, { w:1180, h:150, ml:28, mr:34, mt:12, mb:20, fs:8, sw:1,
    xt:["-24ชม.","-21","-18","-15","-12","-9","-6","-3","ตอนนี้"] });
  CHART.pw = CHART.w - CHART.ml - CHART.mr;
  CHART.ph = CHART.h - CHART.mt - CHART.mb;
}
setChartDims();

// ---- สีตามเกณฑ์ ----
const inR = v => v != null && v >= LO && v <= HI;
const cv  = v => (v == null ? 'var(--muted)' : (inR(v) ? 'var(--ok)' : 'var(--danger)'));   // เขียวในช่วง แดงนอกช่วง
const cvR = (a,b) => (a < LO || b > HI) ? 'var(--danger)' : 'var(--ok)';
