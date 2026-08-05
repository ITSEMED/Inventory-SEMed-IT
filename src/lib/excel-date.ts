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
export function excelCellToDateStr(v: unknown): string {
  if (v == null || v === "") return "";
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return "";
    const near = new Date(v.getTime() + 12 * 3600 * 1000);
    return `${near.getFullYear()}-${String(near.getMonth() + 1).padStart(2, "0")}-${String(near.getDate()).padStart(2, "0")}`;
  }
  return String(v).trim();
}
