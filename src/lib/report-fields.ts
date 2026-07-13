/**
 * Helper บริสุทธิ์สำหรับ Custom Report Builder — parse ค่าที่เก็บเป็น free-text
 * ให้เป็นตัวเลขที่กรอง/เทียบได้ (RAM, อายุใช้งาน, วันเหลือประกัน)
 */

/** แปลงค่า RAM (free-text เช่น "8 GB" / "8GB" / "8192 MB" / "16") → จำนวน GB */
export function parseRamGB(ram: string | null | undefined): number | null {
  if (!ram) return null;
  const m = String(ram).match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return null;
  // ถ้าระบุหน่วยเป็น MB ให้แปลงเป็น GB
  if (/mb/i.test(ram)) n = n / 1024;
  return Math.round(n * 10) / 10;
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
