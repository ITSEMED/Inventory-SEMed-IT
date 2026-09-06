/**
 * กลไก "หยุดนาฬิกา" ที่ใช้ร่วมกันทุกโมดูล — งานกราฟิก (G1) และคำร้องแจ้งซ่อม (M2)
 *
 * เดิมอยู่ใน `src/lib/design/pause.ts` ตอนที่มีแต่งานกราฟิกใช้ ย้ายมาที่นี่เมื่อ 2569-09-06 ตอนที่
 * คำร้องแจ้งซ่อมต้องใช้กลไกเดียวกัน (สถานะ "รออะไหล่" หยุดนาฬิกา) — `design/pause.ts` re-export ต่อ
 * ผู้เรียกเดิมจึงไม่ต้องแก้ **ห้ามคัดลอกสูตรนี้ไปเขียนซ้ำที่อื่น** ไม่งั้นเลขบนกระดานกับในรายงาน KPI
 * จะแยกจากกันเงียบ ๆ
 *
 * ไฟล์นี้ต้องเป็น TypeScript ธรรมดา **ห้ามมี "use client" หรือ "server-only"** — ใช้ทั้งฝั่ง server
 * (kpi/compute.ts) และฝั่งที่ประกอบแถวให้กระดาน (row-mapper.ts) เป็นฟังก์ชันล้วนไม่มี IO
 */
import {
  type BusinessHoursConfig,
  DEFAULT_BUSINESS_HOURS,
  businessMinutesBetween,
  minutesPerDay,
} from "@/lib/business-hours";

/** ค่าเริ่มต้นของเพดานหยุดนาฬิกาต่อครั้ง (วันทำการ) — ตั้งค่าจริงผ่าน AppSetting
 *  `design_pause_cap_business_days` (ยังไม่มีหน้าตั้งค่าให้แก้เอง ใช้ค่านี้เสมอในตอนนี้) */
export const DEFAULT_PAUSE_CAP_BUSINESS_DAYS = 10;

export type PauseIntervalInput = { startedAt: Date; endedAt: Date | null };

/**
 * นาทีทำการที่ถูกหยุดจริงของงานหนึ่งชิ้น รวมทุกช่วง — ใช้ขยายเส้นตาย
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
