// ประกาศด่วนของจอประชาสัมพันธ์ (pure) — ช่วงเวลามีผล ปลายทาง และตรวจอินพุต
// ทับทุกอย่างบนจอปลายทาง (รวมโหมดแขก และนอกเวลาเปิดจอ) ช่วง startsAt..endsAt (null = จนกว่าจะกดปิด)
// ห้าม import server-only/prisma/next ที่นี่ (หน้าเล่นทีวีใช้ activeBroadcast ด้วย)
import { type Hours, overrideEndsAt } from "./signage.pure";
import { parseSlideDoc, validateSlideDoc } from "./slide-doc.pure";

export type BroadcastWhen = "now30" | "now120" | "eod" | "manual" | "custom";
export const BROADCAST_WHENS: BroadcastWhen[] = ["now30", "now120", "eod", "manual", "custom"];
export const BROADCAST_MAX_DAYS = 30;
const DAY_MS = 86_400_000;
const TH_OFFSET_MS = 7 * 3600_000;

type TargetMode = "all" | "sites" | "screens";
/** ปลายทาง — targetMode เป็น string ได้ (แถวจาก DB) ค่าที่ไม่รู้จัก = ทุกจอ (ตรวจตอนบันทึกแล้ว) */
type Target = { targetMode: string; siteIds: number[]; screenIds: number[] };

export function broadcastTargetsScreen(b: Target, screen: { id: number; siteId: number }): boolean {
  if (b.targetMode === "sites") return b.siteIds.includes(screen.siteId);
  if (b.targetMode === "screens") return b.screenIds.includes(screen.id);
  return true;
}

/** ประกาศที่มีผล ณ nowMs (เริ่มแล้วและยังไม่หมดเวลา) — ซ้อนกันใช้อันที่เริ่มทีหลัง */
export function activeBroadcast<T extends { startsAt: string; endsAt: string | null }>(list: T[], nowMs: number): T | null {
  let best: T | null = null;
  for (const b of list) {
    const s = Date.parse(b.startsAt);
    if (!(s <= nowMs) || (b.endsAt !== null && !(Date.parse(b.endsAt) > nowMs))) continue;
    if (!best || s > Date.parse(best.startsAt)) best = b;
  }
  return best;
}

/** ช่วงเวลาจากตัวเลือก — "ถึงสิ้นเวลาทำการ" ที่กดหลังเวลาปิดแล้ว = ถึงเที่ยงคืนวันนั้น (เวลาไทย) */
export function broadcastWindow(
  when: BroadcastWhen, now: Date, hours: Hours, custom?: { startsAt: string; endsAt: string | null },
): { startsAt: Date; endsAt: Date | null } {
  if (when === "custom" && custom) return { startsAt: new Date(custom.startsAt), endsAt: custom.endsAt ? new Date(custom.endsAt) : null };
  if (when === "manual") return { startsAt: now, endsAt: null };
  if (when === "eod") {
    const close = overrideEndsAt("eod", now, hours)!;
    if (close.getTime() > now.getTime()) return { startsAt: now, endsAt: close };
    const thDay = Math.floor((now.getTime() + TH_OFFSET_MS) / DAY_MS);
    return { startsAt: now, endsAt: new Date((thDay + 1) * DAY_MS - TH_OFFSET_MS) };
  }
  return { startsAt: now, endsAt: new Date(now.getTime() + (when === "now30" ? 30 : 120) * 60_000) };
}

export type BroadcastInputLike = { targetMode: TargetMode; siteIds: number[]; screenIds: number[] } & {
  title: string;
  /** สไลด์ข้อความ (ค่าดิบจาก client) — มีได้อย่างเดียวกับ mediaId */
  doc?: unknown;
  mediaId?: number | null;
  when: BroadcastWhen;
  /** ISO — เฉพาะ when = "custom" */
  startsAt?: string | null;
  endsAt?: string | null;
};

const isIso = (s: unknown): s is string => typeof s === "string" && !Number.isNaN(Date.parse(s));

