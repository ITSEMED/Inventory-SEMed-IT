// ตรวจชุดยอดการเล่นที่ทีวีส่งมา (POST /api/signage/plays) — pure
// สเปก: docs/superpowers/specs/2026-10-28-signage-play-report-design.md ข้อ 2
// แถวเก่าเกินช่วงที่รับ = ข้ามเฉพาะแถวนั้น (ทีวีออฟไลน์นาน ถ้าปฏิเสธทั้งชุดจะเสียยอดวันที่ยังรับได้)
// 400 = รูปแบบผิด · 422 = รูปแบบถูกแต่ค่าเป็นไปไม่ได้ (วันอนาคต / วินาทีต่อชั่วโมงเกิน) — ทั้งสองแบบหน้าเล่นทิ้งชุดนั้น ไม่ส่งซ้ำ
import { type PlayKind, type PlayRow, thHourParts } from "./play-tally.pure";

export const PLAY_BATCH_MAX_ROWS = 2000;
export const PLAY_MAX_AGE_DAYS = 35;
/** วินาทีรวมทุกชนิดต่อ (วัน, ชั่วโมง) — 3600 + เผื่อนาฬิกาเหลื่อม */
export const PLAY_HOUR_SEC_CAP = 3900;
/** เก็บชุดที่รับแล้วกี่วัน (กันส่งซ้ำ) — ต้องนานกว่า PLAY_MAX_AGE_DAYS ไม่งั้นทีวีที่ออฟไลน์นานแล้วส่งชุดเดิมซ้ำจะถูกนับซ้ำ */
export const PLAY_BATCH_KEEP_DAYS = 40;

const KINDS: readonly PlayKind[] = ["media", "bcast", "guest", "idle"];
const BATCH_RE = /^[A-Za-z0-9_-]{16,64}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

type Result = { ok: true; batchId: string; rows: PlayRow[] } | { ok: false; status: 400 | 422; error: string };

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export function validatePlayBatch(body: unknown, nowMs: number): Result {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, status: 400, error: "body" };
  const b = body as { batchId?: unknown; rows?: unknown };
  if (typeof b.batchId !== "string" || !BATCH_RE.test(b.batchId)) return { ok: false, status: 400, error: "batchId" };
  if (!Array.isArray(b.rows) || b.rows.length === 0 || b.rows.length > PLAY_BATCH_MAX_ROWS) return { ok: false, status: 400, error: "rows" };

  const today = thHourParts(nowMs).day;
  const maxDay = addDays(today, 1), minDay = addDays(today, -PLAY_MAX_AGE_DAYS);
  const merged = new Map<string, PlayRow>();
  for (const raw of b.rows) {
    if (!raw || typeof raw !== "object") return { ok: false, status: 400, error: "row" };
    const r = raw as Record<string, unknown>;
    const kind = r.kind as PlayKind;
    if (typeof r.day !== "string" || !DAY_RE.test(r.day) || addDays(r.day, 0) !== r.day) return { ok: false, status: 400, error: "day" };
    if (!KINDS.includes(kind)) return { ok: false, status: 400, error: "kind" };
    if (!isInt(r.hour, 0, 23) || !isInt(r.ref, 0, 2_147_483_647) || !isInt(r.plays, 0, 5000) || !isInt(r.sec, 0, 3600) || (r.plays === 0 && r.sec === 0)) {
      return { ok: false, status: 400, error: "value" };
    }
    if ((kind === "guest" || kind === "idle") && r.ref !== 0) return { ok: false, status: 400, error: "ref" };
    if (r.day > maxDay) return { ok: false, status: 422, error: "day-range" };
    if (r.day < minDay) continue;
    const key = `${r.day}|${r.hour}|${kind}|${r.ref}`;
    const cur = merged.get(key);
    if (cur) { cur.plays += r.plays; cur.sec += r.sec; }
    else merged.set(key, { day: r.day, hour: r.hour, kind, ref: r.ref, plays: r.plays, sec: r.sec });
  }

  const perHour = new Map<string, number>();
  for (const r of merged.values()) {
    const k = `${r.day}|${r.hour}`;
    const s = (perHour.get(k) ?? 0) + r.sec;
    if (s > PLAY_HOUR_SEC_CAP) return { ok: false, status: 422, error: "hour-sec" };
    perHour.set(k, s);
  }
  return { ok: true, batchId: b.batchId, rows: [...merged.values()] };
}
