/**
 * กลไกหยุดนาฬิกาของงานกราฟิก (G1) — เส้นตายจริงหลังหักเวลาที่หยุดไป
 *
 * ⚠️ ส่วนที่ใช้ร่วมกับโมดูลอื่น (`computePausedBusinessMinutes` / `PauseIntervalInput` /
 * `DEFAULT_PAUSE_CAP_BUSINESS_DAYS`) ย้ายไปอยู่ที่ `src/lib/work-pause.ts` แล้วเมื่อ 2569-09-06
 * ตอนที่คำร้องแจ้งซ่อมเริ่มใช้กลไกเดียวกัน — ที่นี่ re-export ต่อเพื่อไม่ต้องแก้ผู้เรียกเดิม
 * เหลือเฉพาะ `computeEffectiveDueDate` ที่เป็นของงานกราฟิกจริง ๆ (นับจากวันยืนยันส่ง)
 *
 * ไฟล์นี้ต้องเป็น TypeScript ธรรมดา **ห้ามมี "use client" หรือ "server-only"** — บทเรียนจาก
 * business-hours.ts (`toBusinessHoursDto` เคยอยู่ในไฟล์ client แล้วถูกเรียกจาก server component
 * พังตอนรันจริงทั้งที่ tsc/test/lint ผ่านหมด)
 */
import {
  type BusinessHoursConfig,
  DEFAULT_BUSINESS_HOURS,
  addBusinessMinutes,
  endOfBusinessDayTH,
} from "@/lib/business-hours";

export {
  DEFAULT_PAUSE_CAP_BUSINESS_DAYS,
  computePausedBusinessMinutes,
  type PauseIntervalInput,
} from "@/lib/work-pause";

/**
 * เส้นตายจริงของ G1 — เวลาเลิกงานของวันที่ยืนยันส่ง (`committedDueDate`) บวกเวลาที่ถูกหยุดนาฬิกาไป
 * `pausedMinutes <= 0` ต้องคืน `rawDue` ตรงๆ (ห้ามผ่าน `addBusinessMinutes` ที่ 0 นาที เพราะฟังก์ชันนั้น
 * จะเลื่อนไปจุดเริ่มเวลาทำการถัดไปเสมอ — งานที่ไม่เคยหยุดเลยแล้วส่งพอดี 17:00 ของวัน due จะกลายเป็นเกิน
 * กำหนดไปวันถัดไปทั้งที่ส่งทันเวลาจริง — เคสขอบที่รีวิวแผนจับได้ก่อนเริ่มทำ)
 */
export function computeEffectiveDueDate(
  committedDueDate: Date,
  pausedMinutes: number,
  cfg: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS
): Date {
  const rawDue = endOfBusinessDayTH(committedDueDate, cfg);
  if (pausedMinutes <= 0) return rawDue;
  return addBusinessMinutes(rawDue, pausedMinutes, cfg);
}
