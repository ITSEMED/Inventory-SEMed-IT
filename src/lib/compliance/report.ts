import "server-only";
import { prisma } from "@/lib/prisma";
import { fiscalYearRange, isSensitiveViewSummary, sensitiveFieldLabel } from "./fiscal";
import { DATA_BEARING_COMPONENT_TYPES, WIPE_EVIDENCE_TRACKING_START } from "@/lib/wipe-method";
import { getKpiCompleteness, type KpiCompleteness } from "@/lib/kpi/completeness";
import type { AssetStatus, ComponentType } from "@prisma/client";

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
export type WipeEvidenceCoverage = {
  asset: { total: number; withEvidence: number; coveragePct: number; missing: { assetId: string; label: string; href: string }[] };
  component: { total: number; withEvidence: number; coveragePct: number; missing: { ticketNo: string; label: string; href: string }[] };
  /** true ถ้าช่วงที่เลือกทั้งหมดอยู่ก่อนวันที่ field นี้เริ่มมีอยู่จริง (WIPE_EVIDENCE_TRACKING_START) —
   * ไม่ใช่ "ไม่มีข้อมูล" แต่ "field ยังไม่เกิดตอนนั้น" ต้องบอกต่างจากกรณี total=0 เฉยๆ */
  beforeTracking: boolean;
};
export type ComplianceReport = {
  fyBE: number;
  inspection: InspectionCoverage;
  sensitive: SensitiveAccessRow[];
  sensitiveTruncated: boolean;
  change: ChangeAccountability;
  wipeEvidence: WipeEvidenceCoverage;
  /** ความครบถ้วนบันทึก KPI — นับตามปีปฏิทิน (ไม่ใช่ปีงบ) จึงคืนเป็นรายการ 1-2 ปีปฏิทินที่คาบเกี่ยว
   * ปีงบนี้ (ปีงบไทยเริ่ม 1 ต.ค. จึงคาบเกี่ยวเสมอ 2 ปีปฏิทิน) — ดูคอมเมนต์ใน kpi/completeness.ts */
  kpiCompleteness: KpiCompleteness[];
  ok: boolean; error?: string;
};

const IN_SERVICE = { in: ["active", "spare"] as AssetStatus[] };
// เพิ่ม 2569-09-08 ผ่าน /wayfinder (ticket T-C) — เดิมตัวหารคืออุปกรณ์ active+spare "ทั้งหมด" (893
// ชิ้น) ทำ PM ครบตามขอบเขตที่ตกลงกับผู้ใช้ (คอม+แท็บเล็ต ~224 ชิ้น) ก็ยังโชว์แค่ ~25% เพราะไม่มีที่ไหน
// บอกว่าเครื่องไหน "ต้องตรวจ" เลย — ตอนนี้กรองเหลือเฉพาะ Asset.pmRequired=true (ธงต่อเครื่อง)
const PM_REQUIRED_IN_SERVICE = { status: IN_SERVICE, pmRequired: true };
const DATA_BEARING_COMPONENT_TYPE_LIST = Array.from(DATA_BEARING_COMPONENT_TYPES) as ComponentType[];

