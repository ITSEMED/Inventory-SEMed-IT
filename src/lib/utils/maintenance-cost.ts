// Pure cost math for on-site maintenance visits + merging into per-asset
// cumulative repair cost. No Prisma/IO here so it stays unit-testable.

export function computeLineTotal(quantity: number, unitPrice: number): number {
  return quantity * unitPrice;
}

export function computePartsCost(
  parts: { quantity: number; unitPrice: number }[],
): number {
  return parts.reduce((s, p) => s + computeLineTotal(p.quantity, p.unitPrice), 0);
}

export function computeVisitTotal(
  partsCost: number,
  laborCost: number | null | undefined,
): number {
  return partsCost + (laborCost ?? 0);
}

export type VisitCostInput = {
  kind: "corrective" | "preventive";
  totalCost: number | null;
};

export type RepairAggregate = {
  totalCost: number;      // ซ่อม/บำรุง + วัสดุสิ้นเปลือง (แบต/หมึก)
  repairCost: number;     // ticket + visit (งานซ่อม/บำรุง)
  consumableCost: number; // แบต UPS + หมึกปริ้นเตอร์
  correctiveCount: number; // visit ที่เป็นซ่อมเสียเท่านั้น (ไม่รวม preventive) — ไว้ดู breakdown
  /**
   * "ซ่อม N ครั้ง" ตัวเลขเดียวที่ใช้แสดงทั่วระบบ (ตาราง/badge/dashboard)
   * = ใบซ่อมทุกใบ (ที่ไม่ถูกยกเลิก — กรองไว้ตั้งแต่ตอน query แล้ว) + visit ที่เป็น corrective
   * ตั้งใจไม่กรองด้วยว่ามีค่าใช้จ่ายหรือไม่ — เคลม/ซ่อมในประกันไม่มีค่าใช้จ่ายแต่ยังนับเป็น "ครั้งที่เสีย"
   */
  repairCount: number;
};

/**
 * Merge repair-ticket costs + maintenance-visit costs + consumable costs (แบต/หมึก).
 * - repairCost: every ticket cost + every visit totalCost (both kinds).
 * - consumableCost: battery/toner replacement prices (นับเป็นต้นทุนแต่แยกหมวดจาก "ซ่อม").
 * - totalCost: repairCost + consumableCost.
 * - correctiveCount: visits with kind "corrective" only (breakdown-frequency signal).
 * - repairCount: ticketCosts.length + correctiveCount — "จำนวนครั้งซ่อม" ตัวเลขหลักที่แสดงทั้งระบบ
 */
export function mergeRepairAggregate(
  ticketCosts: (number | null)[],
  visits: VisitCostInput[],
  consumableCosts: (number | null)[] = [],
): RepairAggregate {
  const ticketTotal = ticketCosts.reduce<number>((s, c) => s + (c ?? 0), 0);
  const visitTotal = visits.reduce<number>((s, v) => s + (v.totalCost ?? 0), 0);
  const consumableTotal = consumableCosts.reduce<number>((s, c) => s + (c ?? 0), 0);
  const correctiveCount = visits.filter((v) => v.kind === "corrective").length;
  const repairCost = ticketTotal + visitTotal;
  return {
    totalCost: repairCost + consumableTotal,
    repairCost,
    consumableCost: consumableTotal,
    correctiveCount,
    repairCount: ticketCosts.length + correctiveCount,
  };
}
