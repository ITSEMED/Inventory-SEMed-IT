import { prisma } from "@/lib/prisma";
import type { RackNasView, RackPort, RackView } from "./rack-view.pure";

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
  // พอร์ตและ NAS ไม่ขึ้นต่อกัน — ยิงพร้อมกัน
  const [ports, nasRows] = await Promise.all([assetPks.length
    ? prisma.networkPort.findMany({
        where: { switchAssetId: { in: assetPks } },
        include: { connectedAsset: { select: { assetId: true, deviceName: true, brand: true } } },
        orderBy: { portNumber: "asc" },
      })
    : [], assetPks.length
    ? prisma.nasDevice.findMany({
        where: { assetId: { in: assetPks } },
        select: {
          assetId: true, name: true, model: true, dsmVersion: true, bayCount: true, health: true, collectedAt: true,
          pools: { select: { key: true, name: true, raidType: true, ok: true }, orderBy: { name: "asc" } },
          disks: { select: { slot: true, vendor: true, model: true, serial: true, nominalTb: true, isSsd: true, health: true, status: true, temperatureC: true, powerOnHours: true, poolKey: true }, orderBy: { slot: "asc" } },
        },
      })
    : []]);
  const nasByAsset = new Map<number, RackNasView>();
  for (const n of nasRows) {
    if (n.assetId == null) continue;
    const poolName = new Map(n.pools.map((p) => [p.key, p.name]));
    nasByAsset.set(n.assetId, {
      name: n.name, model: n.model, dsmVersion: n.dsmVersion, bayCount: n.bayCount, health: n.health, collectedAt: n.collectedAt?.toISOString() ?? null,
      pools: n.pools.map((p) => ({ name: p.name, raidType: p.raidType, ok: p.ok })),
      disks: n.disks.map((x) => ({
        slot: x.slot, vendor: x.vendor, model: x.model, serialMasked: x.serial ? `${x.serial.slice(0, 4)}••••` : null, nominalTb: x.nominalTb, isSsd: x.isSsd,
        health: x.health, status: x.status, temperatureC: x.temperatureC, powerOnHours: x.powerOnHours, poolName: x.poolKey ? poolName.get(x.poolKey) ?? null : null,
      })),
    });
  }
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
      modelText: [d.asset.brand, d.asset.series, d.asset.deviceName].filter(Boolean).join(" "),
      nas: nasByAsset.get(d.assetId) ?? null,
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
