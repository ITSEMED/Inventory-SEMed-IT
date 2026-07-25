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
  correctiveCount: number;
};

/**
 * Merge repair-ticket costs + maintenance-visit costs + consumable costs (แบต/หมึก).
 * - repairCost: every ticket cost + every visit totalCost (both kinds).
 * - consumableCost: battery/toner replacement prices (นับเป็นต้นทุนแต่แยกหมวดจาก "ซ่อม").
 * - totalCost: repairCost + consumableCost.
 * - correctiveCount: visits with kind "corrective" only (breakdown-frequency signal).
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
  return { totalCost: repairCost + consumableTotal, repairCost, consumableCost: consumableTotal, correctiveCount };
}
