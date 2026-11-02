// ภาพหน้าจอจริงของจอประชาสัมพันธ์ (ชุด D) — สัญญาระหว่างแอปทีวี หน้าเล่น API และหลังบ้าน อยู่ที่นี่ที่เดียว
// สเปก docs/superpowers/specs/2026-10-28-signage-snapshot-design.md · ห้าม import server-only/prisma ที่นี่ (หน้าเล่นทีวีใช้ด้วย)
import { type Hours, hmToMinutes, isOpenNow } from "./signage.pure";

export type ShotStatus = "ok" | "not_visible" | "error";
export type CaptureResult = { kind: "ok"; bytes: Uint8Array } | { kind: "not_visible" } | { kind: "error"; reason: string };
export type ShotView = { kind: "ok" | "not_visible" | "missed" | "unsupported" | "none"; at: string | null };

export const SHOT_MAX_BYTES = 150 * 1024;
export const SHOT_GRACE_MIN = 5;
const HOUR_MS = 3600_000, DAY_MS = 24 * HOUR_MS, THAI_OFFSET_MS = 7 * HOUR_MS;

const JPEG_PREFIX = "data:image/jpeg;base64,";
/** ผลจาก SemedTV.capture: data URL ของ JPEG | "not_visible" | "error:<ชื่อ>" · อย่างอื่น = bad_result */
export function parseCaptureResult(raw: unknown): CaptureResult {
  if (raw === "not_visible") return { kind: "not_visible" };
  if (typeof raw !== "string") return { kind: "error", reason: "bad_result" };
  if (raw.startsWith("error:")) return { kind: "error", reason: raw.slice(6) };
  if (!raw.startsWith(JPEG_PREFIX)) return { kind: "error", reason: "bad_result" };
  try {
    const s = atob(raw.slice(JPEG_PREFIX.length));
    return { kind: "ok", bytes: Uint8Array.from(s, (c) => c.charCodeAt(0)) };
  } catch {
    return { kind: "error", reason: "bad_result" };
  }
}

export function shotRequest(r: CaptureResult): { contentType: "image/jpeg"; body: Uint8Array } | { contentType: "application/json"; body: string } {
  if (r.kind === "ok") return { contentType: "image/jpeg", body: r.bytes };
  return { contentType: "application/json", body: JSON.stringify({ status: r.kind }) };
}

export function validateShotBody(
  contentType: string | null, body: Uint8Array,
): { ok: true; status: "ok"; bytes: Uint8Array } | { ok: true; status: "not_visible" | "error" } | { ok: false; httpStatus: 400 | 413 | 422 } {
  const ct = (contentType ?? "").split(";")[0].trim().toLowerCase();
  if (ct === "image/jpeg") {
    if (body.length > SHOT_MAX_BYTES) return { ok: false, httpStatus: 413 };
    if (body.length < 3 || body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff) return { ok: false, httpStatus: 422 };
    return { ok: true, status: "ok", bytes: body };
  }
  if (ct !== "application/json" || body.length > 1024) return { ok: false, httpStatus: 400 };
  let v: unknown;
  try { v = JSON.parse(new TextDecoder().decode(body)); } catch { return { ok: false, httpStatus: 400 }; }
  const s = v && typeof v === "object" ? (v as { status?: unknown }).status : null;
  return s === "not_visible" || s === "error" ? { ok: true, status: s } : { ok: false, httpStatus: 422 };
}

/** "YYYY-MM-DDTHH" เวลาไทย — ใช้จำว่าชั่วโมงนี้ถ่ายแล้ว */
export function thaiHourKey(now: Date): string {
  return new Date(now.getTime() + THAI_OFFSET_MS).toISOString().slice(0, 13);
}

export const shotJitterSec = (screenId: number) => (screenId * 37) % 120;

/** จุดเริ่มรอบถ่ายปัจจุบัน = ต้นชั่วโมงไทย หรือเวลาเปิดของวันนั้น แล้วแต่ค่าไหนช้ากว่า (จอเปิด 08:30 รอบแรกคือ 08:30 ไม่ใช่ 09:00) */
function roundStartMs(now: Date, hours: Hours): number {
  const ms = now.getTime();
  const topOfHour = Math.floor(ms / HOUR_MS) * HOUR_MS; // ไทย +7 เต็มชั่วโมง ต้นชั่วโมงจึงตรงกับ UTC
  const thaiMidnight = Math.floor((ms + THAI_OFFSET_MS) / DAY_MS) * DAY_MS - THAI_OFFSET_MS;
  return Math.max(topOfHour, thaiMidnight + hmToMinutes(hours.open) * 60_000);
}

/** คืน hourKey ที่ต้องถ่ายตอนนี้ หรือ null — วันหยุดองค์กรหน้าเล่นไม่รู้ ถ่ายไปก็ไม่เสียหาย (ภาพเดียวเขียนทับ) */
export function shotDue(a: { now: Date; hours: Hours; lastHourKey: string | null; screenId: number }): string | null {
  if (!isOpenNow(a.hours, a.now, new Set())) return null;
  const key = thaiHourKey(a.now);
  if (key === a.lastHourKey) return null;
  return a.now.getTime() >= roundStartMs(a.now, a.hours) + shotJitterSec(a.screenId) * 1000 ? key : null;
}

export function shouldShootOnRequest(shotAt: string | null | undefined, remembered: string | null): boolean {
  return !!shotAt && shotAt !== remembered;
}

/** ชื่อใหม่ทุกครั้ง: CDN ของ Supabase แคช path เดิม เขียนทับแล้วอาจได้ภาพเก่า */
export const shotPathFor = (screenId: number, nowMs: number) => `signage/shots/${screenId}-${nowMs}.jpg`;

/** สถานะที่หลังบ้านแสดง */
export function shotView(a: { capable: boolean; shotAt: string | null; shotStatus: ShotStatus | null; hours: Hours; holidays: ReadonlySet<string>; now: Date }): ShotView {
  if (!a.capable) return { kind: "unsupported", at: a.shotAt };
  if (isOpenNow(a.hours, a.now, a.holidays)) {
    const start = roundStartMs(a.now, a.hours);
    const stale = !a.shotAt || new Date(a.shotAt).getTime() < start;
    if (a.now.getTime() >= start + SHOT_GRACE_MIN * 60_000 && stale) return { kind: "missed", at: a.shotAt };
  }
  if (!a.shotAt) return { kind: "none", at: null };
  if (a.shotStatus === "ok" || a.shotStatus === "not_visible") return { kind: a.shotStatus, at: a.shotAt };
  return { kind: "missed", at: a.shotAt };
}
