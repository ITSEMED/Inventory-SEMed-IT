import { IMPACT_META, URGENCY_META, type PriorityLevel } from "@/lib/request-priority";
import type { RepairStatus } from "@prisma/client";
import { REPAIR_STATUS_LABEL } from "@/lib/repair-status";
import { TH_TIME_ZONE } from "@/lib/utils";

export type Extra = Record<string, { label: string; value: unknown }>;
export type Row = {
  id: number; requestNo: string; trackToken: string | null; reporterName: string; reporterPhone: string | null;
  departmentId: number | null; departmentName: string | null;
  location: string; problemTypes: string[]; description: string; status: string;
  /** **ค่าที่ระบบคำนวณจากสองแกน ไม่ใช่ค่าที่ใครเลือก** (ดู src/lib/request-priority.ts + docs/adr/0018) */
  priority: string;
  /** ผลกระทบต่องานของผู้แจ้ง — คำให้การของผู้แจ้งเอง */
  impact: string;
  /** โอกาสลามตามความเห็น IT — **null = ยังไม่มีใครประเมิน** (ต่างจากประเมินแล้วได้ "ปานกลาง") */
  urgency: string | null;
  /** ใครประเมินโอกาสลาม เมื่อไร — ใช้แสดงที่มาของ priority บนหน้าใบ */
  urgencyAssessedAt: string | null; urgencyAssessedByEmail: string | null;
  incidentDate: string | null; createdAt: string;
  /** เวลาปิดงานจริง — null ตราบที่ยังไม่ปิด (รวมตอน "ส่งซ่อมอยู่") ใช้แสดงเวลาในขั้นสุดท้ายของ stepper */
  closedAt: string | null;
  /** SLA "แก้ไขเสร็จ" (เดิม) */
  dueDate: string; overdue: boolean;
  /** SLA "ตอบรับ" (ใหม่) — ตอบรับแล้ว = respondedAt ไม่ null */
  responseDueDate: string; respondedAt: string | null; responseOverdue: boolean;
  assignedToEmail: string | null; resolutionNote: string | null;
  /** นาทีทำการที่นาฬิกา SLA หยุดเดินไป (สถานะ "รออะไหล่") — 0 = ไม่เคยหยุด · เส้นตายใน dueDate รวมค่านี้แล้ว */
  pausedMinutes?: number;
  extraData: Extra | null; attachments: (string | null)[]; convertedTicketId?: number | null; convertedTicket: { ticketNo: string; status: RepairStatus } | null;
  /** ประเภทคำร้อง (RequestStream) — it_support/his/crm ปนกันได้แล้วตั้งแต่เปิดใช้ HIS/CRM (2569-09-05) */
  streamCode: string; streamName: string;
  /** คีย์สี ACCENT ของ stream (ตั้งได้ที่ /settings/service-desk) — it_support ไม่แสดงป้ายเลยตามที่ตกลงไว้ */
  streamAccent: string;
  /** ผู้แจ้งกดยืนยันเองจากหน้าติดตามว่าใช้งานได้แล้ว — สัญญาณ ไม่ใช่การปิดใบ (ดู docs/adr/0011) */
  reporterConfirmedAt: string | null;
  /** เวลาที่ผู้แจ้งพิมพ์ตอบกลับล่าสุดจากหน้าติดตาม (คอมเมนต์ที่ authorEmail = null) */
  reporterRepliedAt: string | null;
  /** วันที่โปรแกรมเมอร์ประเมิน+ยืนยันเองว่าจะแก้เสร็จ — มีความหมายเฉพาะ stream non-it_support (docs/adr/0012) */
  committedDueDate: string | null;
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
  // ใช้ทั้งบอร์ดโปรแกรมเมอร์ (HIS/CRM/facility) และบอร์ด IT (เปิดให้ IT ใช้ 2569-10-29 — ผู้ใช้ขอ)
  testing: { label: "รอทดสอบ/ยืนยันกับผู้แจ้ง", variant: "repair" },
  closed: { label: "ปิดแล้ว", variant: "retired" },
  // เลิกใช้แล้ว แต่ยังต้องมีป้ายกันแถวเก่าที่หลุดรอดมาแสดงผลเป็นค่าดิบ
  on_hold: { label: "รอข้อมูลผู้แจ้ง (เลิกใช้)", variant: "lost" },
};

export const PRIORITY_META: Record<string, { label: string; short: string; className: string }> = {
  // แยกสีออกจากแบดจ์สถานะ (reviewing=amber) กันเหลืองชนเหลือง
  low:    { label: "ด่วน: ต่ำ", short: "ต่ำ", className: "border-border-strong/40 bg-muted text-muted-foreground" },
  medium: { label: "ด่วน: ปานกลาง", short: "ปานกลาง", className: "border-violet/25 bg-violet/10 text-violet" },
  high:   { label: "ด่วน: สูง", short: "สูง", className: "border-destructive/30 bg-destructive/10 text-destructive" },
};

