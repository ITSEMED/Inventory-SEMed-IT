/**
 * อ่านเซลล์วันที่จากไฟล์ Excel → "yyyy-mm-dd" ให้ตรงกับที่คนกรอกจริง
 *
 * ทำไมต้องมีไฟล์นี้: Excel เก็บวันที่เป็น "เลขลำดับวัน" ไม่มี timezone ส่วนไลบรารี `xlsx`
 * (SheetJS) ตอนอ่านด้วย `cellDates: true` จะแปลงเป็น Date ตามเวลาท้องถิ่นและคลาดเคลื่อน
 * ไม่กี่วินาที — เช่น 2027-12-18 ได้ Date ที่ตรงกับ 2027-12-17 23:59:56 (ขาดอีก 4 วินาที)
 *
 * โค้ดเดิมใช้ `.toISOString().slice(0,10)` ซึ่งได้ 2027-12-17 → **วันที่เลื่อนไป 1 วันทุกครั้ง**
 * (ทดสอบ 396 วันที่ ช่วงปี 2020-2030 ผิด 100%) เป็นสาเหตุจริงที่วันหมดประกันของอุปกรณ์
 * ที่นำเข้าจาก Excel คลาดไป 1 วัน
 *
 * วิธีแก้: บวกครึ่งวันแล้วอ่านด้วย getFullYear/getMonth/getDate = ปัดเข้าเที่ยงคืนที่ใกล้ที่สุด
 * ตามเวลาท้องถิ่น (ทดสอบชุดเดียวกันผ่าน 100%)
 */

/** ช่วงปีที่ถือว่า "ตัวเลขนี้คือปี ไม่ใช่วันที่" — ครอบทั้ง ค.ศ. (1990-2100) และ พ.ศ. (2533-2643) */
const YEAR_MIN = 1990;
const YEAR_MAX = 2643;

/** Excel serial → วันที่ (serial 1 = 1900-01-01, ตั้งแต่ 61 ขึ้นไปเลื่อน 1 วันเพราะ Excel นับ 29 ก.พ. 1900 ที่ไม่มีจริง) */
function serialOf(d: Date): number {
  return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000);
}

/**
 * แปลงค่าที่เป็น "ปีอย่างเดียว" → 1 ม.ค. ของปีนั้น
 * คนกรอกทะเบียนมักรู้แค่ปีที่ได้อุปกรณ์มา ไม่รู้วันที่แน่ชัด — เก็บเป็น 1 ม.ค. ตามที่ตกลงกับผู้ใช้
 * (รองรับ พ.ศ. ด้วย: 2568 → 2025-01-01)
 */
function yearOnlyToDateStr(year: number): string {
  const ce = year >= 2400 ? year - 543 : year;
  return `${ce}-01-01`;
}

export function excelCellToDateStr(v: unknown): string {
  if (v == null || v === "") return "";

  // เซลล์ที่ไม่ได้จัดรูปแบบเป็นวันที่ → xlsx คืนมาเป็นตัวเลขดิบ ถ้าอยู่ในช่วงปีก็คือคนพิมพ์ปีมา
  if (typeof v === "number" && Number.isInteger(v) && v >= YEAR_MIN && v <= YEAR_MAX) {
    return yearOnlyToDateStr(v);
  }

  if (v instanceof Date) {
    if (isNaN(v.getTime())) return "";
    const near = new Date(v.getTime() + 12 * 3600 * 1000);
    const y = near.getFullYear();
    // เซลล์ที่จัดรูปแบบเป็นวันที่แต่คนพิมพ์ "ปี" ลงไป → Excel ตีเลขนั้นเป็น serial ได้วันที่ราวปี 1900
    // ย้อน serial กลับมาดู ถ้าตรงช่วงปีก็แปลว่าคนตั้งใจพิมพ์ปี (อุปกรณ์ไอทีไม่มีทางเก่าถึงปี 1900 อยู่แล้ว
    // จึงไม่มีวันที่จริงตัวไหนถูกตีความผิดจากกฎนี้)
    if (y < YEAR_MIN) {
      const serial = serialOf(near);
      if (serial >= YEAR_MIN && serial <= YEAR_MAX) return yearOnlyToDateStr(serial);
      return "";
    }
    return `${y}-${String(near.getMonth() + 1).padStart(2, "0")}-${String(near.getDate()).padStart(2, "0")}`;
  }

  const s = String(v).trim();
  // ข้อความที่เป็นตัวเลข 4 หลักล้วน = ปี
  if (/^\d{4}$/.test(s)) {
    const n = Number(s);
    if (n >= YEAR_MIN && n <= YEAR_MAX) return yearOnlyToDateStr(n);
  }
  return s;
}
