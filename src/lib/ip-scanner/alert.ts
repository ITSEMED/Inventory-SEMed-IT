import "server-only";
import { prisma } from "@/lib/prisma";
import type { AlertItem } from "@/lib/alerts";
import { loadMatchContext, toScanHostInput } from "./load";
import { NEW_UNKNOWN_DAYS, newUnknownHosts, vlanFreshness } from "./match";
import { LOCAL_SCAN_VLAN } from "./vlans";

const FIRST_SEEN_FMT = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" });

/**
 * หมวด ipScanNewUnknown — เครื่องไม่รู้จักที่เพิ่งโผล่ในวงที่เครื่องสแกนดูแลเอง (VLAN 1, ผู้ใช้ตกลง 2569-10-26)
 * กติกาอยู่ที่ newUnknownHosts() (match.ts) · ปิดได้ด้วยการผูกเข้าทะเบียนหรือตั้งชื่อว่ารู้จักแล้วที่หน้าสแกน
 * ไม่บวกเลขแดง (registry redRule never) — เครื่องแปลกปลอมต้องตรวจ แต่ไม่ใช่ทุกเครื่องเป็นเหตุด่วน
 */
export async function loadIpScanNewUnknownAlerts(now: Date): Promise<AlertItem[]> {
  const vlan = LOCAL_SCAN_VLAN;
  const recent = new Date(now.getTime() - NEW_UNKNOWN_DAYS * 86_400_000);
  const [state, first, candidates] = await Promise.all([
    prisma.ipScanVlanState.findUnique({ where: { vlanId: vlan.id }, select: { lastSuccessAt: true } }),
    prisma.ipScanHost.aggregate({ where: { vlanId: vlan.id }, _min: { firstSeenAt: true } }),
    prisma.ipScanHost.findMany({ where: { vlanId: vlan.id, missedScans: 0, label: null, isRandomMac: false, firstSeenAt: { gte: recent } } }),
  ]);
  // ส่วนใหญ่ไม่มีเครื่องใหม่เลย — ไม่ต้องโหลดทะเบียนมาเทียบ
  if (candidates.length === 0) return [];

  const rows = newUnknownHosts(vlan, candidates.map(toScanHostInput), await loadMatchContext(), {
    freshness: vlanFreshness(state?.lastSuccessAt?.getTime() ?? null, now.getTime()),
    baselineStartMs: first._min.firstSeenAt?.getTime() ?? null,
    nowMs: now.getTime(),
  });
  return rows.map((r) => ({
    entityId: r.hostId!,
    // ตัวตนของเครื่องคือ MAC — IP เปลี่ยนตาม DHCP ไม่ทำให้ "รับทราบ" ที่กดไว้หลุด
    conditionParts: r.mac ?? "",
    name: `${r.ip}${r.hostname ? ` · ${r.hostname}` : ""}`,
    sub: `MAC ${r.mac}${r.vendor ? ` (${r.vendor})` : ""} · เห็นครั้งแรก ${r.firstSeenAt ? FIRST_SEEN_FMT.format(new Date(r.firstSeenAt)) : "—"}${r.ports.length ? ` · พอร์ต ${r.ports.join(", ")}` : ""}`,
    href: "/tools/ip-scanner",
    days: null,
  }));
}
