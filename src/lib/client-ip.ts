/**
 * IP ของผู้เรียกจาก request headers — `x-real-ip` ก่อน แล้วค่อย fallback ไปตัวขวาสุดของ
 * `x-forwarded-for` (ไม่ใช่ซ้ายสุดซึ่งผู้เรียกปลอมเองได้ ใช้หลบ rate-limit ได้)
 *
 * เดิมมี 2 สำเนาที่เขียนเหมือนกันเป๊ะใน api/report-issue/upload/route.ts และ
 * api/procurement-request/route.ts — รวมมาไว้ที่เดียวเพราะเป็น helper ด้านความปลอดภัย
 * (rate-limit/audit) ไม่ควรมีสองที่ที่ต้องแก้พร้อมกันแล้วมีโอกาสหลุด sync
 */
export function getClientIp(headers: { get(name: string): string | null }): string {
  const real = headers.get("x-real-ip");
  if (real) return real.trim();
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "unknown";
}
