import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackButton } from "@/components/assets/back-button";
import { RackDetailView, type RackDetailDevice } from "@/components/network/rack-detail-view";
import { EditRackDialog } from "@/components/network/edit-rack-dialog";
import type { PortInfo } from "@/components/network/port-panel";

export const dynamic = "force-dynamic";

export default async function RackDetailPage({ params }: { params: Promise<{ rackId: string }> }) {
  const { rackId } = await params;
  const id = Number(rackId);
  if (!Number.isInteger(id)) notFound();

  const rack = await prisma.rack.findUnique({
    where: { id },
    include: {
      site: { select: { name: true } },
      devices: {
        include: { asset: { select: { id: true, assetId: true, deviceName: true, brand: true } } },
        orderBy: { startU: "desc" },
      },
    },
  });
  if (!rack) notFound();

  const switchAssetIds = rack.devices.map((d) => d.assetId);
  const [ports, assets, sites] = await Promise.all([
    switchAssetIds.length
      ? prisma.networkPort.findMany({
          where: { switchAssetId: { in: switchAssetIds } },
          include: { connectedAsset: { select: { assetId: true, deviceName: true, brand: true } } },
          orderBy: { portNumber: "asc" },
        })
      : Promise.resolve([]),
    prisma.asset.findMany({ select: { id: true, assetId: true, deviceName: true, brand: true }, orderBy: { assetId: "asc" } }),
    prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const portsByAsset = new Map<number, PortInfo[]>();
  for (const p of ports) {
    const arr = portsByAsset.get(p.switchAssetId) ?? [];
    arr.push({
      portNumber: p.portNumber, label: p.label, wallJack: p.wallJack, roomLabel: p.roomLabel,
      connectedAssetId: p.connectedAssetId,
      connectedAssetLabel: p.connectedAsset ? `${p.connectedAsset.assetId} · ${p.connectedAsset.deviceName ?? p.connectedAsset.brand ?? ""}` : null,
      status: p.status, portMode: p.portMode, vlanIds: p.vlanIds, notes: p.notes, slotIndex: p.slotIndex,
    });
    portsByAsset.set(p.switchAssetId, arr);
  }

  const devices: RackDetailDevice[] = rack.devices.map((d) => ({
    id: d.id, assetId: d.assetId,
    assetLabel: `${d.asset.assetId} · ${d.asset.deviceName ?? d.asset.brand ?? ""}`,
    startU: d.startU, heightU: d.heightU,
    ports: portsByAsset.get(d.assetId) ?? [],
    defaultPortCount: 24,
  }));

  return (
    <PageShell title={rack.name} subtitle={`${rack.site.name}${rack.location ? ` · ${rack.location}` : ""} · ${rack.totalU}U`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackButton fallback="/network/racks" label="กลับไปรายการตู้ Rack" />
        <EditRackDialog
          rackId={rack.id}
          initial={{ name: rack.name, siteId: rack.siteId, totalU: rack.totalU, location: rack.location, notes: rack.notes }}
          sites={sites}
        />
      </div>
      <RackDetailView
        rackId={rack.id}
        totalU={rack.totalU}
        devices={devices}
        assets={assets.map((a) => ({ id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "" }))}
      />
    </PageShell>
  );
}
