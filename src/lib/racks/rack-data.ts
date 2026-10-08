import { prisma } from "@/lib/prisma";
import type { RackPort, RackView } from "./rack-view.pure";

/**
 * ข้อมูลของหน้า Rack & Port Mapping — ตู้ + อุปกรณ์ในตู้ + พอร์ตที่บันทึกไว้ของอุปกรณ์เหล่านั้น
 * ใช้ทั้งหน้ารายการ (ทุกตู้ เพราะ "ตามสาย" ค้นพอร์ตข้ามตู้) และหน้าในตู้ (ตู้เดียว)
 */
async function loadRacks(where?: { id: number }): Promise<RackView[]> {
  const racks = await prisma.rack.findMany({
    where,
    include: {
      site: { select: { name: true } },
      devices: {
        include: { asset: { select: { id: true, assetId: true, deviceName: true, brand: true, series: true, category: { select: { nameTh: true } } } } },
        orderBy: { startU: "desc" },
      },
    },
    orderBy: { name: "asc" },
  });

  const assetPks = racks.flatMap((r) => r.devices.map((d) => d.assetId));
  const ports = assetPks.length
    ? await prisma.networkPort.findMany({
        where: { switchAssetId: { in: assetPks } },
        include: { connectedAsset: { select: { assetId: true, deviceName: true, brand: true } } },
        orderBy: { portNumber: "asc" },
      })
    : [];
  const byAsset = new Map<number, RackPort[]>();
  for (const p of ports) {
    const list = byAsset.get(p.switchAssetId) ?? [];
    list.push({
      portNumber: p.portNumber, label: p.label, wallJack: p.wallJack, roomLabel: p.roomLabel,
      connectedAssetId: p.connectedAssetId,
      connectedAssetLabel: p.connectedAsset ? [p.connectedAsset.assetId, p.connectedAsset.deviceName ?? p.connectedAsset.brand].filter(Boolean).join(" · ") : null,
      status: p.status, portMode: p.portMode, vlanIds: p.vlanIds, notes: p.notes, slotIndex: p.slotIndex,
    });
    byAsset.set(p.switchAssetId, list);
  }

  return racks.map((r) => ({
    id: r.id, name: r.name, siteId: r.siteId, siteName: r.site.name, location: r.location, notes: r.notes, totalU: r.totalU,
    devices: r.devices.map((d) => ({
      id: d.id, assetPk: d.assetId, assetId: d.asset.assetId,
      name: d.asset.deviceName || [d.asset.brand, d.asset.series].filter(Boolean).join(" ") || d.asset.assetId,
      kind: d.asset.category?.nameTh ?? "",
      startU: d.startU, heightU: d.heightU,
      ports: byAsset.get(d.assetId) ?? [],
    })),
  }));
}

export const getRackViews = () => loadRacks();

export async function getRackView(id: number): Promise<RackView | null> {
  return (await loadRacks({ id }))[0] ?? null;
}

export function getRackSites() {
  return prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
}
