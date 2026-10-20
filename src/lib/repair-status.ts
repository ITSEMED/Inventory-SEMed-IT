import type { RepairStatus } from "@prisma/client";

/**
 * ป้ายภาษาไทยของ RepairStatus — แหล่งเดียว (เดิมประกาศซ้ำใน 7+ ไฟล์ คำไทยไม่ตรงกัน
 * เช่น "รับคืนแล้ว" vs "คืนแล้ว", "รอส่ง" vs "รอส่งซ่อม" vs "รอส่ง/กำลังทำ" vs "เปิดใบงาน")
 * ยึดตามคำที่ /repairs (หน้าหลัก) ใช้ เพราะเป็นเวอร์ชันที่ไฟล์ส่วนใหญ่ใช้อยู่แล้ว
 */
export const REPAIR_STATUS_LABEL: Record<RepairStatus, string> = {
  open: "รอส่ง",
  in_progress: "กำลังซ่อม",
  waiting_parts: "รออะไหล่",
  returned: "รับคืนแล้ว",
  cancelled: "ยกเลิก",
};

/**
 * สถานะที่ถือว่า "ใบยังเปิดอยู่" = งานซ่อมยังไม่จบ
 *
 * เดิม literal `["open","in_progress"]` กระจายอยู่ 8+ ที่ และแต่ละที่ใส่ `deletedAt: null` ไม่เท่ากัน
 * (assets.ts ลืมใส่) ทำให้แต่ละหน้านับได้ไม่เท่ากัน — ใช้ตัวนี้ที่เดียว
 */
export const OPEN_REPAIR_STATUSES = ["open", "in_progress", "waiting_parts"] as const satisfies readonly RepairStatus[];

/**
 * where กลางของ "ใบซ่อมที่ยังเปิดอยู่" — รวม `deletedAt: null` มาให้แล้ว
 *
 * นี่คือแหล่งความจริงของคำว่า "กำลังซ่อม" ทั้งระบบ **ไม่ใช่** `Asset.status === "repair"`
 * เพราะสองอย่างนั้นหลุดจากกันได้ (ซ่อมเฉพาะอะไหล่จงใจไม่แตะสถานะเครื่อง + เคยมีเคสที่เครื่อง
 * ถูกตีกลับเป็น spare ทั้งที่ใบยังเปิด) — ดูกฎ data-quality `open-ticket-status-mismatch`
 */
// ห้ามใส่ `as const` — Prisma ต้องการ `in` เป็น array ที่แก้ได้ (readonly tuple จะ type error)
export const OPEN_TICKET_WHERE: { deletedAt: null; status: { in: RepairStatus[] } } = {
  deletedAt: null,
  status: { in: [...OPEN_REPAIR_STATUSES] },
};

/** เวอร์ชันฝั่ง JS สำหรับกรอง array ที่ query มาแล้ว (คู่กับ OPEN_TICKET_WHERE ฝั่ง SQL) */
export function isOpenRepairStatus(status: string): boolean {
  return (OPEN_REPAIR_STATUSES as readonly string[]).includes(status);
}

/** ใช้กับ <Badge variant=...> ที่ reuse สีสถานะ asset (active/spare/repair/retired/lost) อยู่แล้ว */
export const REPAIR_STATUS_BADGE_VARIANT: Record<RepairStatus, "active" | "spare" | "repair" | "retired" | "lost"> = {
  open: "spare",
  in_progress: "repair",
  waiting_parts: "lost",
  returned: "active",
  cancelled: "retired",
};

/** ใช้กับจุดที่ต้องการ cls (border/bg/text เต็ม) + จุดสี (dot) เอง เช่นหน้ารายละเอียดใบซ่อม/ไทม์ไลน์ */
export const REPAIR_STATUS_META: Record<RepairStatus, { label: string; cls: string; dot: string }> = {
  open:          { label: REPAIR_STATUS_LABEL.open,          cls: "border-violet/30 bg-violet/15 text-violet",       dot: "bg-violet" },
  in_progress:   { label: REPAIR_STATUS_LABEL.in_progress,   cls: "border-warm/30 bg-warm/15 text-warm",             dot: "bg-warm" },
  waiting_parts: { label: REPAIR_STATUS_LABEL.waiting_parts, cls: "border-sky/30 bg-sky/15 text-sky",                dot: "bg-sky" },
  returned:      { label: REPAIR_STATUS_LABEL.returned,      cls: "border-primary/30 bg-primary/15 text-primary",   dot: "bg-primary" },
  cancelled:     { label: REPAIR_STATUS_LABEL.cancelled,     cls: "border-border-strong/50 bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
};

/**
 * ใบซ่อมรับอะไหล่ (เบิกจากคลัง/ซื้อเฉพาะงาน) ได้ไหม — คืนข้อความเหตุผลถ้าไม่ได้ · null = ได้
 * ใบที่ยกเลิก/ลบไปแล้วไม่มีงานให้ใช้อะไหล่ ส่วนใบที่รับคืนแล้วปิดค่าซ่อมจริง (`cost`) ไปแล้ว
 * เบิกเพิ่มทีหลังจะทำให้ค่าอะไหล่ของใบเปลี่ยนเองย้อนหลัง
 */
export function repairTicketPartsBlockReason(ticket: { status: RepairStatus; deletedAt: Date | null } | null): string | null {
  if (!ticket || ticket.deletedAt) return "ไม่พบใบซ่อมนี้";
  if (ticket.status === "cancelled") return "ใบซ่อมนี้ถูกยกเลิกแล้ว — เบิกอะไหล่เข้าใบนี้ไม่ได้";
  if (ticket.status === "returned") return "ใบซ่อมนี้ปิดงาน (รับคืน) แล้ว — เบิกอะไหล่เข้าใบนี้ไม่ได้";
  return null;
}
