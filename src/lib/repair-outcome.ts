import type { RepairOutcome } from "@prisma/client";

/**
 * ป้ายภาษาไทยของ RepairOutcome — แหล่งเดียว (สไตล์เดียวกับ repair-status.ts)
 * คนละเรื่องกับ RepairStatus (สถานะใบงาน) — outcome คือ "ผลที่เกิดกับตัวเครื่อง" หลังปิดงาน
 */
export const REPAIR_OUTCOME_LABEL: Record<RepairOutcome, string> = {
  repaired: "ซ่อมสำเร็จ",
  unrepairable: "ซ่อมไม่ได้ / ชำรุดถาวร",
  claimed_replaced: "เคลมประกัน ได้เครื่องใหม่",
  returned_unfixed: "คืนสภาพเดิม ไม่ได้ซ่อม",
};

/** ใช้กับจุดที่ต้องการ cls (border/bg/text) เช่น badge บนหน้ารายละเอียดใบซ่อม/ตารางรายงาน */
export const REPAIR_OUTCOME_META: Record<RepairOutcome, { label: string; cls: string }> = {
  repaired: { label: REPAIR_OUTCOME_LABEL.repaired, cls: "border-emerald-500/30 bg-emerald-500/15 text-emerald-500" },
  unrepairable: { label: REPAIR_OUTCOME_LABEL.unrepairable, cls: "border-red-500/30 bg-red-500/15 text-red-500" },
  claimed_replaced: { label: REPAIR_OUTCOME_LABEL.claimed_replaced, cls: "border-sky-500/30 bg-sky-500/15 text-sky-500" },
  returned_unfixed: { label: REPAIR_OUTCOME_LABEL.returned_unfixed, cls: "border-amber-500/30 bg-amber-500/15 text-amber-500" },
};

export const REPAIR_OUTCOME_OPTIONS: RepairOutcome[] = ["repaired", "unrepairable", "claimed_replaced", "returned_unfixed"];
