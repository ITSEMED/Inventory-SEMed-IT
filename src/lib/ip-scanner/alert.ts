import "server-only";
import { prisma } from "@/lib/prisma";
import type { AlertItem } from "@/lib/alerts";
import { loadMatchContext, toScanHostInput } from "./load";
import { NEW_UNKNOWN_DAYS, newUnknownHosts, vlanFreshness } from "./match";
import { LOCAL_SCAN_VLAN, netsForScanner, type ScanVlan } from "./vlans";

const FIRST_SEEN_FMT = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" });

/**
 * หมวด ipScanNewUnknown — เครื่องไม่รู้จักที่เพิ่งโผล่ในวงที่เครื่องสแกนดูแลเอง (VLAN 1 ของโรงพยาบาล ผู้ใช้ตกลง 2569-10-26
 * + วงของทุกสาขาที่มีเครื่องสแกน — หลายสาขา 2569-10-26) · วงที่ดึงจาก FortiGate (แขก/IP Phone) ไม่นับ
 * กติกาอยู่ที่ newUnknownHosts() (match.ts) · ปิดได้ด้วยการผูกเข้าทะเบียนหรือตั้งชื่อว่ารู้จักแล้วที่หน้าสแกน
 * ไม่บวกเลขแดง (registry redRule never) — เครื่องแปลกปลอมต้องตรวจ แต่ไม่ใช่ทุกเครื่องเป็นเหตุด่วน
 */
export async function loadIpScanNewUnknownAlerts(now: Date): Promise<AlertItem[]> {
  const recent = new Date(now.getTime() - NEW_UNKNOWN_DAYS * 86_400_000);
  const [scanners, sites] = await Promise.all([
    prisma.agentDevice.findMany({ where: { isNetworkScanner: true }, select: { scanSiteId: true, scanPrefix: true } }),
    prisma.site.findMany({ select: { id: true, name: true } }),
  ]);
  const siteName = (id: number | null) => sites.find((s) => s.id === id)?.name ?? null;
  // วงที่สแกนเองของแต่ละเครื่องสแกน · ยังไม่มีเครื่องสแกนเลย = ยังเตือนวง VLAN 1 เหมือนเดิม (ข้อมูลเก่าจะไม่สดเอง)
  // ชื่อสาขานำหน้าเฉพาะวงของสาขา — ของโรงพยาบาลคงรูปเดิม
  const nets: { net: ScanVlan; siteName: string | null }[] = scanners.length
    ? scanners.flatMap((s) => netsForScanner(s.scanPrefix, s.scanSiteId).filter((v) => v.source === "local").map((net) => ({ net, siteName: s.scanPrefix ? siteName(s.scanSiteId) : null })))
    : [{ net: LOCAL_SCAN_VLAN, siteName: null }];
  const ids = nets.map((n) => n.net.id);

  const candidates = await prisma.ipScanHost.findMany({ where: { vlanId: { in: ids }, missedScans: 0, label: null, isRandomMac: false, firstSeenAt: { gte: recent } } });
  // ส่วนใหญ่ไม่มีเครื่องใหม่เลย — ไม่ต้องโหลดทะเบียนมาเทียบ
  if (candidates.length === 0) return [];

  const [states, firsts, ctx] = await Promise.all([
    prisma.ipScanVlanState.findMany({ where: { vlanId: { in: ids } }, select: { vlanId: true, lastSuccessAt: true } }),
    prisma.ipScanHost.groupBy({ by: ["vlanId"], where: { vlanId: { in: ids } }, _min: { firstSeenAt: true } }),
    loadMatchContext(),
  ]);
  const out: AlertItem[] = [];
  for (const { net, siteName } of nets) {
    const mine = candidates.filter((c) => c.vlanId === net.id);
    if (mine.length === 0) continue;
    const rows = newUnknownHosts(net, mine.map(toScanHostInput), ctx, {
      freshness: vlanFreshness(states.find((s) => s.vlanId === net.id)?.lastSuccessAt?.getTime() ?? null, now.getTime()),
      baselineStartMs: firsts.find((f) => f.vlanId === net.id)?._min.firstSeenAt?.getTime() ?? null,
      nowMs: now.getTime(),
    });
    for (const r of rows) {
      out.push({
        entityId: r.hostId!,
        // ตัวตนของเครื่องคือ MAC — IP เปลี่ยนตาม DHCP ไม่ทำให้ "รับทราบ" ที่กดไว้หลุด
        conditionParts: r.mac ?? "",
        name: `${siteName ? `${siteName} · ` : ""}${r.ip}${r.hostname ? ` · ${r.hostname}` : ""}`,
        sub: `MAC ${r.mac}${r.vendor ? ` (${r.vendor})` : ""} · เห็นครั้งแรก ${r.firstSeenAt ? FIRST_SEEN_FMT.format(new Date(r.firstSeenAt)) : "—"}${r.ports.length ? ` · พอร์ต ${r.ports.join(", ")}` : ""}`,
        href: "/tools/ip-scanner",
        days: null,
      });
    }
  }
  return out;
}