export async function getComplianceReport(fyBE: number): Promise<ComplianceReport> {
  try {
    const { start, endExclusive } = fiscalYearRange(fyBE);

    const [total, inspectedRows, notInspectedRows, notInspectedTotal, viewRows, changeByAction, changeByUser] = await Promise.all([
      prisma.asset.count({ where: PM_REQUIRED_IN_SERVICE }),
      // เครื่องที่อยู่ในแผน PM (pmRequired) และมี inspection ปีนี้ (นับ)
      prisma.asset.count({ where: { ...PM_REQUIRED_IN_SERVICE, inspections: { some: { fiscalYear: fyBE } } } }),
      // เครื่องที่อยู่ในแผน PM ที่ยังไม่ตรวจปีนี้ (list จำกัด)
      prisma.asset.findMany({
        where: { ...PM_REQUIRED_IN_SERVICE, inspections: { none: { fiscalYear: fyBE } } },
        select: { assetId: true, deviceName: true, brand: true, category: true },
        orderBy: { assetId: "asc" }, take: 500,
      }),
      prisma.asset.count({ where: { ...PM_REQUIRED_IN_SERVICE, inspections: { none: { fiscalYear: fyBE } } } }),
      // การเปิดดู (view) ในช่วงปีงบ — กรอง sensitive marker ใน JS
      prisma.auditLog.findMany({
        where: { action: "view", createdAt: { gte: start, lt: endExclusive } },
        select: { createdAt: true, byEmail: true, entityRef: true, summary: true, entity: true, entityId: true },
        orderBy: { createdAt: "desc" }, take: 2000,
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
        _count: { _all: true },
      }),
    ]);

    // ความครบถ้วนบันทึก KPI — ปีงบไทย (1 ต.ค.–30 ก.ย.) คาบเกี่ยวปีปฏิทิน 2 ปีเสมอ นับแยกทีละปีปฏิทิน
    // (ปีปฏิทินที่ยังไม่เริ่มเลย เช่น ปีงบยังไม่ถึงเดือน ม.ค. ของปีปฏิทินหลัง จะได้ due=0 → กรองทิ้งใน UI)
    const kpiYears = [...new Set([start.getFullYear(), endExclusive.getFullYear() - 1])].sort((a, b) => a - b);
    const kpiCompleteness = await Promise.all(kpiYears.map((y) => getKpiCompleteness(y)));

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

    const sensitiveRaw = viewRows.filter((r) => isSensitiveViewSummary(r.summary));
    // resolve device label for asset-entity rows (secrets.ts logs entityId, not entityRef)
    const assetIds = [
      ...new Set(sensitiveRaw.filter((r) => r.entity === "asset" && r.entityId != null).map((r) => r.entityId as number)),
    ];
    const assetRows = assetIds.length
      ? await prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, assetId: true, deviceName: true, brand: true } })
      : [];
    const assetLabel = new Map(assetRows.map((a) => [a.id, `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`]));
    const sensitive: SensitiveAccessRow[] = sensitiveRaw.map((r) => ({
      ts: r.createdAt.toISOString(),
      byEmail: r.byEmail,
      entityRef: (r.entity === "asset" && r.entityId != null ? assetLabel.get(r.entityId) : undefined) ?? r.entityRef ?? null,
      field: sensitiveFieldLabel(r.summary),
    }));
    const sensitiveTruncated = viewRows.length >= 2000;

    const change: ChangeAccountability = {
      byAction: changeByAction.map((c) => ({ action: c.action, count: c._count.action })),
      topUsers: changeByUser
        .map((c) => ({ byEmail: c.byEmail, count: c._count._all }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20),
    };

    // 4 — Wipe Evidence coverage (นับเฉพาะตั้งแต่ WIPE_EVIDENCE_TRACKING_START — ดูคอมเมนต์ที่ constant)
    const wipeStart = start > WIPE_EVIDENCE_TRACKING_START ? start : WIPE_EVIDENCE_TRACKING_START;
    const beforeTracking = wipeStart >= endExclusive;
    let wipeEvidence: WipeEvidenceCoverage = {
      asset: { total: 0, withEvidence: 0, coveragePct: 0, missing: [] },
      component: { total: 0, withEvidence: 0, coveragePct: 0, missing: [] },
      beforeTracking,
    };
    if (!beforeTracking) {
      // Asset-level: retire movement ของเครื่องที่เป็นคอม (ต้องมี AssetDisposal ตาม retireAsset gate)
      // ในช่วงนี้ — เช็คว่ามี AssetDisposal จริงไหม (retireAsset บังคับกรอกอยู่แล้ว คาดว่าจะครบ 100% เกือบ
      // เสมอ ยกเว้นทางเลี่ยงนอกแอป เช่น สคริปต์ import เขียน DB ตรง)
      const retiredComputerMovements = await prisma.assetMovement.findMany({
        // transfer_out = ยกให้/ขายคอมพิวเตอร์ออกนอกองค์กร ต้องมีหลักฐานล้างข้อมูลเหมือนกัน (transferOutAsset บังคับ)
        where: { movementType: { in: ["retire", "transfer_out"] }, movementDate: { gte: wipeStart, lt: endExclusive }, asset: { computerSpecs: { isNot: null } } },
        select: { assetId: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
        orderBy: { movementDate: "desc" },
      });
      const retiredAssetPkIds = [...new Set(retiredComputerMovements.map((m) => m.assetId))];
      const disposedAssetIds = retiredAssetPkIds.length
        ? new Set((await prisma.assetDisposal.findMany({ where: { assetId: { in: retiredAssetPkIds } }, select: { assetId: true } })).map((d) => d.assetId))
        : new Set<number>();
      const assetMissing = retiredComputerMovements.filter((m) => !disposedAssetIds.has(m.assetId));
      wipeEvidence.asset = {
        total: retiredComputerMovements.length,
        withEvidence: retiredComputerMovements.length - assetMissing.length,
        coveragePct: retiredComputerMovements.length > 0 ? Math.round(((retiredComputerMovements.length - assetMissing.length) / retiredComputerMovements.length) * 100) : 100,
        missing: assetMissing.map((m) => ({
          assetId: m.asset.assetId,
          label: `${m.asset.assetId} · ${m.asset.deviceName ?? m.asset.brand ?? "-"}`,
          href: `/assets/item/${m.asset.assetId}`,
        })),
      };

      // Component-level: ตั๋วปิด "เคลมไม่ผ่าน" ของชิ้นส่วนที่ถือข้อมูล (storage/other) ในช่วงนี้
      const unrepairableTickets = await prisma.repairTicket.findMany({
        where: {
          outcome: "unrepairable", returnedDate: { gte: wipeStart, lt: endExclusive },
          assetComponentId: { not: null }, assetComponent: { componentType: { in: DATA_BEARING_COMPONENT_TYPE_LIST } },
        },
        select: { ticketNo: true, wipeMethod: true, assetComponent: { select: { componentType: true, brand: true, model: true } } },
        orderBy: { returnedDate: "desc" },
      });
      const componentMissing = unrepairableTickets.filter((t) => !t.wipeMethod);
      wipeEvidence.component = {
        total: unrepairableTickets.length,
        withEvidence: unrepairableTickets.length - componentMissing.length,
        coveragePct: unrepairableTickets.length > 0 ? Math.round(((unrepairableTickets.length - componentMissing.length) / unrepairableTickets.length) * 100) : 100,
        missing: componentMissing.map((t) => ({
          ticketNo: t.ticketNo,
          label: [t.assetComponent?.brand, t.assetComponent?.model].filter(Boolean).join(" ") || t.assetComponent?.componentType || t.ticketNo,
          href: `/repairs/${t.ticketNo}`,
        })),
      };
    }

    return { fyBE, inspection, sensitive, sensitiveTruncated, change, wipeEvidence, kpiCompleteness, ok: true };
  } catch (e) {
    return {
      fyBE,
      inspection: { total: 0, inspected: 0, coveragePct: 0, notInspected: [], notInspectedTotal: 0 },
      sensitive: [], sensitiveTruncated: false, change: { byAction: [], topUsers: [] },
      wipeEvidence: { asset: { total: 0, withEvidence: 0, coveragePct: 0, missing: [] }, component: { total: 0, withEvidence: 0, coveragePct: 0, missing: [] }, beforeTracking: false },
      kpiCompleteness: [],
      ok: false, error: (e as Error).message,
    };
  }
}
