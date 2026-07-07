export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { IpamGrid } from "./ipam-grid";

type IpEntry = {
  last: number;
  assetId: string;
  deviceName: string | null;
  category: string;
  ip: string;
  dept: string | null;
  brand: string | null;
  itemType: string | null;
  siteName: string;
};

const NO_SITE = "__none__";
// อาคารสำนักงานใหญ่ที่อยู่วง 192.168.1.x เดียวกัน — รวมได้
// (คลินิกอื่นเช่นลาดกระบัง 192.168.5.x / โรจนะ 192.168.6.x ใช้วงแยก ไม่รวม)
const HQ_SITE_CODES = ["115", "111", "123"];

async function getIpamData() {
  const assets = await prisma.asset.findMany({
    where: { networkDetails: { isNot: null } },
    include: { networkDetails: true, department: true, category: true, site: true },
    orderBy: { assetId: "asc" },
  });

  // Filter to assets that actually have a valid IP address
  const withIp = assets.filter(
    (a) => a.networkDetails?.ipAddress && a.networkDetails.ipAddress.trim() !== ""
  );

  // Group by site → subnet (first 3 octets)
  const siteMap = new Map<
    string,
    { siteKey: string; siteName: string; subnetMap: Map<string, IpEntry[]> }
  >();

  for (const asset of withIp) {
    const ip = asset.networkDetails!.ipAddress!.trim();
    const parts = ip.split(".");
    if (parts.length !== 4) continue;
    const lastOctet = parseInt(parts[3], 10);
    if (isNaN(lastOctet) || lastOctet < 0 || lastOctet > 255) continue;

    const subnet = `${parts[0]}.${parts[1]}.${parts[2]}`;
    const siteKey = asset.site?.code ?? NO_SITE;
    const siteName = asset.site?.name ?? "ไม่ระบุสาขา";

    if (!siteMap.has(siteKey)) siteMap.set(siteKey, { siteKey, siteName, subnetMap: new Map() });
    const bucket = siteMap.get(siteKey)!.subnetMap;
    if (!bucket.has(subnet)) bucket.set(subnet, []);
    bucket.get(subnet)!.push({
      last: lastOctet,
      assetId: asset.assetId,
      deviceName: asset.deviceName,
      category: asset.category.nameTh,
      ip,
      dept: asset.department?.name ?? null,
      brand: asset.brand,
      itemType: asset.itemType,
      siteName,
    });
  }

  // Convert to site groups; subnets sorted by population within each site
  const sites = Array.from(siteMap.values())
    .map((s) => ({
      siteKey: s.siteKey,
      siteName: s.siteName,
      count: Array.from(s.subnetMap.values()).reduce((n, ips) => n + ips.length, 0),
      subnets: Array.from(s.subnetMap.entries())
        .map(([subnet, ips]) => ({ subnet, ips }))
        .sort((a, b) => b.ips.length - a.ips.length),
    }))
    // real sites first, "ไม่ระบุ" last; then by device count desc
    .sort((a, b) => {
      if ((a.siteKey === NO_SITE) !== (b.siteKey === NO_SITE)) return a.siteKey === NO_SITE ? 1 : -1;
      return b.count - a.count;
    });

  // มุมมองรวมสำนักงานใหญ่ — เฉพาะอาคาร 115/111/123 ที่อยู่วง 192.168.1.x เดียวกัน
  const hqSites = sites.filter((s) => HQ_SITE_CODES.includes(s.siteKey));
  if (hqSites.length > 1) {
    const subnetMap = new Map<string, IpEntry[]>();
    for (const s of hqSites) for (const sub of s.subnets) {
      if (!subnetMap.has(sub.subnet)) subnetMap.set(sub.subnet, []);
      subnetMap.get(sub.subnet)!.push(...sub.ips);
    }
    const combined = {
      siteKey: "__all__",
      siteName: "รวมสำนักงานใหญ่ (115·111·123)",
      count: hqSites.reduce((n, s) => n + s.count, 0),
      subnets: Array.from(subnetMap.entries())
        .map(([subnet, ips]) => ({ subnet, ips: [...ips].sort((a, b) => a.last - b.last) }))
        .sort((a, b) => b.ips.length - a.ips.length),
    };
    sites.unshift(combined);
  }

  return sites;
}

export default async function IpamPage() {
  const [sites, siteRecords] = await Promise.all([
    getIpamData(),
    prisma.site.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
  ]);

  return (
    <div className="flex flex-col">
      <TopBar
        title="IPAM — แผนผัง IP Address"
        subtitle="Visual IP Address Management · แยกตามอาคาร หรือดูรวมทั้งวง"
      />
      <div className="flex-1 p-6">
        <IpamGrid sites={sites} siteRecords={siteRecords} />
      </div>
    </div>
  );
}
