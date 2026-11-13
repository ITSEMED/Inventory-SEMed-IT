import { prisma } from "@/lib/prisma";
import { TH_TIME_ZONE } from "@/lib/utils";
import { vendorOf } from "@/lib/ip-scanner/mac";
import { BRANCH_NET_BASE, HOSPITAL_SITE_CODE, SCAN_VLAN_IDS, ipToInt } from "@/lib/ip-scanner/vlans";
import {
  IPAM_AGENT_FRESH_DAYS, IPAM_DEFAULT_GATEWAY, IPAM_SCAN_FRESH_DAYS, parseIpv4,
  type IpamAgentEntry, type IpamGap, type IpamOutsideEntry, type IpamPageData, type IpamRegEntry, type IpamScanEntry, type IpamSubnet,
} from "./ipam.pure";

/** หมวดที่ควรมี IP ประจำ — ใช้ทำรายการ "ยังไม่ได้กรอก IP" (รหัสหมวด → ลิงก์หน้ารายการของหมวด) */
const GAP_CATEGORIES: Record<string, { label: string; href: string }> = {
  "13": { label: "อุปกรณ์เครือข่าย", href: "/assets/network" },
  "11": { label: "Access Point", href: "/assets/ap" },
  "10": { label: "ระบบควบคุมการเข้าออก", href: "/assets/access-control" },
};
const NO_SITE = "none";
const SEEN_FMT = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TH_TIME_ZONE });
const DATE_FMT = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: TH_TIME_ZONE });

/**
 * ข้อมูลทั้งหน้า /network/ipam — สาขา (kind=branch) → วง /24
 * วงของสาขา = วงที่ตั้งเอง (ipam_networks) + วงที่ทะเบียนมี IP แต่ยังไม่ได้ตั้ง
 * ทะเบียน: อุปกรณ์ที่กรอก IP ใน AssetNetworkDetail (สร้างวงได้) · กรอกเอง: อยู่ในวงที่ตั้งไว้เสมอ
 * Agent (ผูกทะเบียนแล้ว รายงานภายใน IPAM_AGENT_FRESH_DAYS) และสแกน (ภายใน IPAM_SCAN_FRESH_DAYS) เข้าได้เฉพาะวงที่สาขามีแล้ว
 * — Agent นอกวง (โน้ตบุ๊กที่ใช้นอกสถานที่) ไปอยู่ใน outside ไม่สร้างวงใหม่
 */
