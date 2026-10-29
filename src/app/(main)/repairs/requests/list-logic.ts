import {
  type BusinessHoursConfig,
  DEFAULT_BUSINESS_HOURS,
  businessMinutesBetween,
  minutesPerDay,
  nextBusinessStart,
} from "@/lib/business-hours";
import { ACCENT, COLUMNS, columnOf, triageSort, type ColumnKey, type Row } from "./shared";
import type { RequestWorkflow } from "./workflow";

/** "testing" อยู่ใน ColumnKey แล้ว (บอร์ด IT มีขั้นนี้ตั้งแต่ 2569-10-29) — คงไว้ใน union เพื่อความเข้ากันได้ของ URL เดิม */
export type ListTabKey = "all" | "overdue" | "unassigned" | ColumnKey | "testing";
export type SortKey = "prio" | "recent";

/**
 * แท็บกรองของโหมดรายการ — เลือกได้ทีละอัน
 * `label: null` = ป้ายมาจาก useTicketLabels() (ผู้ใช้ตั้งเองได้) ห้าม hardcode
 */
export const LIST_TABS: readonly { key: ListTabKey; label: string | null; dot: string | null }[] = [
  { key: "all", label: "ทั้งหมด", dot: null },
  { key: "overdue", label: "เกินกำหนด", dot: "bg-destructive" },
  { key: "unassigned", label: "ยังไม่มอบหมาย", dot: "bg-muted-foreground" },
  ...COLUMNS.map((c) => ({ key: c.key as ListTabKey, label: null, dot: ACCENT[c.accent].dot })),
];

export type ListTab = { key: ListTabKey; label: string | null; dot: string | null };

/**
 * แท็บของโหมดรายการตามชุดขั้นตอนงานของกระดานนั้น (IT / โปรแกรมเมอร์) — ดู workflow.tsx
 * คอลัมน์ spotlight (เช่น "ใหม่") ถูกยกไปเป็นตารางแยกบนสุดของโหมดรายการแล้ว (new-requests-section.tsx)
 * จึงตัดออกจากแท็บที่นี่ — ไม่งั้นจะเหลือแท็บที่กดแล้วว่างเปล่าตลอดไป (ไม่มีทางมีแถวสถานะนี้หลงเหลือ
 * อยู่ในตารางล่างอีกเลย)
 */
export function buildListTabs(wf: RequestWorkflow): ListTab[] {
  return [
    { key: "all", label: "งานค้างทั้งหมด", dot: null },
    { key: "overdue", label: "เกินกำหนด", dot: "bg-destructive" },
    { key: "unassigned", label: "ยังไม่มอบหมาย", dot: "bg-muted-foreground" },
    ...wf.columns
      // คอลัมน์ที่หุบไว้บนกระดาน (ปกติคือ "ปิดแล้ว") ก็ถูกยกไปเป็นการ์ดแยกท้ายหน้า (closed-requests-section.tsx)
      // ตารางหลักจึงเหลือเฉพาะงานที่ยังไม่จบ — แท็บ "ทั้งหมด" = งานค้างทั้งหมด ไม่ใช่งานปิดปนงานค้าง
      .filter((c) => c.key !== wf.spotlightColumn && !wf.collapseColumns.includes(c.key))
      .map((c) => ({ key: c.key as ListTabKey, label: null, dot: ACCENT[c.accent].dot })),
  ];
}

/**
 * แยกแถวที่อยู่ในคอลัมน์ที่หุบไว้ (ปิดแล้ว) ออกจากงานค้าง — ตารางหลักของโหมดรายการใช้ `open`
 * ส่วน `closed` ไปอยู่การ์ด "ปิดแล้ว" ท้ายหน้า
 */
export function splitClosed(
  rows: Row[],
  colOf: (r: Row) => string,
  collapse: readonly string[]
): { open: Row[]; closed: Row[] } {
  const open: Row[] = [];
  const closed: Row[] = [];
  for (const r of rows) (collapse.includes(colOf(r)) ? closed : open).push(r);
  return { open, closed };
}

