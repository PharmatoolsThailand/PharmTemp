/* config.js — ค่าคงที่ของแอพแจ้งเตือน (PWA แยก · รับแจ้งเตือนอย่างเดียว ไม่สั่งงานเครื่อง)
   ดึงค่าสดจาก Google Sheet (Apps Script) ตัวเดียวกับ dashboard · ไม่ต้องใช้ CMD_KEY เพราะอ่านอย่างเดียว */

const EXEC_URL_DEFAULT = "https://script.google.com/macros/s/AKfycbxr73cxWZH2z12IKc0COLq6vCeFHa9NLVB5_m0UfuQOQtwQpVcOzj0WDG6bTNblterx/exec";

const LO = 2, HI = 8;                       // ช่วงอุณหภูมิมาตรฐาน °C (เครื่องที่ตั้งเกณฑ์เองใช้ค่าจาก Devices)
const ONLINE_MS = 20 * 60 * 1000;           // เงียบเกินนี้ = ขาดการติดต่อ (เครื่องรายงานทุก ~5 นาที → พลาด 3 ครั้ง)
const POLL_MS_DEFAULT = 30 * 1000;          // รอบดึงข้อมูลขณะเปิดแอพ (Apps Script ช้า 2–50 วิ จึงกันยิงซ้อน)
const FEED_MAX = 300;                       // เก็บประวัติแจ้งเตือนล่าสุดกี่รายการ

const THM = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];

const LS = { exec:"alrt_exec", poll:"alrt_poll", sound:"alrt_sound",
             feed:"alrt_feed", prev:"alrt_prev" };

// สถานะรวมทั้งแอพ (แชร์ข้ามไฟล์ตามแนว classic script — ไม่ใช่ ES Module)
const AL = { live:{}, devices:{}, now:0, feed:[], prev:{}, timer:0, busy:false, lastSync:0, lastErr:"", _actx:null };

function cfgGet(k, d){ try{ const v = localStorage.getItem(k); return v==null ? d : v; }catch(e){ return d; } }
function cfgSet(k, v){ try{ localStorage.setItem(k, v); }catch(e){} }
function execUrl(){ return (cfgGet(LS.exec,"").trim()) || EXEC_URL_DEFAULT; }
function pollMs(){ const n = +cfgGet(LS.poll, 0) * 1000; return n >= 15000 ? n : POLL_MS_DEFAULT; }
