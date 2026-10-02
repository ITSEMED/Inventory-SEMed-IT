/**
 * นาทีทำการ → ข้อความสั้นภาษาไทย ("45 นาที" / "3 ชม. 10 น." / "2 วันทำการ 2 ชม.")
 *
 * ต้องเป็นไฟล์ TS ธรรมดา (ไม่มี "use client"/"server-only") เพราะใช้ทั้งฝั่ง server และ client —
 * บทเรียนเดียวกับ business-hours.ts: export จากไฟล์ "use client" แล้วเรียกจาก server component
 * จะพังตอนรันจริงโดยที่ tsc/test ไม่จับ
 *
 * SLA/เวลาทำการเป็น "นาทีทำการ" ไม่ใช่นาทีปฏิทิน 1 วันทำการยาวเท่าไรขึ้นกับเวลาทำการที่ตั้งไว้
 * (`minutesPerDay(cfg)`) — ผู้เรียกที่มี config จริงควรส่ง perDay มาเสมอ ถ้าไม่ส่งใช้ค่าขององค์กรตอนนี้
 * (09:00–17:00 หักพัก 1 ชม. = 420 นาที) เพื่อให้ตัวเลขที่อ่านไม่คลาด
 */
export const DEFAULT_MINUTES_PER_BUSINESS_DAY = 420;

export function fmtBusinessMinutes(mins: number, perDay: number = DEFAULT_MINUTES_PER_BUSINESS_DAY): string {
  if (!Number.isFinite(mins) || mins < 0) return "-";
  const day = perDay > 0 ? perDay : DEFAULT_MINUTES_PER_BUSINESS_DAY;
  const total = Math.round(mins);
  if (total < 60) return `${total} นาที`;
  const days = Math.floor(total / day);
  const rest = total - days * day;
  const h = Math.floor(rest / 60);
  const m = rest % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} วันทำการ`);
  if (h > 0) parts.push(`${h} ชม.`);
  if (m > 0) parts.push(days > 0 ? `${m} นาที` : `${m} น.`);
  return parts.join(" ");
}