/** งานที่ปิดแล้ว เรียงตามเวลาปิดล่าสุดก่อน (ไม่มี closedAt ตกไปท้าย) — `limit` = null คือเอาทั้งหมด */
export function recentClosed(rows: Row[], limit: number | null): Row[] {
  const t = (r: Row) => (r.closedAt ? new Date(r.closedAt).getTime() : -Infinity);
  const sorted = [...rows].sort((a, b) => t(b) - t(a));
  return limit == null ? sorted : sorted.slice(0, limit);
}

export function matchTab(r: Row, tab: ListTabKey, colOf: (r: Row) => string = columnOf): boolean {
  if (tab === "all") return true;
  if (tab === "overdue") return r.overdue;
  if (tab === "unassigned") return !r.assignedToEmail;
  return colOf(r) === tab;
}

export function tabCounts(
  rows: Row[],
  tabs: readonly ListTab[] = LIST_TABS,
  colOf: (r: Row) => string = columnOf
): Record<ListTabKey, number> {
  const c = Object.fromEntries(tabs.map((t) => [t.key, 0])) as Record<ListTabKey, number>;
  for (const r of rows) for (const t of tabs) if (matchTab(r, t.key, colOf)) c[t.key]++;
  return c;
}

/** เรียงใหม่โดยไม่แตะ array เดิม (rows มาจาก useMemo ของผู้เรียก) */
export function listSort(rows: Row[], sort: SortKey, triage: (a: Row, b: Row) => number = triageSort): Row[] {
  const copy = [...rows];
  return sort === "prio"
    ? copy.sort(triage)
    : copy.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/**
 * ตอนนี้อยู่นอกเวลาทำการไหม — ใช้บอกผู้ใช้ว่า "ทำไมนาฬิกา SLA ไม่ขยับ" (ผู้ใช้แจ้ง 2569-09-02:
 * แจ้งปัญหาตอนใกล้เลิกงาน แถบ SLA ค้างตัวเลขเดิมข้ามคืน ดูเหมือนพัง ทั้งที่คำนวณถูกอยู่แล้ว —
 * `businessMinutesBetween` ไม่นับนาทีนอกเวลาทำการ นาฬิกาจึงหยุดจริง ๆ ไม่ใช่บั๊ก)
 *
 * ใช้ `nextBusinessStart` ตัวเดียวกับที่ `businessMinutesBetween`/`fmtRelDue` พึ่งอยู่แล้วแทนการ
 * เขียนตรรกะ workday/holiday ซ้ำเอง — ตามคำอธิบายในไฟล์ `business-hours.ts`: "อยู่ในเวลาทำการ
 * อยู่แล้ว → คืนค่าเดิม" ดังนั้นถ้าค่าที่ได้ต่างจาก `now` (คือเลื่อนไปข้างหน้า) แปลว่าตอนนี้อยู่
 * นอกเวลาทำการ
 */
export function isOutsideBusinessHours(nowMs: number, cfg: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS): boolean {
  return nextBusinessStart(new Date(nowMs), cfg).getTime() > nowMs;
}

/**
 * กำหนดส่งแบบสัมพัทธ์ — "เหลือ 3 ชม. 40 น." / "เกิน 4 วัน" / "ปิดแล้ว"
 * ช่วงชั่วโมงบอกนาทีต่อท้ายด้วย เพราะ SLA ด่วนสูงมีแค่ 4 ชม. — "เหลือ 3 ชม." เฉย ๆ
 * กินความต่างระหว่าง 3 ชม. 59 น. กับ 3 ชม. 01 น. ซึ่งเป็นคนละเรื่องกันสำหรับคนที่ต้องรีบ
 *
 * ⚠️ **นับเฉพาะเวลาทำการ** (ตั้งแต่ 2569-09-02) — ตอน 18:00 ต้องไม่บอกว่า "เหลือ 30 นาที"
 * ทั้งที่นาฬิกาจะเดินต่อ 08:00 วันรุ่งขึ้น · "วัน" ที่แสดงคือ **วันทำการ** ไม่ใช่วันปฏิทิน
 * ไม่ส่ง cfg มา = ใช้ค่าเริ่มต้น (จ.-ส. 08:00-17:00 ไม่รวมวันหยุดองค์กร)
 */
export function fmtRelDue(
  dueIso: string,
  nowMs: number,
  closed: boolean,
  cfg: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS
): { text: string; overdue: boolean; outsideHours: boolean } {
  if (closed) return { text: "ปิดแล้ว", overdue: false, outsideHours: false };
  const due = new Date(dueIso);
  const now = new Date(nowMs);
  const overdue = due.getTime() < nowMs;
  const mins = Math.floor(
    overdue ? businessMinutesBetween(due, now, cfg) : businessMinutesBetween(now, due, cfg)
  );
  const perDay = Math.max(1, minutesPerDay(cfg));
  let unit: string;
  if (mins < 60) unit = `${mins} นาที`;
  else if (mins < perDay) {
    const rest = mins % 60;
    unit = rest === 0 ? `${Math.floor(mins / 60)} ชม.` : `${Math.floor(mins / 60)} ชม. ${rest} น.`;
  } else unit = `${Math.floor(mins / perDay)} วันทำการ`;
  return { text: `${overdue ? "เกิน" : "เหลือ"} ${unit}`, overdue, outsideHours: isOutsideBusinessHours(nowMs, cfg) };
}

/**
 * สัดส่วนเวลา SLA ที่ใช้ไปแล้ว 0..1 (เกินกำหนด = 1 เต็มเสมอ)
 * คิดจาก createdAt → dueDate ที่ row-mapper คำนวณมาให้แล้ว ไม่ต้องรู้ว่า SLA กี่ชั่วโมง
 * รับ nowMs เข้ามาแทนเรียก Date.now() เอง — ค่าเดียวกับที่ server render กัน hydration mismatch
 *
 * นับเป็น "นาทีทำการ" เช่นเดียวกับ fmtRelDue — ไม่งั้นแถบจะไหลต่อทั้งคืนแล้วเช้ามาเต็มบาร์
 * ทั้งที่ยังไม่มีใครได้ทำงานสักนาที
 */
export function slaProgress(
  startIso: string,
  dueIso: string,
  nowMs: number,
  cfg: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS
): number {
  const start = new Date(startIso);
  const due = new Date(dueIso);
  const total = businessMinutesBetween(start, due, cfg);
  if (!(total > 0)) return 1; // เส้นตายเท่ากับ/ก่อนเวลาเริ่ม — ถือว่าหมดเวลาแล้ว ดีกว่าหาร 0
  const used = businessMinutesBetween(start, new Date(nowMs), cfg);
  return Math.min(1, Math.max(0, used / total));
}

/** ตัวอักษรแรกของชื่อ (รองรับอักขระไทย/emoji ผ่าน spread) */
export function initials(name: string | null): string {
  const t = name?.trim();
  return t ? [...t][0] : "+";
}

const AVATAR_TONES = [
  "bg-primary/20 text-primary",
  "bg-violet/20 text-violet",
  "bg-primary/20 text-primary",
  "bg-warm/20 text-warm",
] as const;

/** สีวงกลม avatar ตามคีย์ (อีเมล) — คีย์เดิมได้สีเดิมทุกครั้ง ไม่ต้องเก็บลง DB */
export function avatarTone(key: string | null): string {
  if (!key) return "bg-muted text-muted-foreground";
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

/** ตัดหน้า (client-side) — clamp page ให้อยู่ในช่วง [1, totalPages] เสมอ กันหน้าเดิมค้างตอน filter เปลี่ยนแล้วรายการเหลือน้อยลง */
export function paginate<T>(items: T[], page: number, pageSize: number): { items: T[]; totalPages: number; page: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const clamped = Math.min(Math.max(1, page), totalPages);
  const start = (clamped - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), totalPages, page: clamped };
}
