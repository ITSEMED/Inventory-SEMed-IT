// ตรรกะ pure ของงานรายวันจอประชาสัมพันธ์ — ตัดสินป้าย "ควรใช้กล่อง Android" (needsBox) และหาไฟล์กำพร้า
// ห้าม import server-only/prisma/next ที่นี่ เพื่อให้เทสต์ได้ตรงๆ
import { type Hours, SCREEN_FRESH_MINUTES, canAutoStart } from "./signage.pure";

const THAI_OFFSET_MS = 7 * 3600_000;
const DAY_MS = 86_400_000;
export const BOX_EVIDENCE_DAYS = 3; // ต้องเปิดช้าติดกันกี่วันทำการล่าสุดถึงตั้งป้าย

function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

/** เวลาไทยของ instant: วันที่ (yyyy-mm-dd) + นาทีนับจากเที่ยงคืน */
function thaiParts(ms: number): { key: string; minutes: number } {
  const t = new Date(ms + THAI_OFFSET_MS);
  return { key: t.toISOString().slice(0, 10), minutes: t.getUTCHours() * 60 + t.getUTCMinutes() };
}

function addDaysKey(key: string, n: number): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** `lastInfo` มาจากหน้าเล่น/แอปบนทีวี (ไม่น่าเชื่อถือ) — อ่านแบบระวัง: bootLog = { "yyyy-mm-dd": "<ISO beat แรกของวัน>" } */
export function parseBootLog(lastInfo: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!lastInfo || typeof lastInfo !== "object" || Array.isArray(lastInfo)) return out;
  const raw = (lastInfo as Record<string, unknown>).bootLog;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [day, iso] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || typeof iso !== "string") continue;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms)) out[day] = ms;
  }
  return out;
}

/** ย้อนจากเมื่อวาน: วันทำการ (วันเปิดของจอนี้ + ไม่ใช่วันหยุด) ล่าสุด n วัน ไม่นับวันนี้ (beat แรกของวันนี้อาจยังไม่มา) */
export function lastBusinessDays(todayKey: string, hours: Hours, holidays: ReadonlySet<string>, n: number): string[] {
  const out: string[] = [];
  for (let i = 1; i <= 21 && out.length < n; i++) {
    const key = addDaysKey(todayKey, -i);
    const dow = new Date(`${key}T00:00:00Z`).getUTCDay();
    if (hours.days.includes(dow) && !holidays.has(key)) out.push(key);
  }
  return out;
}

/**
 * ครบ BOX_EVIDENCE_DAYS วันทำการล่าสุด และทุกวัน beat แรก "ช้ากว่าเวลาเปิด + SCREEN_FRESH_MINUTES แต่ยังมาก่อนเวลาปิด"
 * (วันที่ไม่มี beat เลย = ไม่ใช่หลักฐาน — จออาจปิดทั้งวัน ไม่ใช่เปิดช้า)
 */
export function bootedLateEveryDay(bootLog: Record<string, number>, hours: Hours, holidays: ReadonlySet<string>, todayKey: string): boolean {
  const days = lastBusinessDays(todayKey, hours, holidays, BOX_EVIDENCE_DAYS);
  if (days.length < BOX_EVIDENCE_DAYS) return false;
  const openMin = hmToMinutes(hours.open), closeMin = hmToMinutes(hours.close);
  return days.every((d) => {
    const ms = bootLog[d];
    if (ms === undefined) return false;
    const p = thaiParts(ms);
    return p.key === d && p.minutes > openMin + SCREEN_FRESH_MINUTES && p.minutes < closeMin;
  });
}

/** แอปบนทีวีรายงานว่าเปิดเองได้แล้ว (appVersion มีค่า + autoStart เข้าเกณฑ์) */
export function reportsAutoStart(lastInfo: unknown): boolean {
  if (!lastInfo || typeof lastInfo !== "object" || Array.isArray(lastInfo)) return false;
  const o = lastInfo as Record<string, unknown>;
  return typeof o.appVersion === "string" && o.appVersion.trim() !== "" && typeof o.autoStart === "string" && canAutoStart(o.autoStart);
}

/** set/clear/keep — ถ้าทั้งสองเงื่อนไขจริงพร้อมกัน ล้างชนะ (แอปเปิดเองได้ ไม่ต้องใช้กล่อง) */
export function boxDecision(args: { current: boolean; lastInfo: unknown; hours: Hours; holidays: ReadonlySet<string>; todayKey: string }): "set" | "clear" | "keep" {
  const auto = reportsAutoStart(args.lastInfo);
  if (args.current && auto) return "clear";
  if (!args.current && !auto && bootedLateEveryDay(parseBootLog(args.lastInfo), args.hours, args.holidays, args.todayKey)) return "set";
  return "keep";
}

/** ไฟล์ใน Storage ที่อายุเกิน minAgeMs และไม่มีแถวไหนอ้างอิง (referenced = path เต็ม) */
export function orphanPaths(files: { name: string; createdAtMs: number | null }[], referenced: ReadonlySet<string>, nowMs: number, minAgeMs: number): string[] {
  return files.filter((f) => f.createdAtMs !== null && nowMs - f.createdAtMs > minAgeMs && !referenced.has(f.name)).map((f) => f.name);
}
