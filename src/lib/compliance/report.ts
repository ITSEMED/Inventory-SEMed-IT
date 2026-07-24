import "server-only";
import { prisma } from "@/lib/prisma";
import { fiscalYearRange, isSensitiveViewSummary, sensitiveFieldLabel } from "./fiscal";
import type { AssetStatus } from "@prisma/client";

export type InspectionCoverage = {
  total: number; inspected: number; coveragePct: number;
  notInspected: { assetId: string; label: string; href: string }[];
  notInspectedTotal: number;
};
export type SensitiveAccessRow = { ts: string; byEmail: string | null; entityRef: string | null; field: string };
export type ChangeAccountability = {
  byAction: { action: string; count: number }[];
  topUsers: { byEmail: string | null; count: number }[];
};
export type ComplianceReport = {
  fyBE: number;
  inspection: InspectionCoverage;
  sensitive: SensitiveAccessRow[];
  change: ChangeAccountability;
  ok: boolean; error?: string;
};

const IN_SERVICE = { in: ["active", "spare"] as AssetStatus[] };

export async function getComplianceReport(fyBE: number): Promise<ComplianceReport> {
  try {
    const { start, endExclusive } = fiscalYearRange(fyBE);

    const [total, inspectedRows, notInspectedRows, notInspectedTotal, viewRows, changeByAction, changeByUser] = await Promise.all([
      prisma.asset.count({ where: { status: IN_SERVICE } }),
      // เครื่อง active/spare ที่มี inspection ปีนี้ (นับ)
      prisma.asset.count({ where: { status: IN_SERVICE, inspections: { some: { fiscalYear: fyBE } } } }),
      // เครื่อง active/spare ที่ยังไม่ตรวจปีนี้ (list จำกัด)
      prisma.asset.findMany({
        where: { status: IN_SERVICE, inspections: { none: { fiscalYear: fyBE } } },
        select: { assetId: true, deviceName: true, brand: true, category: true },
        orderBy: { assetId: "asc" }, take: 500,
      }),
      prisma.asset.count({ where: { status: IN_SERVICE, inspections: { none: { fiscalYear: fyBE } } } }),
      // การเปิดดู (view) ในช่วงปีงบ — กรอง sensitive marker ใน JS
      prisma.auditLog.findMany({
        where: { action: "view", createdAt: { gte: start, lt: endExclusive } },
        select: { createdAt: true, byEmail: true, entityRef: true, summary: true },
        orderBy: { createdAt: "desc" }, take: 1000,
      }),
      // นับการเปลี่ยนแปลงแยก action (ไม่รวม view)
      prisma.auditLog.groupBy({
        by: ["action"],
        where: { action: { in: ["create", "update", "delete"] }, createdAt: { gte: start, lt: endExclusive } },
        _count: { action: true },
      }),
      // top users (create/update/delete)
      prisma.auditLog.groupBy({
        by: ["byEmail"],
        where: { action: { in: ["create", "update", "delete"] }, createdAt: { gte: start, lt: endExclusive } },
        _count: { byEmail: true },
      }),
    ]);

    const coveragePct = total > 0 ? Math.round((inspectedRows / total) * 100) : 0;

    const inspection: InspectionCoverage = {
      total, inspected: inspectedRows, coveragePct,
      notInspected: notInspectedRows.map((a) => ({
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
        href: `/assets/item/${a.assetId}`,
      })),
      notInspectedTotal,
    };

    const sensitive: SensitiveAccessRow[] = viewRows
      .filter((r) => isSensitiveViewSummary(r.summary))
      .map((r) => ({ ts: r.createdAt.toISOString(), byEmail: r.byEmail, entityRef: r.entityRef, field: sensitiveFieldLabel(r.summary) }));

    const change: ChangeAccountability = {
      byAction: changeByAction.map((c) => ({ action: c.action, count: c._count.action })),
      topUsers: changeByUser
        .map((c) => ({ byEmail: c.byEmail, count: c._count.byEmail }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20),
    };

    return { fyBE, inspection, sensitive, change, ok: true };
  } catch (e) {
    return {
      fyBE,
      inspection: { total: 0, inspected: 0, coveragePct: 0, notInspected: [], notInspectedTotal: 0 },
      sensitive: [], change: { byAction: [], topUsers: [] }, ok: false, error: (e as Error).message,
    };
  }
}
