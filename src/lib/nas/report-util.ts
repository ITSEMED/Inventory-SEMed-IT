/**
 * ตัวช่วยล้วน ๆ ของช่องรับรายงาน NAS (POST /api/nas/report) — ไม่ import อะไรเลย ใช้ได้ทั้ง route และเทสต์
 */

const TH_OFFSET_MS = 7 * 3_600_000;
/** NAS ที่นาฬิกาเดินล้ำหน้าเกินนี้ ถือว่าเวลาเก็บข้อมูลเชื่อไม่ได้ (ไม่งั้นรายงานถัด ๆ ไปจะถูกมองว่า "เก่ากว่า" ตลอด) */
const MAX_FUTURE_SKEW_MS = 10 * 60_000;
export const NAS_REPORT_MAX_BYTES = 512 * 1024;
/**
 * ความสดของข้อมูล NAS มี 2 เกณฑ์ (แหล่งเดียวของหน้า NAS การแจ้งเตือน และข้อความ Discord) — นับจาก collectedAt (เวลาที่ NAS เก็บข้อมูล) เสมอ
 *   NAS_LATE_HOURS  ข้อมูลควรมาทุกชั่วโมง ขาดไป 3 รอบ = "ล่าช้า" → เข้าหมวดแจ้งเตือน nasOffline และแจ้ง Discord ทันที (ผู้ใช้กำหนด 2569-10-11)
 *   NAS_STALE_HOURS เกิน 24 ชั่วโมง = "ขาดการติดต่อ" (ตัวเลขบนหน้าเชื่อไม่ได้แล้ว) · เครื่องที่เพิ่งลงทะเบียนและยังไม่เคยมีข้อมูลใช้เกณฑ์นี้
 */
export const NAS_LATE_HOURS = 3;
export const NAS_STALE_HOURS = 24;

const HOUR_MS = 3_600_000;
export type NasFreshLevel = "fresh" | "late" | "offline" | "never";
/** จุดที่ข้อมูลติด: nas = NAS ไม่เขียนไฟล์ใหม่ · smb = ตัวส่งอ่านไฟล์ไม่ได้ · forwarder = เครื่องตัวส่งไม่ติดต่อเข้ามา */
export type NasStuckAt = "nas" | "smb" | "forwarder";
export type NasFreshness = { level: NasFreshLevel; ageMs: number | null; forwarderAgeMs: number | null; forwarderAlive: boolean; stuck: NasStuckAt | null };

export function nasFreshness(d: { collectedAt: Date | string | null; lastReportAt: Date | string | null; lastCollectorError?: string | null }, nowMs: number): NasFreshness {
  const ms = (v: Date | string | null) => (v == null ? null : nowMs - new Date(v).getTime());
  const ageMs = ms(d.collectedAt), forwarderAgeMs = ms(d.lastReportAt);
  const forwarderAlive = forwarderAgeMs != null && forwarderAgeMs <= NAS_LATE_HOURS * HOUR_MS;
  const level: NasFreshLevel = ageMs == null ? "never" : ageMs > NAS_STALE_HOURS * HOUR_MS ? "offline" : ageMs > NAS_LATE_HOURS * HOUR_MS ? "late" : "fresh";
  const stuck: NasStuckAt | null = level === "fresh" ? null : !forwarderAlive ? "forwarder" : d.lastCollectorError ? "smb" : "nas";
  return { level, ageMs, forwarderAgeMs, forwarderAlive, stuck };
}

/** "5 นาทีก่อน" / "3 ชั่วโมงก่อน" / "3 วันก่อน" */
export function nasAgeText(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000));
  if (min < 1) return "เมื่อสักครู่";
  if (min < 60) return `${min} นาทีก่อน`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h} ชั่วโมงก่อน` : `${Math.floor(h / 24)} วันก่อน`;
}

/** วันตามปฏิทินไทยของเวลานั้น เก็บเป็น UTC เที่ยงคืน (ตรงกับคอลัมน์ DATE ของ NasVolumeSnapshot.day) */
export function thaiDayUtc(d: Date): Date {
  const t = new Date(d.getTime() + TH_OFFSET_MS);
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
}

/** แปลงค่า day (UTC เที่ยงคืน) กลับเป็นเวลาเที่ยงคืนไทยจริงแบบ ISO — รูปแบบที่กราฟบนหน้า NAS ใช้ */
export function thaiDayStartIso(day: Date): string {
  return new Date(day.getTime() - TH_OFFSET_MS).toISOString();
}

export type NasReport =
  /** ตัวส่งยังอยู่ แต่อ่านไฟล์จาก NAS ไม่ได้ — ซอง { ok:false, stage, code } จาก forward.ps1 */
  | { kind: "collector-error"; message: string }
  | { kind: "data"; payload: Record<string, unknown>; collectedAt: Date | null }
  | { kind: "invalid"; error: string };

const clip = (v: unknown, n: number): string => String(v ?? "").replace(/[^\x20-\x7E฀-๿]/g, " ").trim().slice(0, n);

export function parseNasReport(text: string, now: Date): NasReport {
  // ไฟล์ที่เขียนจาก Windows มักมี BOM นำหน้า
  const body = text.replace(/^﻿/, "").trim();
  if (!body) return { kind: "invalid", error: "body ว่าง" };
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return { kind: "invalid", error: "ไม่ใช่ JSON" };
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) return { kind: "invalid", error: "ไม่ใช่ JSON object" };
  const obj = json as Record<string, unknown>;

  if (obj.ok === false) {
    const stage = clip(obj.stage, 40) || "unknown";
    const code = clip(obj.code, 120);
    return { kind: "collector-error", message: code ? `${stage}: ${code}` : stage };
  }

  let collectedAt: Date | null = null;
  if (typeof obj.collectedAt === "string") {
    const d = new Date(obj.collectedAt);
    if (!Number.isNaN(d.getTime()) && d.getTime() <= now.getTime() + MAX_FUTURE_SKEW_MS) collectedAt = d;
  }
  return { kind: "data", payload: obj, collectedAt };
}
