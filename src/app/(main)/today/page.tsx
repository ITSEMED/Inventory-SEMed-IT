import Link from "next/link";
import { CalendarRange } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { TodaySubnav } from "@/components/layout/module-subnavs";
import { getCachedAlerts } from "@/lib/alerts";
import { TodayBoard } from "@/components/today/today-board";
import { requireAuth } from "@/lib/actions/_session";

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
  return (
    <PageShell subnav={<TodaySubnav />} title="งานประจำวัน" subtitle={total > 0 ? `${total} รายการที่ทีมต้องลงมือทำ` : "ไม่มีงานค้าง"}>
      <div className="flex justify-end">
        <Link href="/today/calendar" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
          <CalendarRange className="h-3.5 w-3.5" /> ปฏิทินงานประจำวัน
        </Link>
      </div>
      <TodayBoard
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
    </PageShell>
  );
}
