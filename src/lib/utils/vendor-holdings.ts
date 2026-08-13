// จัดกลุ่ม "ของที่ยังอยู่ที่ร้าน" ตามร้าน — pure ล้วน ไม่มี Prisma/IO เพื่อให้ unit test ได้
// (โครงเดียวกับ vendor-scorecard.ts)

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export type VendorHoldingInput = {
  vendorName: string | null;
  sentDate: Date | null;
  expectedReturn: Date | null;
};

export type VendorHolding = {
  /** คีย์สำหรับจับคู่/กรอง — ชื่อร้านที่ normalize แล้ว (ตัวพิมพ์เล็ก ตัดช่องว่างหัวท้าย) */
  key: string;
  /** ชื่อที่เอาไปแสดง — ใช้ตัวสะกดแรกที่เจอ */
  label: string;
  count: number;
  overdue: number;
  /** จำนวนวันที่ชิ้นที่ค้างนานสุดของร้านนี้อยู่ที่ร้าน (null = ไม่มีใบไหนระบุวันส่ง) */
  maxDaysOut: number | null;
};

/** ร้านที่ยังไม่ได้ระบุชื่อ — จัดเป็นกลุ่มเดียวกันเพื่อไม่ให้หายไปจากยอดรวม */
export const UNKNOWN_VENDOR_KEY = "__unknown__";
export const UNKNOWN_VENDOR_LABEL = "ไม่ระบุร้าน";

/**
 * @param rows  ใบซ่อมที่ยังไม่ปิด (คนเรียกกรอง status มาแล้ว)
 * @param nowMs เวลาปัจจุบันแบบรับเข้ามา — ห้ามเรียก Date.now() ในนี้ ไม่งั้น
 *              ค่าจะต่างกันระหว่าง server กับ client แล้ว hydration ไม่ตรง (DESIGN.md §6)
 */
export function groupVendorHoldings(rows: VendorHoldingInput[], nowMs: number): VendorHolding[] {
  const map = new Map<string, VendorHolding>();

  for (const r of rows) {
    const name = r.vendorName?.trim();
    // เทียบแบบไม่สนตัวพิมพ์ให้ตรงกับ resolveVendorId ใน actions/repairs.ts
    // ไม่งั้น "Dell" กับ "dell" แยกเป็นสองร้านบนหน้าจอทั้งที่เป็นร้านเดียวกันในทะเบียน
    const key = name ? name.toLowerCase() : UNKNOWN_VENDOR_KEY;
    const label = name || UNKNOWN_VENDOR_LABEL;

    let g = map.get(key);
    if (!g) {
      g = { key, label, count: 0, overdue: 0, maxDaysOut: null };
      map.set(key, g);
    }
    g.count += 1;
    if (r.expectedReturn && r.expectedReturn.getTime() < nowMs) g.overdue += 1;
    if (r.sentDate) {
      const days = Math.max(0, Math.floor((nowMs - r.sentDate.getTime()) / MS_PER_DAY));
      g.maxDaysOut = g.maxDaysOut == null ? days : Math.max(g.maxDaysOut, days);
    }
  }

  // เรียงจาก "ค้างนานสุด" ลงมา — ของที่ดองอยู่ที่ร้านนานที่สุดต้องเห็นก่อน
  // ร้านที่ไม่มีวันส่งเลย (maxDaysOut = null) ไปท้ายสุด แล้วเรียงตามจำนวนชิ้น
  return [...map.values()].sort((a, b) => {
    if (a.maxDaysOut == null && b.maxDaysOut == null) return b.count - a.count;
    if (a.maxDaysOut == null) return 1;
    if (b.maxDaysOut == null) return -1;
    if (b.maxDaysOut !== a.maxDaysOut) return b.maxDaysOut - a.maxDaysOut;
    return b.count - a.count;
  });
}
