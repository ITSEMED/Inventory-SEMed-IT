import type { RepairStatus } from "@prisma/client";
import { REPAIR_STATUS_LABEL } from "@/lib/repair-status";
import { TH_TIME_ZONE } from "@/lib/utils";

export type Extra = Record<string, { label: string; value: unknown }>;
export type Row = {
  id: number; requestNo: string; trackToken: string | null; reporterName: string; reporterPhone: string | null;
  departmentId: number | null; departmentName: string | null;
  location: string; problemTypes: string[]; description: string; priority: string; status: string;
  incidentDate: string | null; createdAt: string;
  /** เวลาปิดงานจริง — null ตราบที่ยังไม่ปิด (รวมตอน "ส่งซ่อมอยู่") ใช้แสดงเวลาในขั้นสุดท้ายของ stepper */
  closedAt: string | null;
  /** SLA "แก้ไขเสร็จ" (เดิม) */
  dueDate: string; overdue: boolean;
  /** SLA "ตอบรับ" (ใหม่) — ตอบรับแล้ว = respondedAt ไม่ null */
  responseDueDate: string; respondedAt: string | null; responseOverdue: boolean;
  assignedToEmail: string | null; resolutionNote: string | null;
  extraData: Extra | null; attachments: (string | null)[]; convertedTicketId?: number | null; convertedTicket: { ticketNo: string; status: RepairStatus } | null;
};
export type Staff = { email: string | null; fullName: string | null; team: string | null; level: string | null };

/**
 * ป้าย + สีของสถานะคำร้อง — **แหล่งเดียวของทั้งระบบ**
 * ticket-config.ts และ actions/repair-requests.ts อ่านจากที่นี่ ห้ามพิมพ์ป้ายซ้ำที่อื่น
 *
 * `converted` = "ส่งซ่อมอยู่" ไม่ใช่ "จบแล้ว" — คำร้องจะตามใบซ่อมไปจนเครื่องกลับมา
 * แล้วระบบถึงจะปิดให้เอง (ดู syncRequestFromTicket ใน lib/actions/repair-requests.ts)
 */