export const PRIORITY_RANK: Record<string, number> = { high: 3, medium: 2, low: 1 };
/** ป้ายสถานะใบซ่อม (ใช้โชว์ใบซ่อมที่แปลงมาจากคำร้องนี้) — ยึดจาก src/lib/repair-status.ts ที่เดียวทั้งระบบ */
export const REPAIR_STATUS: Record<string, string> = REPAIR_STATUS_LABEL;

/**
 * คอลัมน์บนบอร์ด — ตอนนี้ 1:1 กับสถานะจริงแล้ว
 * เดิมมีคอลัมน์สังเคราะห์ "repairing" เพราะ converted ถูกปั๊ม closed_at ทันทีที่แปลง
 * ทำให้ต้องไปแอบดูสถานะใบซ่อมเอาเอง ตอนนี้ converted แปลว่า "ส่งซ่อมอยู่" ตรงตัว
 */
/** accent ก่อนหน้านี้ "sky"/"violet"/"cyan" สามชื่อชี้ไปคลาสสีเดียวกันหมด (bg-violet ทั้งหมด) ทำให้
 *  "ใหม่"/"รออะไหล่"/"ส่งซ่อมอยู่" บนบอร์ดแยกไม่ออก — ตอนนี้ทั้ง 5 คีย์ชี้คลาสของตัวเองจริงแล้ว
 *  (ดู ACCENT ด้านล่าง — "sky" มีสีฟ้าจริงจาก --sky ใน globals.css)
 *  "ใหม่" เดิมใช้ "neutral" (เทา) จางจนดูเหมือนไม่มีสถานะแสดงเลย (ผู้ใช้แจ้ง 2569-08-20) — เปลี่ยนเป็น
 *  "rose" แทน (สีเดียวที่เหลือไม่ชนกับอีก 4 คอลัมน์) ให้แถว "ใหม่" เด่นขึ้นมาเป็นอันดับแรกที่ต้องมีคนรับ */
export const COLUMNS = [
  { key: "new",           label: "ใหม่",         accent: "rose",    hint: "ยังไม่มีใครรับ" },
  { key: "reviewing",     label: "กำลังตรวจสอบ", accent: "amber",   hint: "กำลังดำเนินการ" },
  { key: "waiting_parts", label: "รออะไหล่",     accent: "violet",  hint: "สั่งของแล้ว รอของถึง" },
  { key: "converted",     label: "ส่งซ่อมอยู่",  accent: "sky",     hint: "เปิดใบซ่อมแล้ว ยังไม่ได้คืน" },
  // เพิ่ม 2569-10-29 (ผู้ใช้ขอ แบบใน docs/mockups/it-testing-stage.src.html) — สีเทาเพราะอีก 5 สีถูกจองหมดแล้ว
  // (ฟ้าแบบช่องเดียวกันของ HIS จะชน "ส่งซ่อมอยู่") · นาฬิกา SLA หยุดระหว่างรอ ผ่าน RepairRequestPause reason "testing"
  { key: "testing",       label: "รอผู้แจ้งทดสอบ", accent: "neutral", hint: "แก้แล้ว รอผู้แจ้งยืนยัน · SLA หยุดนับ" },
  { key: "closed",        label: "ปิดแล้ว",      accent: "emerald", hint: "จบงานแล้ว" },
] as const;

export type ColumnKey = (typeof COLUMNS)[number]["key"];

/**
 * ⚠️ **ทั้ง 6 คีย์นี้ถูกจองไว้ให้ "ขั้นของงาน" แล้ว** — COLUMNS ใช้ครบ 5 (rose/amber/violet/sky/emerald)
 * และ PRIORITY_META ใช้ violet/destructive ซ้อนอีกชั้น
 *
 * **ห้ามเอาเฉดสีจากตารางนี้ไปสื่อ "หมวดงาน" (RequestStream) บนการ์ดใบเดียวกัน** — บนกระดาน triage
 * สีคือช่องสัญญาณที่เร็วที่สุด ถ้าสีหนึ่งแปลได้สองอย่าง (หมวดงาน / ขั้นของงาน) ความเร็วนั้นหายทันที
 * เคสจริงที่เคยเกิด: HIS ตั้ง accent เป็น violet ไปชนกับความเร่งด่วน "ปานกลาง" แล้วย้ายเป็น sky
 * ซึ่งก็ไปชนคอลัมน์ "ส่งซ่อมอยู่" ต่อ — เป็นการย้ายจุดชน ไม่ใช่แก้
 *
 * ป้าย stream จึงใช้ **รูปทรง** เป็นภาษาหลัก (แถบ/กรอบพื้นเทากลาง + ตัวอักษรหนา) แล้วเก็บ accent ไว้
 * ใช้แค่ "จุดสี" เล็ก ๆ เพื่อแยก HIS ออกจาก CRM เท่านั้น — ดู stream-badge.tsx
 */
