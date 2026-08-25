import type { RepairOutcome } from "@prisma/client";

/**
 * ป้ายภาษาไทยของ RepairOutcome — แหล่งเดียว (สไตล์เดียวกับ repair-status.ts)
 * คนละเรื่องกับ RepairStatus (สถานะใบงาน) — outcome คือ "ผลที่เกิดกับตัวเครื่อง/ชิ้นส่วน" หลังปิดงาน
 * ใช้ร่วมกันทั้งใบทั้งเครื่องและใบชิ้นส่วน (ดู docs/adr/0006-unify-repair-resolution-vocabulary.md)
 */
export const REPAIR_OUTCOME_LABEL: Record<RepairOutcome, string> = {
  repaired: "ซ่อมสำเร็จ",
  unrepairable: "ซ่อมไม่ได้ / ชำรุดถาวร",
  replaced: "ได้ของทดแทน (S/N ใหม่)",
  returned_unfixed: "คืนสภาพเดิม ไม่ได้ซ่อม",
};

/** ใช้กับจุดที่ต้องการ cls (border/bg/text) เช่น badge บนหน้ารายละเอียดใบซ่อม/ตารางรายงาน */
export const REPAIR_OUTCOME_META: Record<RepairOutcome, { label: string; cls: string }> = {
  repaired: { label: REPAIR_OUTCOME_LABEL.repaired, cls: "border-primary/30 bg-primary/15 text-primary" },
  unrepairable: { label: REPAIR_OUTCOME_LABEL.unrepairable, cls: "border-destructive/30 bg-destructive/15 text-destructive" },
  replaced: { label: REPAIR_OUTCOME_LABEL.replaced, cls: "border-violet/30 bg-violet/15 text-violet" },
  returned_unfixed: { label: REPAIR_OUTCOME_LABEL.returned_unfixed, cls: "border-warm/30 bg-warm/15 text-warm" },
};

export const REPAIR_OUTCOME_OPTIONS: RepairOutcome[] = ["repaired", "unrepairable", "replaced", "returned_unfixed"];
