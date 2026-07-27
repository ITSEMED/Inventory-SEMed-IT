import type { RepairStatus } from "@prisma/client";

/**
 * ป้ายภาษาไทยของ RepairStatus — แหล่งเดียว (เดิมประกาศซ้ำใน 7+ ไฟล์ คำไทยไม่ตรงกัน
 * เช่น "รับคืนแล้ว" vs "คืนแล้ว", "รอส่ง" vs "รอส่งซ่อม" vs "รอส่ง/กำลังทำ" vs "เปิดใบงาน")
 * ยึดตามคำที่ /repairs (หน้าหลัก) ใช้ เพราะเป็นเวอร์ชันที่ไฟล์ส่วนใหญ่ใช้อยู่แล้ว
 */
export const REPAIR_STATUS_LABEL: Record<RepairStatus, string> = {
  open: "รอส่ง",
  in_progress: "กำลังซ่อม",
  returned: "รับคืนแล้ว",
  cancelled: "ยกเลิก",
};

/** ใช้กับ <Badge variant=...> ที่ reuse สีสถานะ asset (active/spare/repair/retired/lost) อยู่แล้ว */
export const REPAIR_STATUS_BADGE_VARIANT: Record<RepairStatus, "active" | "spare" | "repair" | "retired" | "lost"> = {
  open: "spare",
  in_progress: "repair",
  returned: "active",
  cancelled: "retired",
};

/** ใช้กับจุดที่ต้องการ cls (border/bg/text เต็ม) + จุดสี (dot) เอง เช่นหน้ารายละเอียดใบซ่อม/ไทม์ไลน์ */
export const REPAIR_STATUS_META: Record<RepairStatus, { label: string; cls: string; dot: string }> = {
  open:        { label: REPAIR_STATUS_LABEL.open,        cls: "border-slate-500/30 bg-slate-500/15 text-slate-300",   dot: "bg-slate-400" },
  in_progress: { label: REPAIR_STATUS_LABEL.in_progress, cls: "border-amber-500/30 bg-amber-500/15 text-amber-500",   dot: "bg-amber-500" },
  returned:    { label: REPAIR_STATUS_LABEL.returned,    cls: "border-emerald-500/30 bg-emerald-500/15 text-emerald-500", dot: "bg-emerald-500" },
  cancelled:   { label: REPAIR_STATUS_LABEL.cancelled,   cls: "border-red-500/30 bg-red-500/15 text-red-500",         dot: "bg-red-500" },
};
