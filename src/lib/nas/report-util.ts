/**
 * ตัวช่วยล้วน ๆ ของช่องรับรายงาน NAS (POST /api/nas/report) — ไม่ import อะไรเลย ใช้ได้ทั้ง route และเทสต์
 */

const TH_OFFSET_MS = 7 * 3_600_000;
/** NAS ที่นาฬิกาเดินล้ำหน้าเกินนี้ ถือว่าเวลาเก็บข้อมูลเชื่อไม่ได้ (ไม่งั้นรายงานถัด ๆ ไปจะถูกมองว่า "เก่ากว่า" ตลอด) */
const MAX_FUTURE_SKEW_MS = 10 * 60_000;
export const NAS_REPORT_MAX_BYTES = 512 * 1024;
/** ไม่มีข้อมูลใหม่เกินกี่ชั่วโมงถือว่า "ขาดการติดต่อ" — แหล่งเดียวของหน้า NAS และหมวดแจ้งเตือน nasOffline (ตัวส่งรันทุกชั่วโมง) */
export const NAS_STALE_HOURS = 24;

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
