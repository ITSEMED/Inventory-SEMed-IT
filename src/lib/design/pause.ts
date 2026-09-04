/**
 * กลไกหยุดนาฬิกาของงานกราฟิก (G1) — คำนวณเส้นตายจริงจากช่วงหยุด/ต่อนาฬิกา
 *
 * ไฟล์นี้ต้องเป็น TypeScript ธรรมดา **ห้ามมี "use client" หรือ "server-only"** — บทเรียนจาก
 * business-hours.ts (`toBusinessHoursDto` เคยอยู่ในไฟล์ client แล้วถูกเรียกจาก server component
 * พังตอนรันจริงทั้งที่ tsc/test/lint ผ่านหมด) ไฟล์นี้ใช้ทั้งฝั่ง server (kpi/compute.ts) และอาจใช้
 * ฝั่ง client ในอนาคต (พรีวิวเส้นตายก่อนบันทึก) — เป็นฟังก์ชันล้วนไม่มี IO เลยไม่ต้องเลือกฝั่ง
 *
 * ใช้นาฬิกาเดียวกับ M2/P1 เสมอ (businessMinutesBetween/addBusinessMinutes จาก business-hours.ts)
 * ห้ามคำนวณเวลาทำการเองซ้ำที่นี่
 */
import {
  type BusinessHoursConfig,
  DEFAULT_BUSINESS_HOURS,
  addBusinessMinutes,
  businessMinutesBetween,
  endOfBusinessDayTH,
  minutesPerDay,
} from "@/lib/business-hours";

/** ค่าเริ่มต้นของเพดานหยุดนาฬิกาต่อครั้ง (วันทำการ) — ตั้งค่าจริงผ่าน AppSetting
 *  `design_pause_cap_business_days` (ยังไม่มีหน้าตั้งค่าให้แก้เอง ใช้ค่านี้เสมอในตอนนี้) */
export const DEFAULT_PAUSE_CAP_BUSINESS_DAYS = 10;

export type PauseIntervalInput = { startedAt: Date; endedAt: Date | null };

/**
 * นาทีทำการที่ถูกหยุดจริงของงานหนึ่งชิ้น รวมทุกช่วง — ใช้ขยายเส้นตาย G1
 * แต่ละช่วง (interval) ถูกจำกัดเพดานแยกกัน ("ต่อครั้ง" ไม่ใช่รวมทั้งหมด) กันงานที่หยุดค้างไม่มีกำหนด
 * เลื่อนเส้นตายออกไปไม่จำกัด — ช่วงที่ยังไม่ปิด (endedAt=null) นับถึง hardStop
 */
export function computePausedBusinessMinutes(
  pauses: readonly PauseIntervalInput[],
  opts: { hardStop: Date; cfg?: BusinessHoursConfig; capBusinessDays?: number }
): number {
  const cfg = opts.cfg ?? DEFAULT_BUSINESS_HOURS;
  const capDays = opts.capBusinessDays ?? DEFAULT_PAUSE_CAP_BUSINESS_DAYS;
  const capMinutes = capDays * minutesPerDay(cfg);
  let total = 0;
  for (const p of pauses) {
    const end = p.endedAt ?? opts.hardStop;
    const raw = businessMinutesBetween(p.startedAt, end, cfg);
    total += capMinutes > 0 ? Math.min(raw, capMinutes) : raw;
  }
  return total;
}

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
