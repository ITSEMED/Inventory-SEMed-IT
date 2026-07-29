import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { RacksView, type RackSummaryItem } from "@/components/network/racks-view";

export const dynamic = "force-dynamic";

export default async function NetworkRacksPage() {
  const racks = await prisma.rack.findMany({
    include: {
      site: { select: { name: true } },
      devices: { select: { assetId: true, startU: true, heightU: true } },
    },
    orderBy: { name: "asc" },
  });

  const switchAssetIds = racks.flatMap((r) => r.devices.map((d) => d.assetId));
  const ports = switchAssetIds.length
    ? await prisma.networkPort.findMany({ where: { switchAssetId: { in: switchAssetIds } }, select: { switchAssetId: true, status: true } })
    : [];
  const portsByAsset = new Map<number, { in_use: number; empty: number; faulty: number }>();
  for (const p of ports) {
    const c = portsByAsset.get(p.switchAssetId) ?? { in_use: 0, empty: 0, faulty: 0 };
    c[p.status]++;
    portsByAsset.set(p.switchAssetId, c);
  }

  const rackItems: RackSummaryItem[] = racks.map((r) => {
    const summary = { in_use: 0, empty: 0, faulty: 0 };
    for (const d of r.devices) {
      const c = portsByAsset.get(d.assetId);
      if (c) { summary.in_use += c.in_use; summary.empty += c.empty; summary.faulty += c.faulty; }
    }
    return {
      id: r.id, name: r.name, siteId: r.siteId, siteName: r.site.name, totalU: r.totalU, location: r.location,
      deviceCount: r.devices.length, portSummary: summary,
      devices: r.devices.map((d) => ({ startU: d.startU, heightU: d.heightU })),
    };
  });

  const sites = await prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });

  return (
    <div className="flex flex-col">
      <TopBar title="Visual Rack & Port Mapping" subtitle="ผังตู้ Rack และพอร์ตสวิตช์ — ตามหาสาย LAN หน้างานได้เร็วขึ้น" />
      <div className="flex-1 p-6">
        <RacksView racks={rackItems} sites={sites} />
      </div>
    </div>
  );
}
