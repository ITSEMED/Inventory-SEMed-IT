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
  totalCost: number;
  correctiveCount: number;
};

/**
 * Merge repair-ticket costs with maintenance-visit costs.
 * - totalCost: every ticket cost + every visit totalCost (both kinds).
 * - correctiveCount: visits with kind "corrective" only (breakdown-frequency
 *   signal). Ticket counts are added by callers as before.
 */
export function mergeRepairAggregate(
  ticketCosts: (number | null)[],
  visits: VisitCostInput[],
): RepairAggregate {
  const ticketTotal = ticketCosts.reduce<number>((s, c) => s + (c ?? 0), 0);
  const visitTotal = visits.reduce<number>((s, v) => s + (v.totalCost ?? 0), 0);
  const correctiveCount = visits.filter((v) => v.kind === "corrective").length;
  return { totalCost: ticketTotal + visitTotal, correctiveCount };
}
