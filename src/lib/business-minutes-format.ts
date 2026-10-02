/**
 * นาทีทำการ → ข้อความสั้นภาษาไทย ("45 นาที" / "3 ชม. 10 น." / "2.0 วันทำการ")
 *
 * ต้องเป็นไฟล์ TS ธรรมดา (ไม่มี "use client"/"server-only") เพราะใช้ทั้งฝั่ง server (การ์ดสรุป
 * ในหน้าประวัติ) และ client (ตาราง DataTable) — บทเรียนเดียวกับ business-hours.ts:
 * export จากไฟล์ "use client" แล้วเรียกจาก server component จะพังตอนรันจริงโดยที่ tsc/test ไม่จับ
 *
 * 1 วันทำการ = 8 ชม. โดยประมาณ (ค่าจริงตั้งได้ที่ /settings/service-desk — ที่นี่ใช้แค่เพื่อ "อ่านง่าย"
 * ไม่ใช่ตัวเลขที่เอาไปคำนวณต่อ)
 */
const MINUTES_PER_BUSINESS_DAY = 480;

export function fmtBusinessMinutes(mins: number): string {
  if (!Number.isFinite(mins) || mins < 0) return "-";
  if (mins < 60) return `${Math.round(mins)} นาที`;
  // <= ไม่ใช่ < : 480 นาทีพอดี อ่านว่า "8 ชม." ตรงกว่า "1.0 วันทำการ" (ค่ากลาง SLA ระดับต่ำเป็น 8 ชม. พอดี)
  if (mins <= MINUTES_PER_BUSINESS_DAY) {
    const h = Math.floor(mins / 60);
    const rest = Math.round(mins % 60);
    return rest === 0 ? `${h} ชม.` : `${h} ชม. ${rest} น.`;
  }
  return `${(mins / MINUTES_PER_BUSINESS_DAY).toFixed(1)} วันทำการ`;
}
