import type { MovementType } from "@prisma/client";
import type { LucideIcon } from "lucide-react";
import { ArrowRightLeft, Undo2, Wrench, PackageCheck, PackagePlus, Trash2, HelpCircle } from "lucide-react";

/**
 * ป้ายภาษาไทยของ MovementType — แหล่งเดียว (เดิมประกาศซ้ำใน 3 ไฟล์ คำไทยไม่ตรงกัน เช่น
 * assign = "เบิก / จ่าย" vs "จ่ายออก" vs "เบิก", retire = "จำหน่าย / ยกเลิก" vs "ตัดจำหน่าย" vs "จำหน่าย"
 * — เหตุการณ์เดียวกันอ่านคนละคำระหว่างไทม์ไลน์อุปกรณ์/dashboard/หน้า movements)
 * ยึดจาก movement-timeline.tsx (ไทม์ไลน์หน้าอุปกรณ์) เพราะครอบคลุมครบ 8 ค่าที่สุด
 */
export const MOVEMENT_TYPE_LABEL: Record<MovementType, string> = {
  receive: "รับเข้าคลัง",
  assign: "เบิก / จ่าย",
  return: "คืนเข้าคลัง",
  repair_out: "ส่งซ่อม",
  repair_in: "รับกลับจากซ่อม",
  retire: "จำหน่าย / ยกเลิก",
  transfer: "โอนย้าย",
  lost: "สูญหาย",
};

/** ป้ายสั้น — ใช้ในที่แคบ (badge/dashboard) */
export const MOVEMENT_TYPE_LABEL_SHORT: Record<MovementType, string> = {
  receive: "รับเข้าคลัง",
  assign: "เบิก",
  return: "คืน",
  repair_out: "ส่งซ่อม",
  repair_in: "รับซ่อมคืน",
  retire: "จำหน่าย",
  transfer: "โอนย้าย",
  lost: "สูญหาย",
};

export const MOVEMENT_TYPE_ICON: Record<MovementType, LucideIcon> = {
  receive: PackagePlus,
  assign: ArrowRightLeft,
  return: Undo2,
  repair_out: Wrench,
  repair_in: PackageCheck,
  retire: Trash2,
  transfer: ArrowRightLeft,
  lost: HelpCircle,
};

export const MOVEMENT_TYPE_COLOR: Record<MovementType, string> = {
  receive: "text-sky-500",
  assign: "text-emerald-500",
  return: "text-sky-500",
  repair_out: "text-amber-500",
  repair_in: "text-emerald-500",
  retire: "text-zinc-500",
  transfer: "text-violet-500",
  lost: "text-red-500",
};

/** ใช้กับ <Badge variant=...> ที่ reuse สีสถานะ asset (active/spare/repair/retired/lost) */
export const MOVEMENT_TYPE_BADGE_VARIANT: Record<MovementType, "active" | "spare" | "repair" | "retired" | "lost"> = {
  receive: "spare",
  assign: "active",
  return: "spare",
  repair_out: "repair",
  repair_in: "spare",
  retire: "retired",
  transfer: "active",
  lost: "lost",
};
