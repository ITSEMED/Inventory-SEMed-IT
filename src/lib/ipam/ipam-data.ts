import { prisma } from "@/lib/prisma";
import { TH_TIME_ZONE } from "@/lib/utils";
import {
  IPAM_AGENT_FRESH_DAYS, parseIpv4,
  type IpamAgentEntry, type IpamGap, type IpamRegEntry, type IpamSubnet,
} from "./ipam.pure";

/** หมวดที่ควรมี IP ประจำ — ใช้ทำรายการ "ยังไม่ได้กรอก IP" (รหัสหมวด → ลิงก์หน้ารายการของหมวด) */
const GAP_CATEGORIES: Record<string, { label: string; href: string }> = {
  "13": { label: "อุปกรณ์เครือข่าย", href: "/assets/network" },
  "11": { label: "Access Point", href: "/assets/ap" },
  "10": { label: "ระบบควบคุมการเข้าออก", href: "/assets/access-control" },
};
const NO_SITE = "none";
const SEEN_FMT = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TH_TIME_ZONE });

/**
 * วงเครือข่ายทั้งหมดของหน้า /network/ipam — จัดกลุ่มตาม สาขา → /24
 * ชั้นทะเบียน: อุปกรณ์ที่กรอก IP ใน AssetNetworkDetail · ชั้น Agent: เครื่องที่ผูกทะเบียนแล้วและรายงานภายใน
 * IPAM_AGENT_FRESH_DAYS วัน จัดเข้าวงของสาขาที่อุปกรณ์นั้นอยู่ (เครื่องที่ยังไม่ผูกไม่มีสาขา จึงไม่นำมาแสดง)
 */
export async function getIpamSubnets(): Promise<IpamSubnet[]> {
  const freshSince = new Date(Date.now() - IPAM_AGENT_FRESH_DAYS * 86_400_000);
  const [assets, devices] = await Promise.all([
    prisma.asset.findMany({
      where: { networkDetails: { isNot: null } },
      select: {
        id: true, assetId: true, deviceName: true, brand: true, series: true, itemType: true, location: true, status: true,
        site: { select: { id: true, name: true } },
        category: { select: { code: true, nameTh: true } },
        networkDetails: { select: { ipAddress: true, port: true, label: true, macAddress: true } },
      },
      orderBy: { assetId: "asc" },
    }),
    prisma.agentDevice.findMany({
      where: { ipAddress: { not: null }, assetId: { not: null } },
      select: {
        id: true, hostname: true, ipAddress: true, macAddress: true, dhcpEnabled: true, lastHeartbeatAt: true, updatedAt: true,
        asset: { select: { id: true, assetId: true, location: true, site: { select: { id: true, name: true } } } },
      },
    }),
  ]);

  const nets = new Map<string, IpamSubnet>();
  const gapCount = new Map<string, Map<string, number>>();
  const netOf = (site: { id: number; name: string } | null, subnet: string): IpamSubnet => {
    const key = `${site?.id ?? NO_SITE}|${subnet}`;
    let net = nets.get(key);
    if (!net) { net = { key, siteId: site?.id ?? null, siteName: site?.name ?? "ไม่ระบุสาขา", subnet, reg: [], agent: [], gaps: [] }; nets.set(key, net); }
    return net;
  };

  for (const a of assets) {
    const nd = a.networkDetails;
    const ip = parseIpv4(nd?.ipAddress);
    if (!ip) {
      const cat = GAP_CATEGORIES[a.category.code];
      if (cat && (a.status === "active" || a.status === "spare")) {
        const siteKey = String(a.site?.id ?? NO_SITE);
        const m = gapCount.get(siteKey) ?? new Map<string, number>();
        m.set(a.category.code, (m.get(a.category.code) ?? 0) + 1);
        gapCount.set(siteKey, m);
      }
      continue;
    }
    const model = [a.brand, a.series].filter(Boolean).join(" ") || a.itemType || "";
    const entry: IpamRegEntry = {
      octet: ip.octet, assetPk: a.id, assetId: a.assetId,
      label: a.deviceName?.trim() || nd?.label?.trim() || model || a.assetId,
      kind: a.category.nameTh, model, location: a.location ?? "", port: nd?.port || null, mac: nd?.macAddress?.trim() ?? "",
    };
    netOf(a.site, ip.subnet).reg.push(entry);
  }

  for (const d of devices) {
    const seen = d.lastHeartbeatAt ?? d.updatedAt;
    const ip = parseIpv4(d.ipAddress);
    if (!ip || !d.asset || seen < freshSince) continue;
    const entry: IpamAgentEntry = {
      octet: ip.octet, deviceId: d.id, assetPk: d.asset.id, assetId: d.asset.assetId, hostname: d.hostname,
      location: d.asset.location ?? "", mac: d.macAddress ?? "", dhcp: d.dhcpEnabled,
      seenLabel: SEEN_FMT.format(seen), seenAt: seen.getTime(),
    };
    netOf(d.asset.site, ip.subnet).agent.push(entry);
  }

  const list = Array.from(nets.values());
  for (const net of list) {
    const m = gapCount.get(String(net.siteId ?? NO_SITE));
    net.gaps = m ? Array.from(m.entries()).map(([code, count]): IpamGap => ({ ...GAP_CATEGORIES[code], count })).sort((x, y) => y.count - x.count) : [];
  }
  // วงที่มีอุปกรณ์ในทะเบียนมากขึ้นก่อน · "ไม่ระบุสาขา" ท้ายสุด
  return list.sort((x, y) => {
    if ((x.siteId === null) !== (y.siteId === null)) return x.siteId === null ? 1 : -1;
    return y.reg.length - x.reg.length || y.agent.length - x.agent.length || x.siteName.localeCompare(y.siteName, "th");
  });
}
