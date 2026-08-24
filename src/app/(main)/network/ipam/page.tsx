export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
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

  // เดิมมีขั้นตอนสร้างมุมมอง "รวมสำนักงานใหญ่" สังเคราะห์ขึ้นมาเอง (รวมอาคาร 115/111/123 ที่อยู่วง
  // 192.168.1.x เดียวกัน) แต่ตั้งแต่ 2569-08-24 asset ทุกชิ้นในแคมปัสโรงพยาบาลมี Asset.siteId เป็น
  // "HOSPITAL" ตัวเดียวกันอยู่แล้ว — siteMap ด้านบน group ตาม site.code จึงรวมให้อัตโนมัติโดยไม่ต้อง
  // สังเคราะห์ซ้ำอีก (ไม่มีทางเกิด hqSites.length > 1 อีกต่อไป จึงตัดขั้นตอนนี้ทิ้ง)
  return sites;
}

export default async function IpamPage() {
  const [sites, siteRecords] = await Promise.all([
    getIpamData(),
    prisma.site.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
  ]);

  return (
    <PageShell
      title="IPAM — แผนผัง IP Address"
      subtitle="Visual IP Address Management · แยกตามอาคาร หรือดูรวมทั้งวง"
    >
      <IpamGrid sites={sites} siteRecords={siteRecords} />
    </PageShell>
  );
}
