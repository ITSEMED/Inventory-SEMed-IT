import "server-only";
import { prisma } from "@/lib/prisma";
import type { AlertItem } from "@/lib/alerts";
import { MONITOR_STALE_MIN, buildDomainExpiryAlerts, buildServiceDownAlerts, expiryItems, type ExpiryThresholds } from "./monitor.pure";

/**
 * หมวด serviceDown + domainExpiring (หมวดที่ 50–51) — ใช้ใน getAlerts() · กติกาอยู่ที่ monitor.pure.ts
 * ใบรับรองอ่านจากคอลัมน์ ssl* ของบริการ (ผลตรวจจริง) · โดเมนจากทะเบียน · สัญญาโฮสติ้งและโดเมนที่ผูกสัญญาไม่รวม (contractExpiring เตือนแล้ว)
 */
export async function loadMonitorAlerts(now: Date, th: ExpiryThresholds): Promise<{ serviceDown: AlertItem[]; domainExpiring: AlertItem[] }> {
  const [services, domains] = await Promise.all([
    prisma.monitorService.findMany({
      select: {
        id: true, name: true, target: true, checkType: true, status: true, statusSince: true, failSince: true, lastCheckedAt: true, lastError: true, pausedUntil: true,
        sslNotBefore: true, sslNotAfter: true, sslIssuer: true, sslErrors: true,
      },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    }),
    prisma.monitorDomain.findMany({ select: { id: true, name: true, expiresAt: true, price: true, billingCycle: true, registeredAt: true, autoRenew: true, vendor: { select: { name: true } }, contract: { select: { contractNo: true, deletedAt: true } } } }),
  ]);
  if (!services.length && !domains.length) return { serviceDown: [], domainExpiring: [] };
  const items = expiryItems({
    domains: domains.map((d) => ({ id: d.id, name: d.name, expiresAt: d.expiresAt, vendorName: d.vendor?.name ?? null, price: d.price == null ? null : Number(d.price), billingCycle: d.billingCycle, registeredAt: d.registeredAt, autoRenew: d.autoRenew, contractNo: d.contract && !d.contract.deletedAt ? d.contract.contractNo : null })),
    services,
    contracts: [],
  }, now, th);
  return { serviceDown: buildServiceDownAlerts(services, now.getTime()), domainExpiring: buildDomainExpiryAlerts(items) };
}

/** ตัวนับของกระดิ่ง (pulse-counts) — ต้องเงื่อนไขเดียวกับ buildServiceDownAlerts */
export function countServiceDown(now: Date): Promise<number> {
  return prisma.monitorService.count({
    where: {
      status: "down",
      lastCheckedAt: { gte: new Date(now.getTime() - MONITOR_STALE_MIN * 60_000) },
      OR: [{ pausedUntil: null }, { pausedUntil: { lte: now } }],
    },
  });
}
