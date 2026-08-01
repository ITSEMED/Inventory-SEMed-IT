import type { RepairStatus } from "@prisma/client";
import { REPAIR_STATUS_LABEL } from "@/lib/repair-status";

export type Extra = Record<string, { label: string; value: unknown }>;
export type Row = {
  id: number; requestNo: string; trackToken: string | null; reporterName: string; reporterPhone: string | null;
  departmentId: number | null; departmentName: string | null;
  location: string; problemTypes: string[]; description: string; priority: string; status: string;
  incidentDate: string | null; createdAt: string;
  /** SLA "แก้ไขเสร็จ" (เดิม) */
  dueDate: string; overdue: boolean;
  /** SLA "ตอบรับ" (ใหม่) — ตอบรับแล้ว = respondedAt ไม่ null */
  responseDueDate: string; respondedAt: string | null; responseOverdue: boolean;
  assignedToEmail: string | null; resolutionNote: string | null;
  extraData: Extra | null; attachments: (string | null)[]; convertedTicketId?: number | null; convertedTicket: { ticketNo: string; status: RepairStatus } | null;
};
export type Staff = { email: string | null; fullName: string | null; team: string | null; level: string | null };

export const STATUS_META: Record<string, { label: string; variant: "active" | "spare" | "repair" | "retired" | "lost" }> = {
  new: { label: "ใหม่", variant: "spare" },
  reviewing: { label: "กำลังตรวจสอบ", variant: "repair" },
  on_hold: { label: "รอข้อมูลผู้แจ้ง", variant: "lost" },
  converted: { label: "แปลงเป็นใบซ่อม", variant: "active" },
  closed: { label: "ปิดแล้ว", variant: "retired" },
};

export const PRIORITY_META: Record<string, { label: string; short: string; className: string }> = {
  // แยกสีออกจากแบดจ์สถานะ (reviewing=amber) กันเหลืองชนเหลือง
  low:    { label: "ด่วน: ต่ำ", short: "ต่ำ", className: "border-slate-500/25 bg-slate-500/10 text-slate-600 dark:text-slate-300" },
  medium: { label: "ด่วน: ปานกลาง", short: "ปานกลาง", className: "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  high:   { label: "ด่วน: สูง", short: "สูง", className: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 dark:shadow-[0_0_10px_-3px_rgba(239,68,68,0.6)]" },
};

export const PRIORITY_RANK: Record<string, number> = { high: 3, medium: 2, low: 1 };
/** ป้ายสถานะใบซ่อม (ใช้โชว์ใบซ่อมที่แปลงมาจากคำร้องนี้) — ยึดจาก src/lib/repair-status.ts ที่เดียวทั้งระบบ */
export const REPAIR_STATUS: Record<string, string> = REPAIR_STATUS_LABEL;

/**
 * คอลัมน์บนบอร์ด
 * NB: "แปลงเป็นใบซ่อมแล้ว" ไม่เท่ากับ "เสร็จแล้ว" — ใบซ่อมอาจยังเปิด/กำลังซ่อมอยู่เป็นสัปดาห์
 * จึงแยก "ส่งซ่อมอยู่" ออกมา ไม่ให้งานที่ยังค้างไปกองรวมกับงานที่จบแล้วจนหลุดสายตา
 */
export const COLUMNS = [
  { key: "new",       label: "ใหม่",            accent: "sky",     hint: "ยังไม่มีใครรับ" },
  { key: "reviewing", label: "กำลังตรวจสอบ",    accent: "amber",   hint: "กำลังดำเนินการ" },
  { key: "on_hold",   label: "รอข้อมูลผู้แจ้ง", accent: "violet",  hint: "รอตอบกลับ" },
  { key: "repairing", label: "ส่งซ่อมอยู่",     accent: "cyan",    hint: "เปิดใบซ่อมแล้ว ยังไม่ได้คืน" },
  { key: "closed",    label: "ปิดแล้ว",         accent: "emerald", hint: "จบงานแล้ว" },
] as const;

export type ColumnKey = (typeof COLUMNS)[number]["key"];

/** ใบซ่อมที่ยังไม่จบ → คำร้องยังถือว่าค้างอยู่ */
const REPAIR_ACTIVE = new Set(["open", "in_progress"]);

