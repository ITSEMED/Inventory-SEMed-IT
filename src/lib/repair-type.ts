import type { RepairType } from "@prisma/client";

/**
 * ป้ายแสดงผลของ RepairType.repair เปลี่ยนจาก "ซ่อม" เป็น "ส่งซ่อมภายนอก" เพื่อแยกจาก "internal" (ซ่อมภายใน)
 * NB: ค่า enum เดิม (`repair`) ไม่เปลี่ยน — ข้อมูลเก่าทั้งหมดใช้ค่านี้อยู่ และมันคือ "ส่งซ่อมภายนอก" จริงอยู่แล้ว
 */
export const REPAIR_TYPE_LABEL: Record<RepairType, string> = {
  repair: "ส่งซ่อมภายนอก",
  internal: "ซ่อมภายใน",
  claim: "เคลมประกัน",
};

/** ป้ายสั้น ใช้ในตาราง/badge แคบๆ */
export const REPAIR_TYPE_LABEL_SHORT: Record<RepairType, string> = {
  repair: "ส่งซ่อมนอก",
  internal: "ซ่อมภายใน",
  claim: "เคลม",
};

export const REPAIR_TYPE_BADGE_CLASS: Record<RepairType, string> = {
  repair: "border-border bg-muted text-muted-foreground",
  internal: "border-primary/30 bg-primary/15 text-primary",
  claim: "border-violet/30 bg-violet/15 text-violet",
};
