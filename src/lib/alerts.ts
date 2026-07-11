import "server-only";
import { prisma } from "@/lib/prisma";
import { currentFiscalYearBE } from "@/lib/utils";

export type AlertItem = { assetId?: string; name: string; sub: string; href: string; days?: number | null };
export type Alerts = {
  warranty: AlertItem[];      // ประกันหมดใน 90 วัน
  upsBattery: AlertItem[];    // UPS เปลี่ยนแบตใน 30 วัน
  sim: AlertItem[];           // SIM หมดใน 30 วัน
  software: AlertItem[];      // Software license หมดอายุใน 90 วัน
  lowStock: AlertItem[];      // ของสิ้นเปลืองต่ำกว่า reorder
  notInspected: number;       // ยังไม่ตรวจ PM ปีปัจจุบัน (นับ)
  urgentCount: number;        // สำหรับกระดิ่ง (≤30 วัน + ของหมด)
};

/** วันคงเหลือ (นับจากเที่ยงคืนวันนี้) — ให้ตรงกับ daysUntil ที่ dashboard ใช้ */
function daysTo(d: Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((d.getTime() - today.getTime()) / 86400000);
}

export async function getAlerts(): Promise<Alerts> {
  const now = new Date();
  const in90 = new Date(Date.now() + 90 * 86400000);
  const in30 = new Date(Date.now() + 30 * 86400000);
  const currentBE = currentFiscalYearBE(now);

  const [warrantyRows, upsRows, simRows, netSimRows, softwareRows, stockRows, activeCount, inspectedCount] = await Promise.all([
    prisma.asset.findMany({
      where: { warrantyEnd: { gte: now, lte: in90 }, status: { in: ["active", "spare"] } },
      include: { category: { select: { nameTh: true } } },
      orderBy: { warrantyEnd: "asc" },
    }),
    prisma.assetUpsDetail.findMany({
      where: { nextBatteryChangeDate: { gte: now, lte: in30 } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true, status: true } } },
    }),
    prisma.assetMobileDetail.findMany({
      where: { simExpiry: { gte: now, lte: in30 } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
    }),
    // SIM ของอุปกรณ์เครือข่าย (router 4G ฯลฯ) — ใช้ simRenewalDate (category 13)
    prisma.assetNetworkDetail.findMany({
      where: { simRenewalDate: { gte: now, lte: in30 } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true, status: true } } },
    }),
    prisma.softwareLicense.findMany({
      where: { expiryDate: { gte: now, lte: in90 } },
      select: { id: true, softwareName: true, publisher: true, expiryDate: true },
      orderBy: { expiryDate: "asc" },
    }),
    prisma.stockItem.findMany({ where: { isActive: true }, select: { id: true, name: true, onHand: true, reorderLevel: true, unit: true } }),
    prisma.asset.count({ where: { status: { in: ["active", "spare"] } } }),
    // นับเฉพาะการตรวจของเครื่องที่ยัง active/spare (กัน undercount จากเครื่องที่ตรวจแล้วภายหลัง retire)
    prisma.assetInspection.count({ where: { fiscalYear: currentBE, asset: { status: { in: ["active", "spare"] } } } }),
  ]);

  const warranty: AlertItem[] = warrantyRows.map((a) => ({
    assetId: a.assetId, name: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
    sub: `ประกันหมดใน ${daysTo(a.warrantyEnd!)} วัน`, href: `/assets/item/${a.assetId}`, days: daysTo(a.warrantyEnd!),
  }));
  const upsBattery: AlertItem[] = upsRows.filter((u) => u.asset.status !== "retired").map((u) => ({
    assetId: u.asset.assetId, name: `${u.asset.assetId} · ${u.asset.deviceName ?? u.asset.brand ?? "UPS"}`,
    sub: u.nextBatteryChangeDate ? `เปลี่ยนแบตใน ${daysTo(u.nextBatteryChangeDate)} วัน` : "ถึงกำหนดเปลี่ยนแบต",
    href: `/assets/item/${u.asset.assetId}`, days: u.nextBatteryChangeDate ? daysTo(u.nextBatteryChangeDate) : 0,
  }));
  const sim: AlertItem[] = [
    ...simRows.map((m) => ({
      assetId: m.asset.assetId, name: `${m.asset.assetId} · ${m.asset.deviceName ?? m.asset.brand ?? "มือถือ"}`,
      sub: m.simExpiry ? `SIM หมดใน ${daysTo(m.simExpiry)} วัน` : "SIM ใกล้หมด", href: `/assets/item/${m.asset.assetId}`,
      days: m.simExpiry ? daysTo(m.simExpiry) : 0,
    })),
    ...netSimRows.filter((nrow) => nrow.asset.status !== "retired").map((nrow) => ({
      assetId: nrow.asset.assetId, name: `${nrow.asset.assetId} · ${nrow.asset.deviceName ?? nrow.asset.brand ?? "อุปกรณ์เครือข่าย"}`,
      sub: nrow.simRenewalDate ? `SIM หมดใน ${daysTo(nrow.simRenewalDate)} วัน` : "SIM ใกล้หมด", href: `/assets/item/${nrow.asset.assetId}`,
      days: nrow.simRenewalDate ? daysTo(nrow.simRenewalDate) : 0,
    })),
  ];
  const software: AlertItem[] = softwareRows.map((s) => ({
    name: s.softwareName ?? "Software",
    sub: `${s.publisher ? s.publisher + " · " : ""}หมดอายุใน ${daysTo(s.expiryDate!)} วัน`,
    href: `/software`, days: daysTo(s.expiryDate!),
  }));
  const lowStock: AlertItem[] = stockRows
    .filter((s) => s.reorderLevel > 0 && s.onHand <= s.reorderLevel)
    .map((s) => ({ name: s.name, sub: `คงเหลือ ${s.onHand}/${s.reorderLevel} ${s.unit}`, href: `/stock/${s.id}`, days: null }));

  const notInspected = Math.max(0, activeCount - inspectedCount);
  const urgentCount =
    warranty.filter((w) => (w.days ?? 99) <= 30).length + upsBattery.length + sim.length + lowStock.length +
    software.filter((s) => (s.days ?? 99) <= 30).length;

  return { warranty, upsBattery, sim, software, lowStock, notInspected, urgentCount };
}
