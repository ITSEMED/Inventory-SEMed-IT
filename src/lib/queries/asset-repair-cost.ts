import { prisma } from "@/lib/prisma";
import { mergeRepairAggregate, type RepairAggregate } from "@/lib/utils/maintenance-cost";

/** Merge repair-ticket costs + maintenance-visit costs per asset. */
export async function getAssetRepairAggregates(
  assetIds: number[],
): Promise<Map<number, RepairAggregate>> {
  const result = new Map<number, RepairAggregate>();
  if (assetIds.length === 0) return result;

  const [tickets, visits, batteries, toners] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { assetId: { in: assetIds }, status: { not: "cancelled" }, deletedAt: null },
      select: { assetId: true, cost: true },
    }),
    prisma.maintenanceVisit.findMany({
      where: { assetId: { in: assetIds }, deletedAt: null, status: { not: "cancelled" } },
      select: { assetId: true, kind: true, totalCost: true },
    }),
    // วัสดุสิ้นเปลือง: แบต UPS + หมึกปริ้นเตอร์ (นับเป็นต้นทุนต่อเครื่อง)
    // ยกเว้นรายการที่ผูกกับใบซ่อม (repairTicketId) — ค่าใช้จ่ายนั้นถูกกรอกไว้ใน RepairTicket.cost
    // อยู่แล้วตอนปิดงาน (ช่อง "ค่าซ่อมจริง") นับซ้ำกับ repairCost ถ้าเอามาบวกอีกที
    prisma.upsBatteryReplacement.findMany({
      where: { assetId: { in: assetIds }, repairTicketId: null },
      select: { assetId: true, price: true },
    }),
    prisma.printerTonerReplacement.findMany({
      where: { assetId: { in: assetIds }, repairTicketId: null },
      select: { assetId: true, price: true },
    }),
  ]);

  const ticketsByAsset = new Map<number, (number | null)[]>();
  for (const t of tickets) {
    const arr = ticketsByAsset.get(t.assetId) ?? [];
    arr.push(t.cost != null ? Number(t.cost) : null);
    ticketsByAsset.set(t.assetId, arr);
  }
  const visitsByAsset = new Map<number, { kind: "corrective" | "preventive"; totalCost: number | null }[]>();
  for (const v of visits) {
    const arr = visitsByAsset.get(v.assetId) ?? [];
    arr.push({ kind: v.kind, totalCost: v.totalCost != null ? Number(v.totalCost) : null });
    visitsByAsset.set(v.assetId, arr);
  }
  const consumablesByAsset = new Map<number, (number | null)[]>();
  for (const b of [...batteries, ...toners]) {
    const arr = consumablesByAsset.get(b.assetId) ?? [];
    arr.push(b.price != null ? Number(b.price) : null);
    consumablesByAsset.set(b.assetId, arr);
  }

  for (const id of assetIds) {
    result.set(id, mergeRepairAggregate(ticketsByAsset.get(id) ?? [], visitsByAsset.get(id) ?? [], consumablesByAsset.get(id) ?? []));
  }
  return result;
}

export async function getAssetRepairAggregate(assetId: number): Promise<RepairAggregate> {
  const map = await getAssetRepairAggregates([assetId]);
  return map.get(assetId) ?? { totalCost: 0, repairCost: 0, consumableCost: 0, correctiveCount: 0, repairCount: 0 };
}