export async function getIpamPageData(): Promise<IpamPageData> {
  const now = Date.now();
  const agentSince = new Date(now - IPAM_AGENT_FRESH_DAYS * 86_400_000);
  const scanSince = new Date(now - IPAM_SCAN_FRESH_DAYS * 86_400_000);
  const [sites, networks, assets, devices, hosts] = await Promise.all([
    prisma.site.findMany({ where: { kind: "branch" }, select: { id: true, code: true, name: true }, orderBy: { id: "asc" } }),
    prisma.ipamNetwork.findMany({ include: { reservations: { orderBy: { octet: "asc" } } } }),
    prisma.asset.findMany({
      where: { networkDetails: { isNot: null } },
      select: {
        id: true, assetId: true, deviceName: true, brand: true, series: true, itemType: true, location: true, status: true, siteId: true,
        category: { select: { code: true, nameTh: true } },
        networkDetails: { select: { ipAddress: true, port: true, label: true, macAddress: true } },
      },
      orderBy: { assetId: "asc" },
    }),
    prisma.agentDevice.findMany({
      where: { ipAddress: { not: null }, assetId: { not: null } },
      select: {
        id: true, hostname: true, ipAddress: true, macAddress: true, dhcpEnabled: true, lastHeartbeatAt: true, updatedAt: true,
        asset: { select: { id: true, assetId: true, location: true, siteId: true } },
      },
    }),
    prisma.ipScanHost.findMany({
      where: { lastSeenAt: { gte: scanSince }, ip: { not: null } },
      select: { vlanId: true, ip: true, hostname: true, mac: true, openPorts: true, label: true, lastSeenAt: true },
    }),
  ]);

  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const hospitalId = sites.find((s) => s.code === HOSPITAL_SITE_CODE)?.id ?? null;
  const nets = new Map<string, IpamSubnet>();
  const keyOf = (siteId: number | null, subnet: string) => `${siteId ?? NO_SITE}|${subnet}`;
  const blank = (siteId: number | null, subnet: string): IpamSubnet => ({
    key: keyOf(siteId, subnet), siteId, siteName: siteId === null ? "ไม่ระบุสาขา" : siteName.get(siteId) ?? "สาขาอื่น", subnet,
    networkId: null, name: "", vlan: null, gateway: IPAM_DEFAULT_GATEWAY, dhcp: null, note: "", reg: [], res: [], agent: [], scan: [], gaps: [],
  });

  for (const n of networks) {
    const net = blank(n.siteId, n.prefix);
    Object.assign(net, {
      networkId: n.id, name: n.name ?? "", vlan: n.vlan, gateway: n.gatewayOctet,
      dhcp: n.dhcpFrom !== null && n.dhcpTo !== null ? [n.dhcpFrom, n.dhcpTo] : null, note: n.note ?? "",
      res: n.reservations.map((r) => ({
        id: r.id, octet: r.octet, purpose: r.purpose, mac: r.mac ?? "", location: r.location ?? "", note: r.note ?? "",
        createdBy: r.createdBy ?? "", createdLabel: DATE_FMT.format(r.updatedAt),
      })),
    });
    nets.set(net.key, net);
  }

  const gapCount = new Map<string, Map<string, number>>();
  for (const a of assets) {
    const nd = a.networkDetails;
    const ip = parseIpv4(nd?.ipAddress);
    if (!ip) {
      const cat = GAP_CATEGORIES[a.category.code];
      if (cat && (a.status === "active" || a.status === "spare")) {
        const siteKey = String(a.siteId ?? NO_SITE);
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
    const key = keyOf(a.siteId, ip.subnet);
    let net = nets.get(key);
    if (!net) { net = blank(a.siteId, ip.subnet); nets.set(key, net); }
    net.reg.push(entry);
  }

  const outside: Record<number, IpamOutsideEntry[]> = {};
  for (const d of devices) {
    const seen = d.lastHeartbeatAt ?? d.updatedAt;
    const ip = parseIpv4(d.ipAddress);
    if (!ip || !d.asset || seen < agentSince) continue;
    const net = nets.get(keyOf(d.asset.siteId, ip.subnet));
    if (!net) {
      if (d.asset.siteId !== null) (outside[d.asset.siteId] ??= []).push({ ip: d.ipAddress!, deviceId: d.id, hostname: d.hostname, assetId: d.asset.assetId, location: d.asset.location ?? "", seenLabel: SEEN_FMT.format(seen) });
      continue;
    }
    const entry: IpamAgentEntry = {
      octet: ip.octet, deviceId: d.id, assetPk: d.asset.id, assetId: d.asset.assetId, hostname: d.hostname,
      location: d.asset.location ?? "", mac: d.macAddress ?? "", dhcp: d.dhcpEnabled, seenLabel: SEEN_FMT.format(seen), seenAt: seen.getTime(),
    };
    net.agent.push(entry);
  }

  // สแกน: วง VLAN ของโรงพยาบาล = สาขา HOSPITAL · วงสาขา = BRANCH_NET_BASE + Site.id — เก็บแถวล่าสุดต่อ IP (DHCP แจก IP เดิมให้หลายเครื่องได้)
  const latest = new Map<string, { net: IpamSubnet; h: (typeof hosts)[number]; octet: number }>();
  for (const h of hosts) {
    const siteId = SCAN_VLAN_IDS.includes(h.vlanId) ? hospitalId : h.vlanId > BRANCH_NET_BASE ? h.vlanId - BRANCH_NET_BASE : null;
    const ip = parseIpv4(h.ip);
    if (siteId === null || !ip) continue;
    const net = nets.get(keyOf(siteId, ip.subnet));
    if (!net) continue;
    const k = `${net.key}|${ip.octet}`, cur = latest.get(k);
    if (!cur || cur.h.lastSeenAt < h.lastSeenAt) latest.set(k, { net, h, octet: ip.octet });
  }
  for (const { net, h, octet } of latest.values()) {
    const entry: IpamScanEntry = {
      octet, hostname: h.hostname ?? "", mac: h.mac, vendor: vendorOf(h.mac) ?? "", ports: h.openPorts, label: h.label ?? "",
      seenLabel: SEEN_FMT.format(h.lastSeenAt), seenAt: h.lastSeenAt.getTime(),
    };
    net.scan.push(entry);
  }

  const list = Array.from(nets.values());
  for (const net of list) {
    const m = gapCount.get(String(net.siteId ?? NO_SITE));
    net.gaps = m ? Array.from(m.entries()).map(([code, count]): IpamGap => ({ ...GAP_CATEGORIES[code], count })).sort((x, y) => y.count - x.count) : [];
  }
  const siteOrder = new Map(sites.map((s, i) => [s.id, s.id === hospitalId ? -1 : i]));
  list.sort((x, y) => {
    const sx = x.siteId === null ? 1e6 : siteOrder.get(x.siteId) ?? 1e5, sy = y.siteId === null ? 1e6 : siteOrder.get(y.siteId) ?? 1e5;
    if (sx !== sy) return sx - sy;
    if ((x.networkId === null) !== (y.networkId === null)) return x.networkId === null ? 1 : -1;
    return ipToInt(`${x.subnet}.0`) - ipToInt(`${y.subnet}.0`);
  });
  const sitesOut = [...sites].sort((a, b) => (siteOrder.get(a.id) ?? 0) - (siteOrder.get(b.id) ?? 0)).map((s) => ({ id: s.id, name: s.name }));
  return { sites: sitesOut, subnets: list, outside };
}