export const ACCENT: Record<string, { bar: string; dot: string; text: string; ring: string; tint: string }> = {
  sky:     { bar: "bg-sky-500",     dot: "bg-sky-500",     text: "text-sky-600 dark:text-sky-400",         ring: "ring-sky-500/30",     tint: "border-sky-500/30 bg-sky-500/10" },
  amber:   { bar: "bg-amber-500",   dot: "bg-amber-500",   text: "text-amber-600 dark:text-amber-400",     ring: "ring-amber-500/30",   tint: "border-amber-500/30 bg-amber-500/10" },
  violet:  { bar: "bg-violet-500",  dot: "bg-violet-500",  text: "text-violet-600 dark:text-violet-400",   ring: "ring-violet-500/30",  tint: "border-violet-500/30 bg-violet-500/10" },
  cyan:    { bar: "bg-cyan-500",    dot: "bg-cyan-500",    text: "text-cyan-600 dark:text-cyan-400",       ring: "ring-cyan-500/30",    tint: "border-cyan-500/30 bg-cyan-500/10" },
  emerald: { bar: "bg-emerald-500", dot: "bg-emerald-500", text: "text-emerald-600 dark:text-emerald-400", ring: "ring-emerald-500/30", tint: "border-emerald-500/30 bg-emerald-500/10" },
};

/**
 * คำร้อง → คอลัมน์
 * converted ต้องดูสถานะ "ใบซ่อม" ต่อ: ยังซ่อมอยู่ = ส่งซ่อมอยู่ / คืนแล้ว-ยกเลิก = ปิดแล้ว
 */
export function columnOf(r: Pick<Row, "status" | "convertedTicket">): ColumnKey {
  switch (r.status) {
    case "new": return "new";
    case "reviewing": return "reviewing";
    case "on_hold": return "on_hold";
    case "converted": return REPAIR_ACTIVE.has(r.convertedTicket?.status ?? "") ? "repairing" : "closed";
    default: return "closed";
  }
}

/** ยังต้องมีคนทำอะไรกับมันอยู่ (ใช้จัดลำดับ triage + คิด SLA) */
export const isOpenish = (status: string) => status === "new" || status === "reviewing" || status === "on_hold";

/** สถานะที่แก้จากหน้ารายการได้ — "converted" ต้องเลือกอุปกรณ์ จึงทำได้แค่ในหน้ารายละเอียด */
export const EDITABLE_STATUSES = ["new", "reviewing", "on_hold", "closed"] as const;
export type EditableStatus = (typeof EDITABLE_STATUSES)[number];

/** ขั้นตอนงาน (stepper) — เรียงตรงกับ EDITABLE_STATUSES ทุกตัว ใช้แสดงในหน้ารายละเอียดคำร้อง */
export const WORKFLOW_STEPS: { key: EditableStatus; label: string }[] = [
  { key: "new", label: "ใหม่" },
  { key: "reviewing", label: "คัดกรอง" },
  { key: "on_hold", label: "พักไว้ / รอข้อมูล" },
  { key: "closed", label: "ปิด / แปลงเป็นใบซ่อม" },
];

/** สถานะปัจจุบัน → index ใน WORKFLOW_STEPS — "converted" นับเป็นขั้นสุดท้ายเหมือน "closed" */
export function stepIndexOf(status: string): number {
  if (status === "converted") return WORKFLOW_STEPS.length - 1;
  const idx = EDITABLE_STATUSES.indexOf(status as EditableStatus);
  return idx === -1 ? 0 : idx;
}

/** คอลัมน์ของสถานะหนึ่ง ๆ (ใช้หา accent/ป้าย) */
export const COLUMN_BY_KEY = Object.fromEntries(COLUMNS.map((c) => [c.key, c])) as Record<ColumnKey, (typeof COLUMNS)[number]>;

export function fmtDue(iso: string) {
  return new Date(iso).toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** triage: เกินกำหนด → ด่วนสูง → เก่าสุดขึ้นบน; งานที่จบแล้วเรียงใหม่สุดก่อน */
export function triageSort(a: Row, b: Row) {
  if (isOpenish(a.status) !== isOpenish(b.status)) return isOpenish(a.status) ? -1 : 1;
  if (isOpenish(a.status)) {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    const pr = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
    if (pr !== 0) return pr;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  }
  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}
