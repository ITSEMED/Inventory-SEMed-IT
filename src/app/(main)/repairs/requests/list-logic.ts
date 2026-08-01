import { ACCENT, COLUMNS, columnOf, triageSort, type ColumnKey, type Row } from "./shared";

export type ListTabKey = "all" | "overdue" | "unassigned" | ColumnKey;
export type SortKey = "prio" | "recent";

/**
 * แท็บกรองของโหมดรายการ — เลือกได้ทีละอัน
 * `label: null` = ป้ายมาจาก useTicketLabels() (ผู้ใช้ตั้งเองได้) ห้าม hardcode
 */
export const LIST_TABS: readonly { key: ListTabKey; label: string | null; dot: string | null }[] = [
  { key: "all", label: "ทั้งหมด", dot: null },
  { key: "overdue", label: "เกินกำหนด", dot: "bg-red-500" },
  { key: "unassigned", label: "ยังไม่มอบหมาย", dot: "bg-slate-400" },
  ...COLUMNS.map((c) => ({ key: c.key as ListTabKey, label: null, dot: ACCENT[c.accent].dot })),
];

export function matchTab(r: Row, tab: ListTabKey): boolean {
  if (tab === "all") return true;
  if (tab === "overdue") return r.overdue;
  if (tab === "unassigned") return !r.assignedToEmail;
  return columnOf(r) === tab;
}

export function tabCounts(rows: Row[]): Record<ListTabKey, number> {
  const c = Object.fromEntries(LIST_TABS.map((t) => [t.key, 0])) as Record<ListTabKey, number>;
  for (const r of rows) for (const t of LIST_TABS) if (matchTab(r, t.key)) c[t.key]++;
  return c;
}

/** เรียงใหม่โดยไม่แตะ array เดิม (rows มาจาก useMemo ของผู้เรียก) */
export function listSort(rows: Row[], sort: SortKey): Row[] {
  const copy = [...rows];
  return sort === "prio"
    ? copy.sort(triageSort)
    : copy.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/** กำหนดส่งแบบสัมพัทธ์ — "เหลือ 2 ชม." / "เกิน 4 ชม." / "ปิดแล้ว" */
export function fmtRelDue(dueIso: string, nowMs: number, closed: boolean): { text: string; overdue: boolean } {
  if (closed) return { text: "ปิดแล้ว", overdue: false };
  const diff = new Date(dueIso).getTime() - nowMs;
  const overdue = diff < 0;
  const mins = Math.floor(Math.abs(diff) / 60000);
  const unit = mins < 60 ? `${mins} นาที` : mins < 1440 ? `${Math.floor(mins / 60)} ชม.` : `${Math.floor(mins / 1440)} วัน`;
  return { text: `${overdue ? "เกิน" : "เหลือ"} ${unit}`, overdue };
}

/** ตัวอักษรแรกของชื่อ (รองรับอักขระไทย/emoji ผ่าน spread) */
export function initials(name: string | null): string {
  const t = name?.trim();
  return t ? [...t][0] : "+";
}

const AVATAR_TONES = [
  "bg-primary/20 text-primary",
  "bg-violet-500/20 text-violet-600 dark:text-violet-300",
  "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300",
  "bg-amber-500/20 text-amber-600 dark:text-amber-300",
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
