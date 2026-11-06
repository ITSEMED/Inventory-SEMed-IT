/**
 * ตัวกรองของหน้า /logs ที่ทั้ง server (page.tsx) และ client (logs-view.tsx) ใช้ร่วมกัน
 * ต้องอยู่ไฟล์ธรรมดา — ค่าที่ export จากไฟล์ "use client" แล้วเรียกฝั่ง server จะพังตอนรันจริง (tsc/test ไม่ฟ้อง)
 */
import { isoDateLabelTh } from "@/lib/logs-display.pure";

/** ตัวกรองการกระทำใน URL — "login" ไม่ใช่ action จริง: คือแถว entity login_fail (เก็บด้วย action view) แยกออกมาเป็นชิ้นของตัวเอง */
export type LogActionFilter = "all" | "create" | "update" | "delete" | "view" | "login";

export const LOGIN_FAIL_ENTITY = "login_fail";

/**
 * ช่วงเวลา — ชุดเดียว (แบบ A 2569-11-06) แทนของเดิมที่มีสองชุด ("โหลดย้อนหลัง N เดือน" ฝั่ง server
 * กับ "วันนี้/7 วัน/30 วัน/กำหนดเอง" ที่กรองเฉพาะแถวที่โหลดมาในเบราว์เซอร์) · ทุกช่วงกรองที่ฐานข้อมูล
 */
export type LogRangeKey = "today" | "7d" | "30d" | "3m" | "6m" | "1y" | "2y" | "custom";
export type LogRange = { key: LogRangeKey; from?: string; to?: string };
export const LOG_RANGES: [LogRangeKey, string][] = [
  ["today", "วันนี้"], ["7d", "7 วัน"], ["30d", "30 วัน"], ["3m", "3 เดือน"], ["6m", "6 เดือน"], ["1y", "1 ปี"], ["2y", "2 ปี"], ["custom", "กำหนดช่วง"],
];
export const LOG_RANGE_DEFAULT: LogRangeKey = "3m";
const MONTHS_OF: Partial<Record<LogRangeKey, number>> = { "3m": 3, "6m": 6, "1y": 12, "2y": 24 };
/** ?months= ของลิงก์เก่า → ช่วงที่ใกล้ที่สุด */
const LEGACY_MONTHS: Record<string, LogRangeKey> = { "1": "30d", "3": "3m", "6": "6m", "12": "1y", "24": "2y" };
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function parseLogRange(sp: { range?: string; from?: string; to?: string; months?: string }): LogRange {
  const key = LOG_RANGES.some(([k]) => k === sp.range) ? (sp.range as LogRangeKey) : sp.months && LEGACY_MONTHS[sp.months] ? LEGACY_MONTHS[sp.months] : LOG_RANGE_DEFAULT;
  if (key !== "custom") return { key };
  const from = sp.from && ISO.test(sp.from) ? sp.from : undefined;
  const to = sp.to && ISO.test(sp.to) ? sp.to : undefined;
  if (!from && !to) return { key: LOG_RANGE_DEFAULT };
  // สลับให้ถ้ากรอกกลับด้าน
  return from && to && from > to ? { key, from: to, to: from } : { key, from, to };
}

/** yyyy-mm-dd ย้อนหลัง n วัน (คิดจากข้อความวันที่ ไม่มีเขตเวลาเข้ามาเกี่ยว) */
export function isoDaysBack(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
}
/** เที่ยงคืนตามเวลาไทยของวันที่ yyyy-mm-dd */
const thMidnight = (iso: string) => new Date(`${iso}T00:00:00+07:00`);

/** ขอบเวลาของช่วง — `todayIso` คือวันนี้ตามเวลาไทย (todayISOInThailand) · `lt` = ไม่รวม (เที่ยงคืนของวันถัดจาก to) */
export function logRangeBounds(range: LogRange, todayIso: string, now: Date): { gte: Date; lt?: Date } {
  if (range.key === "today") return { gte: thMidnight(todayIso) };
  if (range.key === "7d") return { gte: thMidnight(isoDaysBack(todayIso, 6)) };
  if (range.key === "30d") return { gte: thMidnight(isoDaysBack(todayIso, 29)) };
  if (range.key === "custom") {
    // ไม่กรอกวันเริ่ม = ย้อนได้ไกลสุด 2 ปีจากวันสิ้นสุด (เพดานเดียวกับตัวเลือก "2 ปี")
    const to = range.to ?? todayIso;
    const from = range.from ?? isoDaysBack(to, 730);
    return { gte: thMidnight(from), lt: thMidnight(isoDaysBack(to, -1)) };
  }
  const gte = new Date(now);
  gte.setMonth(gte.getMonth() - (MONTHS_OF[range.key] ?? 3));
  return { gte };
}


/** ข้อความใต้หัวเรื่อง เช่น "ย้อนหลัง 3 เดือน" · "วันนี้" · "1 ต.ค. 2569 – 6 พ.ย. 2569" */
export function logRangeLabel(range: LogRange): string {
  if (range.key === "today") return "วันนี้";
  if (range.key === "custom") {
    if (range.from && range.to) return range.from === range.to ? isoDateLabelTh(range.from) : `${isoDateLabelTh(range.from)} – ${isoDateLabelTh(range.to)}`;
    return range.from ? `ตั้งแต่ ${isoDateLabelTh(range.from)}` : `ถึง ${isoDateLabelTh(range.to!)}`;
  }
  return `ย้อนหลัง ${LOG_RANGES.find(([k]) => k === range.key)![1]}`;
}
