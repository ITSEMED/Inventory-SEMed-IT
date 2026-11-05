import "server-only";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/app-settings-read";
import {
  type BusinessHoursConfig,
  DEFAULT_BUSINESS_HOURS,
  DESIGN_LEAVE_KEY,
  expandServiceLeaves,
  makeBusinessHours,
  parseHhMm,
  thDateKey,
} from "@/lib/business-hours";

/**
 * โหลดค่าตั้ง "เวลาทำการ + วันหยุดองค์กร" จากฐานข้อมูล
 *
 * ใช้ร่วมกันทั้งแถบ SLA ของคำร้องแจ้งปัญหาและการคำนวณ KPI — ต้องเป็นค่าชุดเดียวกันเสมอ
 * ไม่งั้นตัวเลขบนบอร์ดกับบนรายงาน KPI จะไม่ตรงกัน
 *
 * ค่าเวลาทำการเก็บใน AppSetting (key-value) แบบเดียวกับค่าตั้งอื่น ๆ ไม่ต้องมีตารางแยก
 * ส่วนวันหยุดเป็นตาราง `OrgHoliday` เพราะเป็นรายการหลายแถวที่ต้องเพิ่ม/ลบทีละรายการ
 */

export const BUSINESS_HOURS_KEYS = {
  workdays: "business_hours_workdays", // "1,2,3,4,5,6"
  start: "business_hours_start", // "08:00"
  end: "business_hours_end", // "17:00"
  breakStart: "business_hours_break_start", // "12:00" — ค่าว่าง/ไม่มีแถว = ไม่มีช่วงพัก
  breakEnd: "business_hours_break_end", // "13:00"
} as const;

/** ค่าเริ่มต้นตามที่ผู้ใช้ยืนยัน 2569-09-02 — จันทร์-เสาร์ 08:00-17:00 */
export const BUSINESS_HOURS_DEFAULT_TEXT = {
  workdays: "1,2,3,4,5,6",
  start: "08:00",
  end: "17:00",
};

function parseWorkdays(raw: string | null | undefined): number[] | null {
  if (!raw) return null;
  const days = raw
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return days.length ? Array.from(new Set(days)).sort() : null;
}

/**
 * ค่าตั้งเวลาทำการพร้อมใช้ + สถานะว่ามีการตั้งวันหยุดของปีนั้นแล้วหรือยัง
 * `holidaysConfigured` = false → หน้าจอต้องขึ้นข้อความเตือนว่าตัวเลขยังไม่นับวันหยุด
 * (ห้ามคำนวณเงียบ ๆ แล้วให้ตัวเลขที่ผู้ใช้ไม่รู้ว่าผิด)
 */
export type BusinessHoursState = {
  config: BusinessHoursConfig;
  holidayCount: number;
  holidaysConfigured: boolean;
  years: number[];
};

export async function loadBusinessHours(years?: number[]): Promise<BusinessHoursState> {
  const wanted = years?.length ? years : [new Date().getFullYear()];
  const [settings, holidays, leaves] = await Promise.all([
    getAppSettings([
      BUSINESS_HOURS_KEYS.workdays,
      BUSINESS_HOURS_KEYS.start,
      BUSINESS_HOURS_KEYS.end,
      BUSINESS_HOURS_KEYS.breakStart,
      BUSINESS_HOURS_KEYS.breakEnd,
    ]),
    prisma.orgHoliday.findMany({ orderBy: { date: "asc" } }),
    // วันลาของผู้ให้บริการต่อช่อง — ใส่ใน config เป็น streamLeaves เท่านั้น ผู้เรียกต้องเลือกช่องเอง
    // ด้วย withStreamLeave(cfg, streamCode) จึงไม่กระทบจุดที่คิดเวลาทำการแบบรวมทั้งองค์กร
    prisma.serviceLeave.findMany({ select: { startDate: true, endDate: true, part: true, target: true, createdAt: true, stream: { select: { code: true } } } }),
  ]);

  const keys = holidays.map((h) => thDateKey(h.date));
  const config = makeBusinessHours({
    workdays: parseWorkdays(settings[BUSINESS_HOURS_KEYS.workdays]) ?? undefined,
    startMinute: parseHhMm(settings[BUSINESS_HOURS_KEYS.start]) ?? DEFAULT_BUSINESS_HOURS.startMinute,
    endMinute: parseHhMm(settings[BUSINESS_HOURS_KEYS.end]) ?? DEFAULT_BUSINESS_HOURS.endMinute,
    // ไม่มีแถว/ค่าว่าง/รูปแบบผิด → parseHhMm คืน null → makeBusinessHours ตีความเป็น "ไม่มีช่วงพัก"
    breakStartMinute: parseHhMm(settings[BUSINESS_HOURS_KEYS.breakStart]),
    breakEndMinute: parseHhMm(settings[BUSINESS_HOURS_KEYS.breakEnd]),
    holidays: keys,
    leaveDays: expandServiceLeaves(leaves.map((l) => ({
      // งานกราฟิกไม่ใช่ RequestStream — ใช้รหัสแทน DESIGN_LEAVE_KEY
      streamCode: l.target === "design" ? DESIGN_LEAVE_KEY : l.stream?.code ?? "",
      recordedAt: l.createdAt.toISOString(),
      startDate: thDateKey(l.startDate),
      endDate: thDateKey(l.endDate),
      part: l.part === "am" || l.part === "pm" ? l.part : "full",
    }))),
  });

  const yearsWithHolidays = new Set(keys.map((k) => Number(k.slice(0, 4))));
  return {
    config,
    holidayCount: keys.length,
    holidaysConfigured: wanted.every((y) => yearsWithHolidays.has(y)),
    years: [...yearsWithHolidays].sort(),
  };
}
