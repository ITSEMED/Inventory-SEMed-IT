import type { MovementType } from "@prisma/client";
import type { LucideIcon } from "lucide-react";
import { ArrowRightLeft, Undo2, Wrench, PackageCheck, PackagePlus, Trash2, HelpCircle, LogOut, MapPin, Tag } from "lucide-react";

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
  transfer_out: "โอนออกนอกองค์กร",
  relocate: "ย้ายที่ตั้ง",
  recode: "เปลี่ยนรหัส",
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
  transfer_out: "โอนออก",
  relocate: "ย้ายที่ตั้ง",
  recode: "เปลี่ยนรหัส",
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
  transfer_out: LogOut,
  relocate: MapPin,
  recode: Tag,
};

/**
 * เดิม receive/return/transfer ทั้งสามใช้ text-violet ตัวเดียวกันหมด (repair_in ก็ซ้ำกับ assign
 * เป็น text-primary) — บนหน้าที่กางหลายประเภทให้เห็นพร้อมกัน (เช่น /movements, ไทม์ไลน์อุปกรณ์)
 * สีจึงแทบแยกไม่ออกว่าแถวไหนคือประเภทไหน ต้องอ่านตัวหนังสืออย่างเดียว
 * ปรับให้ 5 ประเภทที่ใช้บ่อยที่สุด (receive/assign/return/transfer/lost) ได้คนละสีจาก 5 โทนที่มี
 * ครบทุกโทน (sky/primary/violet/warm/destructive) — repair_in/repair_out/retire ที่เหลือ (ไม่โผล่ในหน้า
 * /movements แต่โผล่ในไทม์ไลน์อุปกรณ์ร่วมกับตัวอื่น) จับคู่ตามความหมายใกล้เคียงที่สุด:
 * repair_in คู่กับ return (ของไหลกลับเข้ามาเหมือนกัน), repair_out คู่กับ transfer (ของไหลออกไปที่อื่น)
 */
export const MOVEMENT_TYPE_COLOR: Record<MovementType, string> = {
  receive: "text-sky",
  assign: "text-primary",
  return: "text-violet",
  repair_out: "text-warm",
  repair_in: "text-violet",
  retire: "text-muted-foreground",
  transfer: "text-warm",
  lost: "text-destructive",
  transfer_out: "text-sky",
  relocate: "text-primary",
  recode: "text-sky",
};

/**
 * ป้ายชนิดแบบเม็ดยา (ไอคอน + คำ) สำหรับไทม์ไลน์ "เส้นทางการถือครอง"
 * เก็บไว้ที่นี่ที่เดียวเหมือน MOVEMENT_TYPE_COLOR — ห้ามเขียนคลาสสีซ้ำในคอมโพเนนต์
 * คู่สี 600/400 ให้คอนทราสต์ผ่านทั้งโหมดสว่างและมืด (DESIGN.md — light ไม่ใช่ของแถม)
 */
export const MOVEMENT_TYPE_PILL: Record<MovementType, string> = {
  receive: "text-sky border-sky/30 bg-sky/10",
  assign: "text-primary border-primary/30 bg-primary/10",
  return: "text-violet border-violet/30 bg-violet/10",
  repair_out: "text-warm border-warm/30 bg-warm/10",
  repair_in: "text-violet border-violet/30 bg-violet/10",
  retire: "text-muted-foreground border-border-strong/40 bg-muted",
  transfer: "text-warm border-warm/30 bg-warm/10",
  lost: "text-destructive border-destructive/30 bg-destructive/10",
  transfer_out: "text-sky border-sky/30 bg-sky/10",
  relocate: "text-primary border-primary/30 bg-primary/10",
  recode: "text-sky border-sky/30 bg-sky/10",
};

/** ใช้กับ <Badge variant=...> ที่ reuse สีสถานะ asset (active/spare/repair/retired/lost) */
export const MOVEMENT_TYPE_BADGE_VARIANT: Record<MovementType, "active" | "spare" | "repair" | "retired" | "lost" | "transferred"> = {
  receive: "spare",
  assign: "active",
  return: "spare",
  repair_out: "repair",
  repair_in: "spare",
  retire: "retired",
  transfer: "active",
  lost: "lost",
  transfer_out: "transferred",
  relocate: "active",
  recode: "active",
};
