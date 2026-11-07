/**
 * "เรื่องที่ส่งจากเครื่องนี้" บนหน้า /service — คำร้องของฉันโดยไม่ต้องล็อกอิน (ผู้ใช้เลือกทางเลือก ก. 2569-11-07)
 * แบบ: docs/mockups/service-my-requests-nx-a.html
 *
 * ฟอร์มสาธารณะทั้ง 6 ตัวส่งเรื่องสำเร็จแล้ว (ServiceDone) จำรหัสติดตามไว้ใน localStorage ของเบราว์เซอร์นั้น
 * หน้า /service ดึงสถานะสดจาก server (getMySentStatuses) มาโชว์ — ไม่ผูกตัวตน ไม่ถามข้อมูลเพิ่ม
 *
 * กติกาการเก็บ (ผู้ใช้กำหนด 2569-11-07):
 *  - เรื่องที่ยังไม่ปิด เก็บไว้จนกว่าจะปิด ไม่หมดอายุ
 *  - เรื่องที่ปิดแล้ว เก็บต่ออีก 7 วันนับจากวันที่ปิด (ส่วนมากปิด SLA กันก่อน 7 วันพอ)
 *  - เก็บสูงสุด 10 เรื่อง — เกินแล้วดันเรื่องที่ปิดแล้วและเก่าสุดออกก่อน เรื่องที่ยังไม่ปิดไม่ถูกดันจนกว่าไม่มีทางเลือก
 *
 * ไฟล์ธรรมดา (ไม่มี "use client"/"use server") — ใช้ทั้งฝั่ง client, server action และเทสต์
 */

export type MySentKind = "repair" | "procurement" | "loan" | "access" | "design" | "idea";
export const MY_SENT_KINDS: readonly MySentKind[] = ["repair", "procurement", "loan", "access", "design", "idea"];

/** สีประจำบริการบนหน้า /service (ชุดเดียวกับป้าย nxhb-row) — repair แยกตามช่องรับงาน */
export type MySentService = "repair" | "his" | "crm" | "facility" | "design" | "procurement" | "loan" | "access" | "idea";
export type MySentTone = "ok" | "info" | "warn" | "off";

/** สถานะล่าสุดที่ server ส่งกลับ — เก็บสำเนาไว้ใน localStorage ด้วย เพื่อให้รายการขึ้นทันทีตอนเปิดหน้า */
export type MySentSnap = {
  no: string;
  title: string;
  svc: MySentService;
  kindLabel: string;
  status: string;
  tone: MySentTone;
  /** ms — วันที่ส่งเรื่อง */
  createdAt: number;
  /** ms — วันที่ปิด (null = ยังไม่ปิด) */
  closedAt: number | null;
};

export type MySent = { k: MySentKind; t: string; at: number; snap?: MySentSnap };

export const MY_SENT_KEY = "nxmy-sent";
export const MY_SENT_MAX = 10;
export const MY_SENT_CLOSED_KEEP_DAYS = 7;
const DAY_MS = 86_400_000;

export const MY_SENT_KIND_LABEL: Record<MySentKind, string> = {
  repair: "แจ้งปัญหา", procurement: "ขอเบิก", loan: "ยืมอุปกรณ์", access: "ขอสิทธิ์", design: "งานกราฟิก", idea: "ไอเดีย",
};

export const MY_SENT_TRACK_PREFIX: Record<MySentKind, string> = {
  repair: "/track", procurement: "/track-request", loan: "/track-loan", access: "/track-access", design: "/track-design", idea: "/track-idea",
};

export const mySentKey = (e: { k: MySentKind; t: string }) => `${e.k}:${e.t}`;

const TOKEN_RE = /^[0-9A-HJKMNP-TV-Z]{8}$/;

function isSnap(v: unknown): v is MySentSnap {
  if (!v || typeof v !== "object") return false;
  const s = v as Record<string, unknown>;
  return typeof s.no === "string" && typeof s.title === "string" && typeof s.status === "string" && typeof s.createdAt === "number"
    && (s.closedAt === null || typeof s.closedAt === "number");
}

/** อ่านค่าจาก localStorage — ค่าที่เสียหรือถูกแก้มือทิ้งไปเงียบ ๆ (ไม่ทำหน้าพัง) */
export function parseMySent(raw: string | null): MySent[] {
  if (!raw) return [];
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(data)) return [];
  const out: MySent[] = [];
  const seen = new Set<string>();
  for (const v of data) {
    if (!v || typeof v !== "object") continue;
    const e = v as Record<string, unknown>;
    if (!MY_SENT_KINDS.includes(e.k as MySentKind) || typeof e.t !== "string" || !TOKEN_RE.test(e.t) || typeof e.at !== "number") continue;
    const item: MySent = { k: e.k as MySentKind, t: e.t, at: e.at };
    if (isSnap(e.snap)) item.snap = e.snap;
    if (seen.has(mySentKey(item))) continue;
    seen.add(mySentKey(item));
    out.push(item);
  }
  return out;
}

const isClosed = (e: MySent) => e.snap?.closedAt != null;

/** ตัดเรื่องที่ปิดเกิน 7 วัน แล้วบีบให้เหลือไม่เกิน 10 เรื่อง (ดันเรื่องปิดแล้วที่เก่าสุดออกก่อน) · เรียงใหม่สุดก่อน */
export function pruneMySent(list: MySent[], now: number): MySent[] {
  const keep = list.filter((e) => !isClosed(e) || now - (e.snap!.closedAt as number) < MY_SENT_CLOSED_KEEP_DAYS * DAY_MS);
  keep.sort((a, b) => b.at - a.at);
  while (keep.length > MY_SENT_MAX) {
    let idx = -1;
    for (let i = keep.length - 1; i >= 0; i--) if (isClosed(keep[i])) { idx = i; break; }
    keep.splice(idx === -1 ? keep.length - 1 : idx, 1);
  }
  return keep;
}

/** จำเรื่องที่เพิ่งส่ง — ส่งซ้ำรหัสเดิม (กดย้อนกลับแล้วส่งหน้าเดิมซ้ำ) ไม่เพิ่มแถวซ้ำ */
export function addMySent(list: MySent[], e: { k: MySentKind; t: string }, now: number): MySent[] {
  const rest = list.filter((x) => mySentKey(x) !== mySentKey(e));
  return pruneMySent([{ k: e.k, t: e.t, at: now }, ...rest], now);
}

/** ใส่สถานะสดจาก server — null = ไม่พบเรื่องนี้แล้ว (ถูกลบ) ทิ้งออกจากเครื่อง · ไม่มีในผล = คงค่าเดิมไว้ */
export function applyMySentSnaps(list: MySent[], snaps: Record<string, MySentSnap | null>, now: number): MySent[] {
  const next: MySent[] = [];
  for (const e of list) {
    const key = mySentKey(e);
    if (!(key in snaps)) { next.push(e); continue; }
    const s = snaps[key];
    if (s) next.push({ ...e, snap: s });
  }
  return pruneMySent(next, now);
}
