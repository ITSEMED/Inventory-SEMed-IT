import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RepairSubnav } from "@/components/layout/module-subnavs";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { RepairHistoryView } from "@/components/repairs/repair-history-view";
import type { RepairHistoryRow } from "@/lib/repair-history";
import { thaiDayParts } from "@/lib/request-history";
import { REPAIR_OUTCOME_LABEL } from "@/lib/repair-outcome";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const MAX_ROWS = 500;

/**
 * ประวัติซ่อม/เคลม — รวม RepairTicket (ส่งซ่อมนอก/เคลม/ซ่อมภายใน) + MaintenanceVisit (ช่างเข้าหน้างาน) เป็นรายการเดียว
 * เพื่อให้ "ซ่อมกี่ครั้ง" ตรงกับตัวเลขในตารางอุปกรณ์ (ทั้งสองแหล่งเดียวกับ getAssetRepairAggregates)
 * AuditLog อยู่ในหน้ารายละเอียดใบซ่อมแต่ละใบ (ไม่ปนกับแถวงานซ่อม)
 * หน้าจอ: components/repairs/repair-history-view.tsx · ตรรกะกรอง/จัดกลุ่ม: lib/repair-history.ts
 */
export default async function RepairHistoryPage() {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  const asset = { select: { assetId: true, deviceName: true, brand: true, assignedEmployee: { select: { fullName: true } } } };
  const [tickets, visits] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { status: { not: "cancelled" }, deletedAt: null },
      include: { asset },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS,
    }),
    prisma.maintenanceVisit.findMany({
      where: { deletedAt: null, status: { not: "cancelled" } },
      include: { asset },
      orderBy: { visitDate: "desc" },
      take: MAX_ROWS,
    }),
  ]);
  const nameMap = await getNameMap([...tickets.map((t) => t.createdByEmail), ...visits.map((v) => v.createdByEmail)]);

  const rows: RepairHistoryRow[] = [
    ...tickets.map((t): RepairHistoryRow => ({
      key: `t${t.id}`,
      no: t.ticketNo,
      href: `/repairs/${t.ticketNo}`,
      dateMs: t.createdAt.getTime(),
      ...thaiDayParts(t.createdAt),
      assetId: t.asset.assetId,
      assetLabel: t.asset.deviceName ?? t.asset.brand ?? "-",
      assignedUser: t.asset.assignedEmployee?.fullName ?? null,
      kind: t.type,
      detail: t.symptom,
      vendorName: t.vendorName,
      cost: t.cost != null ? Number(t.cost) : null,
      status: t.status,
      outcomeLabel: t.outcome ? REPAIR_OUTCOME_LABEL[t.outcome] : null,
      isComponent: t.assetComponentId != null,
      createdByName: resolveName(nameMap, t.createdByEmail),
    })),
    ...visits.map((v): RepairHistoryRow => ({
      key: `v${v.id}`,
      no: v.visitNo,
      href: `/maintenance/${v.visitNo}`,
      dateMs: v.visitDate.getTime(),
      ...thaiDayParts(v.visitDate),
      assetId: v.asset.assetId,
      assetLabel: v.asset.deviceName ?? v.asset.brand ?? "-",
      assignedUser: v.asset.assignedEmployee?.fullName ?? null,
      kind: "visit",
      detail: v.workSummary,
      vendorName: v.vendorName,
      cost: v.totalCost != null ? Number(v.totalCost) : null,
      status: v.status,
      outcomeLabel: null,
      isComponent: false,
      createdByName: resolveName(nameMap, v.createdByEmail),
    })),
  ].sort((a, b) => b.dateMs - a.dateMs);
  const now = new Date();

  return (
    <PageShell subnav={<RepairSubnav />} title="ประวัติซ่อม / เคลม" subtitle="งานซ่อม เคลม และช่างเข้าหน้างานทั้งหมด">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RepairHistoryView
            rows={rows} nowYm={thaiDayParts(now).ym} nowMs={now.getTime()}
            capped={tickets.length >= MAX_ROWS || visits.length >= MAX_ROWS}
          />
        </div>
      </div>
    </PageShell>
  );
}
