/**
 * รหัสหมวดอุปกรณ์ (ตาม CLAUDE.md) → route หน้ารวมของหมวดนั้น — แหล่งเดียว ใช้ทั้ง sidebar และ breadcrumb
 * กันสองที่ดริฟต์จากกัน (เคยเกิดจริง: breadcrumb ชี้ไป /assets ที่ไม่มีหน้าอยู่จริง → 404)
 *
 * หมวด 15 (Software License) จงใจไม่มีในแมพนี้ เพราะไม่มีหน้า /assets/* ของตัวเอง (อยู่ที่ /software
 * ซึ่งเป็นคนละ entity) — `Breadcrumb` รองรับ crumb ที่ไม่มี href อยู่แล้ว (render เป็นข้อความเฉย ๆ)
 */
export const ASSET_CATEGORY_ROUTES: Record<string, string> = {
  "01": "/assets/computers",
  "02": "/assets/monitors",
  "03": "/assets/peripherals",
  "04": "/assets/accessories",
  "05": "/assets/ups",
  "06": "/assets/phones",
  "07": "/assets/tablets",
  "08": "/assets/tv",
  "09": "/assets/mobiles",
  "10": "/assets/access-control",
  "11": "/assets/ap",
  "12": "/assets/cctv",
  "13": "/assets/network",
  "14": "/assets/printers",
};

/** หมวดที่จงใจไม่มี route ใน ASSET_CATEGORY_ROUTES — ใช้เช็คใน test ว่า "ไม่มี" เป็นความตั้งใจ ไม่ใช่ตกหล่น */
export const UNROUTED_CATEGORY_CODES = ["15"];

export function assetCategoryHref(code: string): string | undefined {
  return ASSET_CATEGORY_ROUTES[code];
}
