// การจับคู่/เทียบชื่อผู้จำหน่าย — โมดูลบริสุทธิ์ (ไม่มี Prisma/IO) ให้ทดสอบได้และใช้ร่วมกันได้
// ทั้งฝั่ง UI (ป้ายเตือน "ชื่อคล้ายกัน") และสคริปต์ backfill ที่จับคู่ vendorName เดิมกับ Vendor.name

/** ตัดช่องว่าง/ขีด/จุด แล้วลดเป็นตัวพิมพ์เล็ก — ใช้เทียบว่า "ชื่อเดียวกันแต่พิมพ์ต่างกัน" */
export function normalizeVendorName(s: string): string {
  return s.toLowerCase().replace(/\s|-|\./g, "");
}

/**
 * ต่างกันไม่เกิน 1 ตัวอักษรและยาวพอสมควร → น่าจะพิมพ์ผิด (เช่น สระอาเกินมาหนึ่งตัว)
 * ระบบเคยมี "รัชชานนท์" กับ "รััชชานนท์" ปนกันจริง จึงต้องเตือนให้กด "รวม" แทนปล่อยข้อมูลกระจายสองที่
 */
export function levClose(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0, j = 0, diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
}

/** true เมื่อสองชื่อนี้ "น่าจะหมายถึงร้านเดียวกัน" (normalize แล้วตรงกัน หรือต่างกันแค่ตัวเดียว) */
export function isSimilarVendorName(a: string, b: string): boolean {
  return normalizeVendorName(a) === normalizeVendorName(b) || levClose(a, b);
}

/**
 * id ของร้านที่มีชื่อคล้ายกับร้านอื่นในลิสต์ — ใช้ติดป้ายเตือนในตารางรายชื่อ
 * คืนเป็น Set เพื่อให้เช็คต่อแถวเป็น O(1) (เดิมโค้ด UI วน some() ซ้อนในทุก render)
 */
export function findSimilarVendorNames(vendors: { id: number; name: string }[]): Set<number> {
  const flagged = new Set<number>();
  for (let i = 0; i < vendors.length; i++) {
    for (let j = i + 1; j < vendors.length; j++) {
      if (isSimilarVendorName(vendors[i].name, vendors[j].name)) {
        flagged.add(vendors[i].id);
        flagged.add(vendors[j].id);
      }
    }
  }
  return flagged;
}

/**
 * จับคู่ชื่ออิสระ (เช่น ProcurementRequest.vendorName) กับรายชื่อร้านจริง — **normalize แล้วตรงเป๊ะเท่านั้น**
 * เจตนาไม่ใช้ levClose ที่นี่: backfill เขียนข้อมูลจริงลง DB การเดาผิดแก้ยากกว่าปล่อยว่างไว้ให้คนมาจับคู่เอง
 * คืน null เมื่อไม่เจอ หรือเจอมากกว่าหนึ่งร้าน (กำกวม → ให้คนตัดสิน)
 */
export function matchVendorByName(
  raw: string,
  vendors: { id: number; name: string }[],
): { id: number; name: string } | null {
  const key = normalizeVendorName(raw.trim());
  if (!key) return null;
  const hits = vendors.filter((v) => normalizeVendorName(v.name) === key);
  return hits.length === 1 ? hits[0] : null;
}
