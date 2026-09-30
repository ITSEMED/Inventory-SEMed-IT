import { PageShell } from "@/components/layout/page-shell";
import { getCachedAlerts } from "@/lib/alerts";
import { AlertsBoard } from "@/components/alerts/alerts-board";
import { hasCap } from "@/lib/actions/_session";

export const dynamic = "force-dynamic";

export default async function AlertsPage() {
  const [a, canAck] = await Promise.all([getCachedAlerts(), hasCap("alert:ack")]);
  return (
    <PageShell title="การแจ้งเตือน" subtitle={`${a.urgentCount} รายการเร่งด่วน · ยังไม่ตรวจ PM ปีนี้ ${a.notInspected} เครื่อง`}>
      <AlertsBoard
        canAck={canAck}
        data={{
          warranty: a.warranty,
          warrantyExpired: a.warrantyExpired,
          upsBattery: a.upsBattery,
          sim: a.sim,
          software: a.software,
          softwareRegister: a.softwareRegister,
          componentWarranty: a.componentWarranty,
          lowStock: a.lowStock,
          outOfStock: a.outOfStock,
          noOwner: a.noOwner,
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
          ispContract: a.ispContract,
          contractExpiring: a.contractExpiring,
          overdueLoan: a.overdueLoan,
          agentOffline: a.agentOffline,
          agentEdrMissing: a.agentEdrMissing,
          agentCriticalChange: a.agentCriticalChange,
          m365OrphanLicense: a.m365OrphanLicense,
          m365VanishedAccount: a.m365VanishedAccount,
          kpiPending: a.kpiPending,
          projectOverdue: a.projectOverdue,
          projectChangeRequestPending: a.projectChangeRequestPending,
          pendingProcurementRequests: a.pendingProcurementRequests,
          pendingLoanRequests: a.pendingLoanRequests,
          procurementStockArrived: a.procurementStockArrived,
          notInspected: a.notInspected,
          suppressed: a.suppressed,
        }}
      />
    </PageShell>
  );
}
