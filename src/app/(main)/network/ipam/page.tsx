export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { IpamGrid } from "./ipam-grid";

async function getIpamData() {
  const assets = await prisma.asset.findMany({
    where: { networkDetails: { isNot: null } },
    include: { networkDetails: true, department: true, category: true },
    orderBy: { assetId: "asc" },
  });

  // Filter to assets that actually have a valid IP address
  const withIp = assets.filter(
    (a) => a.networkDetails?.ipAddress && a.networkDetails.ipAddress.trim() !== ""
  );

  // Group by subnet (first 3 octets, e.g. "192.168.1")
  const subnetMap = new Map<
    string,
    {
      last: number;
      assetId: string;
      deviceName: string | null;
      category: string;
      ip: string;
      dept: string | null;
      brand: string | null;
      itemType: string | null;
    }[]
  >();

  for (const asset of withIp) {
    const ip = asset.networkDetails!.ipAddress!.trim();
    const parts = ip.split(".");
    if (parts.length !== 4) continue;
    const lastOctet = parseInt(parts[3], 10);
    if (isNaN(lastOctet) || lastOctet < 0 || lastOctet > 255) continue;

    const subnet = `${parts[0]}.${parts[1]}.${parts[2]}`;

    if (!subnetMap.has(subnet)) subnetMap.set(subnet, []);
    subnetMap.get(subnet)!.push({
      last: lastOctet,
      assetId: asset.assetId,
      deviceName: asset.deviceName,
      category: asset.category.nameTh,
      ip,
      dept: asset.department?.name ?? null,
      brand: asset.brand,
      itemType: asset.itemType,
    });
  }

  // Convert to sorted array (most-populated subnet first)
  const subnets = Array.from(subnetMap.entries())
    .map(([subnet, ips]) => ({ subnet, ips }))
    .sort((a, b) => b.ips.length - a.ips.length);

  return subnets;
}

export default async function IpamPage() {
  const subnets = await getIpamData();

  return (
    <div className="flex flex-col">
      <TopBar
        title="IPAM — แผนผัง IP Address"
        subtitle="Visual IP Address Management"
      />
      <div className="flex-1 p-6">
        <IpamGrid subnets={subnets} />
      </div>
    </div>
  );
}
