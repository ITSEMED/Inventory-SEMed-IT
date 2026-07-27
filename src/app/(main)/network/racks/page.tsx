import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { RacksView, type RackItem } from "@/components/network/racks-view";
import type { PortInfo } from "@/components/network/port-grid-dialog";

export const dynamic = "force-dynamic";

export default async function NetworkRacksPage() {
  const [racks, assets] = await Promise.all([
    prisma.rack.findMany({
      include: {
        devices: {
          include: { asset: { select: { id: true, assetId: true, deviceName: true, brand: true } } },
          orderBy: { startU: "desc" },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.asset.findMany({ select: { id: true, assetId: true, deviceName: true, brand: true }, orderBy: { assetId: "asc" } }),
  ]);

  const switchAssetIds = racks.flatMap((r) => r.devices.map((d) => d.assetId));
  const ports = switchAssetIds.length
    ? await prisma.networkPort.findMany({
        where: { switchAssetId: { in: switchAssetIds } },
        include: { connectedAsset: { select: { assetId: true, deviceName: true, brand: true } } },
        orderBy: { portNumber: "asc" },
      })
    : [];
  const portsByAsset = new Map<number, PortInfo[]>();
  for (const p of ports) {
    const arr = portsByAsset.get(p.switchAssetId) ?? [];
    arr.push({
      portNumber: p.portNumber, label: p.label, wallJack: p.wallJack, roomLabel: p.roomLabel,
      connectedAssetId: p.connectedAssetId,
      connectedAssetLabel: p.connectedAsset ? `${p.connectedAsset.assetId} · ${p.connectedAsset.deviceName ?? p.connectedAsset.brand ?? ""}` : null,
      status: p.status, notes: p.notes,
    });
    portsByAsset.set(p.switchAssetId, arr);
  }

  const rackItems: RackItem[] = racks.map((r) => ({
    id: r.id, name: r.name, siteId: r.siteId, totalU: r.totalU, location: r.location,
    devices: r.devices.map((d) => ({
      id: d.id, assetId: d.assetId,
      assetLabel: `${d.asset.assetId} · ${d.asset.deviceName ?? d.asset.brand ?? ""}`,
      startU: d.startU, heightU: d.heightU,
      ports: portsByAsset.get(d.assetId) ?? [],
      defaultPortCount: 24,
    })),
  }));

  const sites = await prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });

  return (
    <div className="flex flex-col">
      <TopBar title="Visual Rack & Port Mapping" subtitle="ผังตู้ Rack และพอร์ตสวิตช์ — ตามหาสาย LAN หน้างานได้เร็วขึ้น" />
      <div className="flex-1 p-6">
        <RacksView
          racks={rackItems}
          sites={sites}
          assets={assets.map((a) => ({ id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "" }))}
        />
      </div>
    </div>
  );
}
