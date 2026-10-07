import { todayISOInThailand } from "@/lib/utils";
import type { LeaveType } from "@prisma/client";
import {
  GRADE_THRESHOLDS,
  MAX_SKILL_LEVEL,
  SCORE_WEIGHTS,
  UNPLANNED_DAYS_FOR_ZERO_ATTENDANCE,
} from "./constants";

export type LeaveEntryLike = {
  type: LeaveType;
  date: Date | string;
  days: number;
  planned: boolean;
};

export type ScoreBreakdown = {
  total: number;
  skillPart: number;
  attendancePart: number;
  unplannedDays: number;
};

function toDateKey(d: Date | string): string {
  return typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10);
}

export function inYear(entry: { date: Date | string }, year: number): boolean {
  return toDateKey(entry.date).startsWith(String(year));
}

export function usedDays(entries: LeaveEntryLike[], type: LeaveType, year: number): number {
  return entries
    .filter((e) => e.type === type && inYear(e, year))
    .reduce((sum, e) => sum + e.days, 0);
}

export function unplannedDaysInYear(entries: LeaveEntryLike[], year: number): number {
  return entries
    .filter((e) => inYear(e, year) && !e.planned)
    .reduce((sum, e) => sum + e.days, 0);
}

/** คะแนนรวม = (ค่าเฉลี่ยระดับทักษะ/5)*70 + max(0, 1 - วันลาไม่แจ้งล่วงหน้า/8)*30 */
export function computeScore(skillLevels: number[], entries: LeaveEntryLike[], year: number): ScoreBreakdown {
  const avg = skillLevels.length
    ? skillLevels.reduce((a, b) => a + b, 0) / (skillLevels.length * MAX_SKILL_LEVEL)
    : 0;
  const unplannedDays = unplannedDaysInYear(entries, year);
  const attendanceRatio = Math.max(0, 1 - unplannedDays / UNPLANNED_DAYS_FOR_ZERO_ATTENDANCE);
  const skillPart = Math.round(avg * SCORE_WEIGHTS.skill);
  const attendancePart = Math.round(attendanceRatio * SCORE_WEIGHTS.attendance);
  return { total: skillPart + attendancePart, skillPart, attendancePart, unplannedDays };
}

export function gradeOf(total: number): string {
  return GRADE_THRESHOLDS.find((t) => total >= t.min)!.grade;
}

/** ลาอยู่ ณ วันนี้หรือไม่ (date <= today < date + days) */
export function isAwayToday(entries: LeaveEntryLike[], todayKey: string = todayISOInThailand()): boolean {
  const t = todayKey;
  return entries.some((e) => {
    const start = toDateKey(e.date);
    if (start > t) return false;
    // คิดวันสิ้นสุดด้วย UTC ล้วน — แปลงผ่านเวลาของเครื่องแล้ววันจะถอยไปหนึ่งวันบนเครื่องที่อยู่โซนไทย
    const end = new Date(start + "T00:00:00.000Z");
    end.setUTCDate(end.getUTCDate() + e.days);
    return t < toDateKey(end);
  });
}