/** ตรวจอินพุตประกาศด่วน — คืน map ช่อง → ข้อความ (ว่าง = ผ่าน) */
export function validateBroadcastInput(i: BroadcastInputLike, nowMs: number): Record<string, string> {
  const e: Record<string, string> = {};
  const title = (i.title ?? "").trim();
  if (!title) e.title = "ใส่หัวข้อประกาศ";
  else if (title.length > 120) e.title = "หัวข้อยาวเกิน 120 ตัวอักษร";

  const hasDoc = i.doc !== null && i.doc !== undefined;
  const hasMedia = i.mediaId !== null && i.mediaId !== undefined;
  if (hasDoc === hasMedia) e.content = "เลือกอย่างใดอย่างหนึ่ง: พิมพ์ข้อความ หรือใช้สื่อที่มี";
  else if (hasDoc) {
    const d = parseSlideDoc(i.doc);
    const m = d ? validateSlideDoc(d) : "สไลด์ไม่ถูกต้อง";
    if (m) e.content = m;
  } else if (!Number.isInteger(i.mediaId) || (i.mediaId as number) < 1) e.content = "สื่อที่เลือกไม่ถูกต้อง";

  if (i.targetMode === "sites") { if (!i.siteIds?.length) e.targets = "เลือกสาขาอย่างน้อย 1 สาขา"; }
  else if (i.targetMode === "screens") { if (!i.screenIds?.length) e.targets = "เลือกจออย่างน้อย 1 จอ"; }
  else if (i.targetMode !== "all") e.targets = "ปลายทางไม่ถูกต้อง";

  if (!BROADCAST_WHENS.includes(i.when)) e.when = "เลือกเวลาประกาศ";
  else if (i.when === "custom") {
    if (!isIso(i.startsAt)) e.startsAt = "ใส่วันเวลาเริ่ม";
    else if (Date.parse(i.startsAt) > nowMs + BROADCAST_MAX_DAYS * DAY_MS) e.startsAt = `ตั้งล่วงหน้าได้ไม่เกิน ${BROADCAST_MAX_DAYS} วัน`;
    // เว้นเวลาสิ้นสุด = จนกว่าจะกดปิด
    if (i.endsAt === null || i.endsAt === undefined || i.endsAt === "") { /* ไม่มีวันสิ้นสุด */ }
    else if (!isIso(i.endsAt)) e.endsAt = "วันเวลาสิ้นสุดไม่ถูกต้อง";
    else if (Date.parse(i.endsAt) <= nowMs) e.endsAt = "เวลาสิ้นสุดผ่านไปแล้ว";
    else if (isIso(i.startsAt) && Date.parse(i.endsAt) <= Date.parse(i.startsAt)) e.endsAt = "เวลาสิ้นสุดต้องหลังเวลาเริ่ม";
    else if (isIso(i.startsAt) && Date.parse(i.endsAt) - Date.parse(i.startsAt) > BROADCAST_MAX_DAYS * DAY_MS) e.endsAt = `ประกาศได้นานไม่เกิน ${BROADCAST_MAX_DAYS} วัน`;
  }
  return e;
}

/** manifest ส่งประกาศที่จะเริ่มภายในกี่ ชม. — เท่ากับอายุ URL เซ็น (จอออฟไลน์ทั้งคืนยังเริ่มประกาศได้ตามเวลา) */
export const BROADCAST_LOOKAHEAD_MS = 26 * 3600_000;

/** ประกาศที่ต้องส่งให้จอนี้: ยังไม่ปิด · ยังไม่หมดเวลา · เริ่มภายใน 26 ชม. · จอนี้อยู่ในปลายทาง — เรียงตามเวลาเริ่ม */
export function broadcastsForManifest<T extends Target & { id: number; startsAt: Date; endsAt: Date | null; endedAt: Date | null }>(
  rows: T[], screen: { id: number; siteId: number }, nowMs: number,
): T[] {
  return rows
    .filter((r) => r.endedAt === null && (r.endsAt === null || r.endsAt.getTime() > nowMs)
      && r.startsAt.getTime() < nowMs + BROADCAST_LOOKAHEAD_MS && broadcastTargetsScreen(r, screen))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id - b.id);
}

/** จอในปลายทางที่สื่อไฟล์นี้ขึ้นไม่ได้เพราะไม่มีไฟล์แนวของจอ (เว็บ/สไลด์ = 0) */
export function broadcastOrientationGap(
  media: { kind: string; hasLand: boolean; hasPort: boolean }, screens: { orientation: "land" | "port_right" | "port_left" }[],
): number {
  if (media.kind !== "file") return 0;
  return screens.filter((s) => (s.orientation === "land" ? !media.hasLand : !media.hasPort)).length;
}
