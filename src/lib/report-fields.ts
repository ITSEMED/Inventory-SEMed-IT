/**
 * Helper บริสุทธิ์สำหรับ Custom Report Builder — parse ค่าที่เก็บเป็น free-text
 * ให้เป็นตัวเลขที่กรอง/เทียบได้ (RAM, อายุใช้งาน, วันเหลือประกัน)
 */

/**
 * แปลงค่า RAM (free-text) → จำนวน GB
 * รองรับ: "8 GB" / "8GB" / "16" / "8192 MB" / "DDR4 16GB" / "16GB DDR4 3200MHz"
 *        / "2x8GB" (=16) / "8+8" (=16) — โดยไม่หลงเลขจาก DDR2/3/4
 */
export function parseRamGB(ram: string | null | undefined): number | null {
  if (!ram) return null;
  // ตัด DDRx และความเร็ว MHz ออกก่อน กันเลขปน
  const s = String(ram).replace(/ddr\d+/gi, " ").replace(/\d+\s*mhz/gi, " ");

  // NxM เช่น "2x8" / "2 x 8GB" → คูณ (ผลเป็น GB)
  const mult = s.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i);
  if (mult) return Math.round(parseFloat(mult[1]) * parseFloat(mult[2]) * 10) / 10;

  // M+M เช่น "8+8" → บวก
  const sum = s.match(/(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)/);
  if (sum) return Math.round((parseFloat(sum[1]) + parseFloat(sum[2])) * 10) / 10;

  // เลขที่ติดหน่วย GB/MB ก่อน (แม่นสุด)
  const unit = s.match(/(\d+(?:\.\d+)?)\s*(gb|g|mb|m)\b/i);
  if (unit) {
    let n = parseFloat(unit[1]);
    if (/^m/i.test(unit[2])) n = n / 1024; // MB → GB
    return Math.round(n * 10) / 10;
  }

  // ไม่มีหน่วย → ใช้เลขแรก (หลังตัด DDR) เป็น GB
  const bare = s.match(/(\d+(?:\.\d+)?)/);
  if (!bare) return null;
  const n = parseFloat(bare[1]);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
}

/** อายุการใช้งานเป็นปี (จากวันที่ได้มา) — รับ now เพื่อให้ทดสอบได้ */
export function ageYearsOf(dateAdded: Date | string | null | undefined, now = Date.now()): number | null {
  if (!dateAdded) return null;
  const t = new Date(dateAdded).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.round(((now - t) / (365.25 * 86400000)) * 10) / 10;
}

/** จำนวนวันที่เหลือถึงวันหมดประกัน (ติดลบ = หมดแล้ว) — เทียบแบบตัดเวลา */
export function warrantyDaysOf(warrantyEnd: Date | string | null | undefined, now = Date.now()): number | null {
  if (!warrantyEnd) return null;
  const end = new Date(new Date(warrantyEnd).toDateString()).getTime();
  const today = new Date(new Date(now).toDateString()).getTime();
  if (!Number.isFinite(end)) return null;
  return Math.round((end - today) / 86400000);
}
