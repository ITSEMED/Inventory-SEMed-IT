import { prisma } from "@/lib/prisma";
import type { RepairType, RepairStatus } from "@prisma/client";
import { mergeRepairAggregate, type RepairAggregate } from "@/lib/utils/maintenance-cost";
import { isOpenRepairStatus } from "@/lib/repair-status";

/**
 * ใบซ่อมทั้งเครื่องที่ยังเปิดอยู่ — ใช้ขึ้นชิป "กำลังซ่อม" ในรายการอุปกรณ์
 *
 * คำว่า "กำลังซ่อม" ต้องอนุมานจากใบซ่อม ไม่ใช่ `Asset.status === "repair"` เพราะสองอย่างนั้น
 * หลุดจากกันได้ (ดู OPEN_TICKET_WHERE ใน lib/repair-status.ts)
 * ใบเฉพาะชิ้นส่วน (`assetComponentId != null`) ไม่นับ เพราะเครื่องยังอยู่กับผู้ใช้
 */
/** `type` มีไว้ให้ไดอะล็อก "รับกลับจากซ่อม" ที่หน้าอุปกรณ์รู้ว่าต้องถามผลเคลมด้วยไหม — ใบเคลมปิดงาน
 *  ไม่ได้ถ้าไม่มี claimOutcome (closeRepair บังคับ) เดิมไดอะล็อกนั้นไม่มีช่องให้กรอกเลยจึงเป็นทางตัน */
export type OpenRepairInfo = { ticketNo: string; expectedReturn: Date | null; type: RepairType };

export type AssetRepairInfo = RepairAggregate & { openTicket: OpenRepairInfo | null };

/** Merge repair-ticket costs + maintenance-visit costs per asset. */
export async function getAssetRepairAggregates(
  assetIds: number[],
): Promise<Map<number, AssetRepairInfo>> {
  const result = new Map<number, AssetRepairInfo>();
  if (assetIds.length === 0) return result;

  const [tickets, visits, batteries, toners] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { assetId: { in: assetIds }, status: { not: "cancelled" }, deletedAt: null },
      // ดึงฟิลด์เพิ่มในคิวรีเดิม (ไม่เพิ่ม round-trip) เพื่อหาใบที่ยังเปิดอยู่ไปทำชิป "กำลังซ่อม"
      select: { assetId: true, cost: true, status: true, ticketNo: true, expectedReturn: true, assetComponentId: true, type: true },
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
  const openByAsset = new Map<number, OpenRepairInfo>();
  for (const t of tickets) {
    const arr = ticketsByAsset.get(t.assetId) ?? [];
    arr.push(t.cost != null ? Number(t.cost) : null);
    ticketsByAsset.set(t.assetId, arr);
    // เครื่องหนึ่งอาจมีใบเปิดหลายใบ (เช่นชิ้นส่วนหลายชิ้น) — เอาเฉพาะใบทั้งเครื่องใบแรกที่เจอ
    if (isOpenRepairStatus(t.status) && t.assetComponentId == null && !openByAsset.has(t.assetId)) {
      openByAsset.set(t.assetId, { ticketNo: t.ticketNo, expectedReturn: t.expectedReturn, type: t.type });
    }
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
    result.set(id, {
      ...mergeRepairAggregate(ticketsByAsset.get(id) ?? [], visitsByAsset.get(id) ?? [], consumablesByAsset.get(id) ?? []),
      openTicket: openByAsset.get(id) ?? null,
    });
  }
  return result;
}

export async function getAssetRepairAggregate(assetId: number): Promise<AssetRepairInfo> {
  const map = await getAssetRepairAggregates([assetId]);
  return map.get(assetId) ?? { totalCost: 0, repairCost: 0, consumableCost: 0, correctiveCount: 0, repairCount: 0, openTicket: null };
}

/**
 * แถวดิบของประวัติซ่อม/บำรุง/เปลี่ยนวัสดุสิ้นเปลืองของอุปกรณ์ชิ้นเดียว — ใช้ป้อนกราฟ "แนวโน้มงานซ่อม
 * และค่าใช้จ่าย" (asset-repair-trend.ts) ที่หน้าอุปกรณ์และหน้าใบซ่อม
 *
 * ⚠️ where-clause ต้องตรงกับ `getAssetRepairAggregates()` ด้านบนเป๊ะ (คัดลอกมาจงใจ ไม่ import ร่วม
 * เพราะอันนั้นรับ assetIds หลายตัวแล้วคืนค่ารวม ส่วนอันนี้คืนแถวดิบของเครื่องเดียว) — ถ้าจะแก้เงื่อนไข
 * กรองข้อมูล (เช่น เพิ่ม/ตัดสถานะ) ต้องแก้ทั้งสองฟังก์ชันพร้อมกัน ไม่งั้นการ์ดสรุปกับกราฟจะไม่ตรงกัน
 */
export type AssetRepairHistoryRows = {
  tickets: {
    id: number;
    ticketNo: string;
    type: RepairType;
    status: RepairStatus;
    createdAt: Date;
    returnedDate: Date | null;
    cost: number | null;
    vendorName: string | null;
    symptom: string | null;
  }[];
  visits: {
    id: number;
    visitDate: Date;
    kind: "corrective" | "preventive";
    totalCost: number | null;
    technicianName: string | null;
  }[];
  consumables: { replacedDate: Date; price: number | null }[];
};

export async function getAssetRepairHistoryRows(assetId: number): Promise<AssetRepairHistoryRows> {
  const [tickets, visits, batteries, toners] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { assetId, status: { not: "cancelled" }, deletedAt: null },
      select: {
        id: true,
        ticketNo: true,
        type: true,
        status: true,
        createdAt: true,
        returnedDate: true,
        cost: true,
        vendorName: true,
        symptom: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.maintenanceVisit.findMany({
      where: { assetId, deletedAt: null, status: { not: "cancelled" } },
      select: { id: true, visitDate: true, kind: true, totalCost: true, technicianName: true },
      orderBy: { visitDate: "desc" },
    }),
    prisma.upsBatteryReplacement.findMany({
      where: { assetId, repairTicketId: null },
      select: { replacedDate: true, price: true },
    }),
    prisma.printerTonerReplacement.findMany({
      where: { assetId, repairTicketId: null },
      select: { replacedDate: true, price: true },
    }),
  ]);

  return {
    tickets: tickets.map((t) => ({
      ...t,
      cost: t.cost != null ? Number(t.cost) : null,
    })),
    visits: visits.map((v) => ({
      ...v,
      totalCost: v.totalCost != null ? Number(v.totalCost) : null,
    })),
    consumables: [...batteries, ...toners].map((c) => ({
      replacedDate: c.replacedDate,
      price: c.price != null ? Number(c.price) : null,
    })),
  };
}
