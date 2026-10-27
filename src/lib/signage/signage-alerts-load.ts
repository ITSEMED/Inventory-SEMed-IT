import "server-only";
import { prisma } from "@/lib/prisma";
import type { AlertItem } from "@/lib/alerts";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { buildSignageAlerts } from "./signage-alerts";

/** หมวด screenOffline — กติกาอยู่ที่ signage-alerts.ts · ใช้ร่วมทั้ง getAlerts() และตัวนับของกระดิ่ง (pulse-counts) */
export async function loadSignageOfflineAlerts(now: Date): Promise<AlertItem[]> {
  const [screens, configs, bh] = await Promise.all([
    prisma.signageScreen.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true, siteId: true, lastSeenAt: true, needsBox: true, hoursOverride: true, site: { select: { name: true } } },
    }),
    prisma.signageSiteConfig.findMany(),
    loadBusinessHours(),
  ]);
  if (screens.length === 0) return [];
  const hoursBySite = new Map(configs.map((c) => [c.siteId, { open: c.open, close: c.close, days: c.days }]));
  return buildSignageAlerts(
    screens.map((s) => ({ id: s.id, name: s.name, siteId: s.siteId, siteName: s.site.name, lastSeenAt: s.lastSeenAt, needsBox: s.needsBox, hoursOverride: s.hoursOverride })),
    now.getTime(), hoursBySite, bh.config.holidays,
  ).screenOffline;
}
