import { VISIT_ROUND_SELECT, VISIT_ROUND_ORDER, toVisitRounds } from "@/lib/queries/visit-rounds";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/actions/_session";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { TH_TIME_ZONE } from "@/lib/utils";
import { thDateKey } from "@/lib/business-hours";
import { MaintenanceOverviewNx, type OverviewVisit } from "@/components/maintenance/maintenance-overview-nx";
import type { VendorOption } from "@/components/maintenance/create-visit-dialog";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

// งานที่ยังเปิดอยู่ = เอาหมดไม่จำกัดอายุ (ต้องเห็นต่อให้ค้างมานาน) · งานที่ปิดแล้ว = เอาแค่ 18 เดือนล่าสุด
const CLOSED_CUTOFF = new Date(Date.now() - 18 * 30 * 86400000);

export default async function MaintenancePage() {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  await requireAuth();

  // หน้ารายการไม่แสดงรูปลายเซ็น/ไฟล์แนบ จึงไม่ดึงและไม่ sign URL (ของพวกนั้นอยู่ที่หน้าใบงาน)
  const [visits, vendors] = await Promise.all([
    prisma.maintenanceVisit.findMany({
      where: { deletedAt: null, OR: [{ status: "open" }, { visitDate: { gte: CLOSED_CUTOFF } }] },
      select: {
        id: true, visitNo: true, kind: true, status: true, visitDate: true, completedDate: true, vendorName: true,
        laborCost: true, partsCost: true, totalCost: true,
        asset: { select: { assetId: true, deviceName: true, brand: true, location: true, category: { select: { nameTh: true } } } },
        rounds: { select: VISIT_ROUND_SELECT, orderBy: VISIT_ROUND_ORDER },
        expenses: { where: { deletedAt: null }, select: { id: true } },
      },
      orderBy: { visitDate: "desc" },
    }),
    prisma.vendor.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const now = new Date();
  const todayKey = thDateKey(now);
  const nowHM = new Intl.DateTimeFormat("en-GB", { timeZone: TH_TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false }).format(now);

  const rows: OverviewVisit[] = visits.map((v) => {
    const rounds = toVisitRounds(v.rounds, {});
    const lastRound = rounds[rounds.length - 1];
    return {
      id: v.id,
      visitNo: v.visitNo,
      assetId: v.asset.assetId,
      assetLabel: v.asset.deviceName ?? v.asset.brand ?? v.asset.category.nameTh,
      where: v.asset.location,
      kind: v.kind,
      status: v.status,
      vendorName: v.vendorName,
      doneKey: (v.completedDate ?? (lastRound ? new Date(lastRound.visitDate) : v.visitDate)).toISOString().slice(0, 10),
      rounds,
      partsCost: v.partsCost != null ? Number(v.partsCost) : 0,
      laborCost: v.laborCost != null ? Number(v.laborCost) : 0,
      totalCost: v.totalCost != null ? Number(v.totalCost) : null,
      expenseCount: v.expenses.length,
    };
  });
  const vendorOptions: VendorOption[] = vendors;

  return (
    <PageShell title="ช่างเข้าซ่อมบำรุง (on-site)" subtitle={`ทั้งหมด ${rows.length} รายการ`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <MaintenanceOverviewNx visits={rows} vendors={vendorOptions} todayKey={todayKey} nowHM={nowHM} />
        </div>
      </div>
    </PageShell>
  );
}