export const STATUS_META: Record<string, { label: string; variant: "active" | "spare" | "repair" | "retired" | "lost" }> = {
  new: { label: "ใหม่", variant: "spare" },
  reviewing: { label: "กำลังตรวจสอบ", variant: "repair" },
  waiting_parts: { label: "รออะไหล่", variant: "lost" },
  converted: { label: "ส่งซ่อมอยู่", variant: "active" },
  closed: { label: "ปิดแล้ว", variant: "retired" },
  // เลิกใช้แล้ว แต่ยังต้องมีป้ายกันแถวเก่าที่หลุดรอดมาแสดงผลเป็นค่าดิบ
  on_hold: { label: "รอข้อมูลผู้แจ้ง (เลิกใช้)", variant: "lost" },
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
 * คอลัมน์บนบอร์ด — ตอนนี้ 1:1 กับสถานะจริงแล้ว
 * เดิมมีคอลัมน์สังเคราะห์ "repairing" เพราะ converted ถูกปั๊ม closed_at ทันทีที่แปลง
 * ทำให้ต้องไปแอบดูสถานะใบซ่อมเอาเอง ตอนนี้ converted แปลว่า "ส่งซ่อมอยู่" ตรงตัว
 */
export const COLUMNS = [
  { key: "new",           label: "ใหม่",         accent: "sky",     hint: "ยังไม่มีใครรับ" },
  { key: "reviewing",     label: "กำลังตรวจสอบ", accent: "amber",   hint: "กำลังดำเนินการ" },
  { key: "waiting_parts", label: "รออะไหล่",     accent: "violet",  hint: "สั่งของแล้ว รอของถึง" },
  { key: "converted",     label: "ส่งซ่อมอยู่",  accent: "cyan",    hint: "เปิดใบซ่อมแล้ว ยังไม่ได้คืน" },
  { key: "closed",        label: "ปิดแล้ว",      accent: "emerald", hint: "จบงานแล้ว" },
] as const;

export type ColumnKey = (typeof COLUMNS)[number]["key"];

export const ACCENT: Record<string, { bar: string; dot: string; text: string; ring: string; tint: string }> = {
  sky:     { bar: "bg-sky-500",     dot: "bg-sky-500",     text: "text-sky-600 dark:text-sky-400",         ring: "ring-sky-500/30",     tint: "border-sky-500/30 bg-sky-500/10" },
  amber:   { bar: "bg-amber-500",   dot: "bg-amber-500",   text: "text-amber-600 dark:text-amber-400",     ring: "ring-amber-500/30",   tint: "border-amber-500/30 bg-amber-500/10" },
  violet:  { bar: "bg-violet-500",  dot: "bg-violet-500",  text: "text-violet-600 dark:text-violet-400",   ring: "ring-violet-500/30",  tint: "border-violet-500/30 bg-violet-500/10" },
  cyan:    { bar: "bg-cyan-500",    dot: "bg-cyan-500",    text: "text-cyan-600 dark:text-cyan-400",       ring: "ring-cyan-500/30",    tint: "border-cyan-500/30 bg-cyan-500/10" },
  emerald: { bar: "bg-emerald-500", dot: "bg-emerald-500", text: "text-emerald-600 dark:text-emerald-400", ring: "ring-emerald-500/30", tint: "border-emerald-500/30 bg-emerald-500/10" },
};

/** คำร้อง → คอลัมน์ (on_hold ที่เลิกใช้แล้วให้ตกไปกอง "กำลังตรวจสอบ" ตามที่ย้ายข้อมูลไป) */
export function columnOf(r: Pick<Row, "status" | "convertedTicket">): ColumnKey {
  switch (r.status) {
    case "new": return "new";
    case "reviewing": return "reviewing";
    case "waiting_parts": return "waiting_parts";
    case "converted": return "converted";
    case "on_hold": return "reviewing";
    default: return "closed";
  }
}

/**
 * ยังต้องให้ "ฝ่าย IT" ลงมือทำอยู่ (ใช้จัดลำดับ triage + นับ SLA)
 * ⚠️ `converted` ไม่นับ ทั้งที่คำร้องยังไม่ปิด — เพราะเครื่องอยู่ที่ร้านแล้ว
 * นาฬิกา SLA ของ IT หยุดตรงนี้ ไม่งั้นงานที่ส่งซ่อมนาน ๆ จะติดธง "เกินกำหนด" ทั้งที่ IT ทำครบแล้ว
 * (ความคืบหน้าหลังจากนี้ดูจากใบซ่อมแทน)
 */
export const OPENISH_STATUSES = ["new", "reviewing", "waiting_parts", "on_hold"] as const;
export const isOpenish = (status: string) => (OPENISH_STATUSES as readonly string[]).includes(status);

/** สถานะที่แก้จากหน้ารายการได้ — "converted" ตั้งเองไม่ได้ ต้องเลือกอุปกรณ์ผ่านการเปิดใบซ่อม */
export const EDITABLE_STATUSES = ["new", "reviewing", "waiting_parts", "closed"] as const;
export type EditableStatus = (typeof EDITABLE_STATUSES)[number];

/** ขั้นตอนงาน (stepper) ในหน้ารายละเอียดคำร้อง — เส้นทางจริงตั้งแต่รับเรื่องจนปิด */
export const WORKFLOW_STEPS: { key: string; label: string }[] = [
  { key: "new", label: "ใหม่" },
  { key: "reviewing", label: "คัดกรอง" },
  { key: "waiting_parts", label: "รออะไหล่" },
  { key: "converted", label: "ส่งซ่อมอยู่" },
  { key: "closed", label: "ปิดงาน" },
];

/** สถานะปัจจุบัน → index ใน WORKFLOW_STEPS */
export function stepIndexOf(status: string): number {
  // เลิกใช้แล้ว แถวเก่าถูกย้ายไป reviewing — แต่กันไว้เผื่อมีที่หลุดรอด
  if (status === "on_hold") return 1;
  const idx = WORKFLOW_STEPS.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

/** คอลัมน์ของสถานะหนึ่ง ๆ (ใช้หา accent/ป้าย) */
export const COLUMN_BY_KEY = Object.fromEntries(COLUMNS.map((c) => [c.key, c])) as Record<ColumnKey, (typeof COLUMNS)[number]>;

export function fmtDue(iso: string) {
  return new Date(iso).toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });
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
