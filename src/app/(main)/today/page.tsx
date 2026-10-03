import { PageShell } from "@/components/layout/page-shell";
import { getCachedAlerts } from "@/lib/alerts";
import { TodayBoard } from "@/components/today/today-board";
import { requireAuth } from "@/lib/actions/_session";
import { TH_TIME_ZONE } from "@/lib/utils";
import { nxFontVars } from "@/styles/nx-fonts";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  await requireAuth();
  const a = await getCachedAlerts();
  const total =
    a.overdueRepair.length + a.dueTodayRepair.length + a.pendingRequests.length + a.pendingAccessRequests.length +
    a.pmOverdue.length + a.pmDueToday.length + a.outOfStock.length + a.lowStock.length + a.noOwner.length +
    a.kpiPending.length + a.projectOverdue.length + a.projectChangeRequestPending.length +
    a.hisPendingRequests.length + a.crmPendingRequests.length + a.designPendingRequests.length + a.designOverdue.length +
    a.reporterConfirmed.length + a.reporterReplied.length + a.ackOverdue.length + a.waitingPartsLong.length +
    a.pendingProcurementRequests.length + a.pendingLoanRequests.length + a.procurementStockArrived.length;
  // คำนวณฝั่ง server ตามเวลาไทย แล้วส่งเป็นข้อความ — Vercel รัน UTC ถ้าให้ client คำนวณเองจะ hydration ไม่ตรง
  const dateLabel = new Date().toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: TH_TIME_ZONE });
  return (
    <PageShell title="งานประจำวัน" subtitle={total > 0 ? `${total} รายการที่ทีมต้องลงมือทำ` : "ไม่มีงานค้าง"}>
      <div className={nxFontVars}>
        <TodayBoard
          dateLabel={dateLabel}
          data={{
            overdueRepair: a.overdueRepair,
            dueTodayRepair: a.dueTodayRepair,
            pendingRequests: a.pendingRequests,
            hisPendingRequests: a.hisPendingRequests,
            crmPendingRequests: a.crmPendingRequests,
            ackOverdue: a.ackOverdue,
            waitingPartsLong: a.waitingPartsLong,
            reporterConfirmed: a.reporterConfirmed,
            reporterReplied: a.reporterReplied,
            pendingAccessRequests: a.pendingAccessRequests,
            designPendingRequests: a.designPendingRequests,
            designOverdue: a.designOverdue,
            pmOverdue: a.pmOverdue,
            pmDueToday: a.pmDueToday,
            outOfStock: a.outOfStock,
            lowStock: a.lowStock,
            noOwner: a.noOwner,
            kpiPending: a.kpiPending,
            projectOverdue: a.projectOverdue,
            projectChangeRequestPending: a.projectChangeRequestPending,
            pendingProcurementRequests: a.pendingProcurementRequests,
            pendingLoanRequests: a.pendingLoanRequests,
            procurementStockArrived: a.procurementStockArrived,
          }}
        />
      </div>
    </PageShell>
  );
}
