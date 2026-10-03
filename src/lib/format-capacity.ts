/**
 * แสดงความจุดิสก์ — ไฟล์ธรรมดา ไม่มี "use client"/"server-only" (ใช้ทั้งสองฝั่ง)
 *
 * มีสองโหมดที่ต้องไม่ปนกัน:
 *  - gib: ค่าที่เก็บในฐานข้อมูล/ที่ DSM แสดง (หาร 2^30) — ใช้กับ "ใช้ไป/เหลือ" ของ volume
 *  - label: TB ตามฉลากบนตัวดิสก์ (10^12) — ใช้กับขนาดดิสก์ที่ซื้อมา (ดิสก์ "16 TB" = 14.55 TiB)
 */

/** GiB → ข้อความ เช่น 1536 → "1.5 TB" (DSM เรียก TiB ว่า TB) */
export function formatGib(gib: number | null | undefined): string {
  if (gib == null || !Number.isFinite(gib)) return "—";
  if (gib >= 1024) return `${trim(gib / 1024)} TB`;
  return `${trim(gib)} GB`;
}

/** ขนาดดิสก์เป็น TB ตามฉลาก จากจำนวน GiB ที่เก็บไว้: 14902 GiB → "16 TB" */
export function labelTbFromGib(gib: number): number {
  const tb = (gib * 2 ** 30) / 1e12;
  // ปัดเป็นขนาดมาตรฐานที่ผู้ผลิตใช้ (ครึ่ง TB) — ดิสก์จริงมักต่ำกว่าฉลากเล็กน้อย
  return Math.round(tb * 2) / 2;
}

export function formatLabelTb(tb: number): string {
  return `${trim(tb)} TB`;
}

/** ทศนิยม 1 ตำแหน่งให้ตรงกับที่ DSM แสดง (7.2 TB ไม่ใช่ 7.17) — ค่าตั้งแต่ 100 ขึ้นไปไม่มีทศนิยม */
function trim(n: number): string {
  return n >= 100 ? n.toFixed(0) : n.toFixed(1).replace(/\.0$/, "");
}
