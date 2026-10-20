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
  if (real) return limiterIp(real.trim());
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return limiterIp(parts[parts.length - 1]);
  }
  return "unknown";
}

/** IPv6 ยุบเหลือ /64 — ผู้ให้บริการแจก /64 ทั้งก้อนให้ลูกค้าหนึ่งราย คนเดียวจึงหมุนที่อยู่ใหม่ได้ไม่จำกัด
 *  ถ้านับต่อที่อยู่เต็ม ตัวจำกัดอัตราของฟอร์มสาธารณะจะไม่มีผล · IPv4 คืนค่าเดิม */
export function limiterIp(ip: string): string {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [h, t = ""] = ip.toLowerCase().split("::");
  const head = h ? h.split(":") : [];
  const groups = ip.includes("::")
    ? [...head, ...Array(Math.max(0, 8 - head.length - (t ? t.split(":").length : 0))).fill("0"), ...(t ? t.split(":") : [])]
    : head;
  if (groups.length !== 8) return ip;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** เพดานรวมต่อชั่วโมงของฟอร์มสาธารณะแต่ละตัว (ทุก IP รวมกัน) — กันสแปมแบบกระจาย IP ที่ยิง Discord/LINE รัว ๆ
 *  ตัวเลขเผื่อการใช้งานจริงหลายเท่า (ทั้งองค์กรแจ้งไม่ถึงสิบใบต่อชั่วโมง) */
export const PUBLIC_FORM_HOURLY_CAP = 60;
