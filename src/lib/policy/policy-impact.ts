import "server-only";
import { prisma } from "@/lib/prisma";
import { daysUntil, thTodayDate } from "@/lib/utils";
import {
  dateWindow, ispContractWhere, mobileSimWhere, networkSimWhere, softwareLicenseExpiryWhere, upsBatteryWhere, warrantySoonWhere,
} from "@/lib/alerts/expiry-where";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { certIsAutoRenew } from "@/lib/monitor/monitor.pure";
import type { AlertWindowKind } from "./policy.pure";

/** ไม้บรรทัดของหน้า /settings/policies ยาว 1 ปี */
export const IMPACT_HORIZON_DAYS = 365;

/**
 * วันคงเหลือของรายการจริงต่อหมวด (เฉพาะที่หมดภายใน 1 ปีและยังไม่หมด) — หน้าใช้วางจุดบนไม้บรรทัด
 * และนับใหม่ทันทีเมื่อเลื่อนเกณฑ์ โดยไม่ต้องถาม server ซ้ำ
 *
 * where มาจาก alerts/expiry-where.ts ตัวเดียวกับศูนย์แจ้งเตือน (เปิดช่วงยาว 1 ปีแทนหน้าต่างจริง)
 * จำนวนที่หน้าแสดงจึงตรงกับที่ศูนย์แจ้งเตือนจะแสดงหลังบันทึก · ส่งเป็นตัวเลขล้วน (ไม่มีชื่อรายการ)
 */
export async function loadPolicyImpact(): Promise<Record<AlertWindowKind, number[]>> {
  const t = thTodayDate(new Date());
  const H = IMPACT_HORIZON_DAYS;
  const left = (d: Date | null | undefined) => (d ? daysUntil(d) : null);
  const [war, comp, ups, msim, nsim, isp, lic, reg, con, domains, services] = await Promise.all([
    prisma.asset.findMany({ where: warrantySoonWhere(t, H), select: { warrantyEnd: true } }),
    prisma.assetComponent.findMany({
      where: { status: "active", warrantyEnd: dateWindow(t, H), asset: { status: { in: ["active", "spare"] } }, claimTickets: { none: OPEN_TICKET_WHERE } },
      select: { warrantyEnd: true },
    }),
    prisma.assetUpsDetail.findMany({ where: upsBatteryWhere(t, H), select: { nextBatteryChangeDate: true } }),
    prisma.assetMobileDetail.findMany({ where: mobileSimWhere(t, H), select: { simExpiry: true } }),
    prisma.assetNetworkDetail.findMany({ where: networkSimWhere(t, H), select: { simRenewalDate: true } }),
    prisma.assetNetworkDetail.findMany({ where: ispContractWhere(t, H), select: { ispContractEnd: true } }),
    prisma.softwareLicense.findMany({ where: softwareLicenseExpiryWhere(t, H), select: { expiryDate: true } }),
    prisma.softwareRegisterEntry.findMany({ where: { status: "active", softwareLicenseId: null, isPerpetual: false, expiryDate: dateWindow(t, H) }, select: { expiryDate: true } }),
    prisma.contract.findMany({ where: { deletedAt: null, endDate: dateWindow(t, H) }, select: { endDate: true } }),
    // โดเมนที่ผูกสัญญาเตือนผ่านทะเบียนสัญญาแล้ว (ไม่นับซ้ำ — กติกาเดียวกับ monitor.pure.ts expiryItems)
    prisma.monitorDomain.findMany({ where: { expiresAt: dateWindow(t, H), OR: [{ contractId: null }, { contract: { deletedAt: { not: null } } }] }, select: { expiresAt: true } }),
    prisma.monitorService.findMany({ where: { sslNotAfter: { not: null } }, select: { sslNotBefore: true, sslNotAfter: true } }),
  ]);
  const keep = (xs: (number | null)[]) => xs.filter((x): x is number => x != null && x >= 0 && x <= H).sort((a, b) => a - b);
  const ssl = services.map((s) => ({ auto: certIsAutoRenew(s.sslNotBefore, s.sslNotAfter), days: left(s.sslNotAfter) }));
  return {
    warranty: keep(war.map((r) => left(r.warrantyEnd))),
    component: keep(comp.map((r) => left(r.warrantyEnd))),
    ups: keep(ups.map((r) => left(r.nextBatteryChangeDate))),
    sim: keep([...msim.map((r) => left(r.simExpiry)), ...nsim.map((r) => left(r.simRenewalDate))]),
    isp: keep(isp.map((r) => left(r.ispContractEnd))),
    license: keep([...lic.map((r) => left(r.expiryDate)), ...reg.map((r) => left(r.expiryDate))]),
    contract: keep(con.map((r) => left(r.endDate))),
    domain: keep([...domains.map((r) => left(r.expiresAt)), ...ssl.filter((s) => !s.auto).map((s) => s.days)]),
    cert: keep(ssl.filter((s) => s.auto).map((s) => s.days)),
  };
}