export const ACCENT: Record<string, { bar: string; dot: string; text: string; ring: string; tint: string }> = {
  neutral: { bar: "bg-muted-foreground", dot: "bg-muted-foreground", text: "text-muted-foreground", ring: "ring-border",     tint: "border-border bg-muted/40" },
  amber:   { bar: "bg-warm",             dot: "bg-warm",             text: "text-warm",              ring: "ring-warm/30",    tint: "border-warm/30 bg-warm/10" },
  violet:  { bar: "bg-violet",           dot: "bg-violet",           text: "text-violet",            ring: "ring-violet/30",  tint: "border-violet/30 bg-violet/10" },
  sky:     { bar: "bg-sky",              dot: "bg-sky",              text: "text-sky",               ring: "ring-sky/30",     tint: "border-sky/30 bg-sky/10" },
  emerald: { bar: "bg-primary",          dot: "bg-primary",          text: "text-primary",           ring: "ring-primary/30", tint: "border-primary/30 bg-primary/10" },
  rose:    { bar: "bg-destructive",      dot: "bg-destructive",      text: "text-destructive",       ring: "ring-destructive/30", tint: "border-destructive/30 bg-destructive/10" },
};

/** คำร้อง → คอลัมน์ (on_hold ที่เลิกใช้แล้วให้ตกไปกอง "กำลังตรวจสอบ" ตามที่ย้ายข้อมูลไป)
 *  บอร์ดของโปรแกรมเมอร์ใช้ programmerColumnOf() แยกต่างหาก (src/lib/programmer-workflow.ts) ไม่ใช้ฟังก์ชันนี้ */
export function columnOf(r: Pick<Row, "status" | "convertedTicket">): ColumnKey {
  switch (r.status) {
    case "new": return "new";
    case "reviewing": return "reviewing";
    case "waiting_parts": return "waiting_parts";
    case "converted": return "converted";
    case "testing": return "testing";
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
export const EDITABLE_STATUSES = ["new", "reviewing", "waiting_parts", "testing", "closed"] as const;
export type EditableStatus = (typeof EDITABLE_STATUSES)[number];

/** ขั้นตอนงาน (stepper) ในหน้ารายละเอียดคำร้อง — เส้นทางจริงตั้งแต่รับเรื่องจนปิด */
export const WORKFLOW_STEPS: { key: string; label: string }[] = [
  { key: "new", label: "ใหม่" },
  { key: "reviewing", label: "คัดกรอง" },
  { key: "waiting_parts", label: "รออะไหล่" },
  { key: "converted", label: "ส่งซ่อมอยู่" },
  { key: "testing", label: "รอทดสอบ" },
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

/**
 * triage: เกินกำหนด → ด่วนสูง → เก่าสุดขึ้นบน; งานที่จบแล้วเรียงใหม่สุดก่อน
 * รับ `openish` เข้ามาเพราะแต่ละกระดานนิยาม "ยังต้องลงมือทำ" ไม่เหมือนกัน (บอร์ดโปรแกรมเมอร์หยุด
 * นาฬิกาที่ `testing` ส่วนบอร์ด IT หยุดที่ `converted` และ `testing` — ดู workflow.tsx)
 */
export function makeTriageSort(openish: (status: string) => boolean) {
  return function triage(a: Row, b: Row) {
    if (openish(a.status) !== openish(b.status)) return openish(a.status) ? -1 : 1;
    if (openish(a.status)) {
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
      const pr = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
      if (pr !== 0) return pr;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  };
}

/** triage ของบอร์ด IT (ค่าเริ่มต้นเดิม) */
export const triageSort = makeTriageSort(isOpenish);

/**
 * ข้อความอธิบายที่มาของ "ความสำคัญ" — ใช้เป็น tooltip บนป้ายทั้งการ์ดและแถวตาราง
 * ตั้งแต่ 2569-09-21 ค่านี้ไม่ใช่สิ่งที่ใครเลือกอีกต่อไป ถ้าไม่บอกที่มาจะมีคนถามทุกสัปดาห์ว่าทำไมใบนี้
 * ได้ระดับนี้ (ดู docs/adr/0018)
 */
export function priorityOriginTitle(r: Pick<Row, "impact" | "urgency">): string {
  const impact = IMPACT_META[(r.impact as PriorityLevel) ?? "medium"]?.label ?? r.impact;
  const urgency = r.urgency ? URGENCY_META[r.urgency as PriorityLevel]?.label : null;
  return `ความสำคัญ = ผลกระทบ "${impact}" (ผู้แจ้ง) × ${urgency ? `โอกาสลาม "${urgency}" (IT)` : "โอกาสลาม: ยังไม่มีใครใน IT ประเมิน"}`;
}
