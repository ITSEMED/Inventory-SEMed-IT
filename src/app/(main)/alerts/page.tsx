import { PageShell } from "@/components/layout/page-shell";
import { getCachedAlerts } from "@/lib/alerts";
import { NxAlerts } from "@/components/alerts/nx-alerts";
import { nxFontVars } from "@/styles/nx-fonts";
import { TH_TIME_ZONE } from "@/lib/utils";
import { hasCap } from "@/lib/actions/_session";

export const dynamic = "force-dynamic";

export default async function AlertsPage() {
  const [a, canAck] = await Promise.all([getCachedAlerts(), hasCap("alert:ack")]);
  // วันนี้ตามเวลาไทย (Vercel เป็น UTC) — ใช้คำนวณ "เงียบมากี่วัน" ให้ server/client ตรงกัน
  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: TH_TIME_ZONE });
  return (
    <PageShell title="การแจ้งเตือน" subtitle={`${a.urgentCount} รายการเร่งด่วน · ยังไม่ตรวจ PM ปีนี้ ${a.notInspected} เครื่อง`}>
      <div className={nxFontVars}>
      <NxAlerts
        canAck={canAck}
        todayKey={todayKey}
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
          facilityPendingRequests: a.facilityPendingRequests,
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
          ipScanNewUnknown: a.ipScanNewUnknown,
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
          nasDegraded: a.nasDegraded,
          nasOffline: a.nasOffline,
          nasLowSpace: a.nasLowSpace,
          resignedHolding: a.resignedHolding,
          restoreDrillDue: a.restoreDrillDue,
          onboardingNotReady: a.onboardingNotReady,
          pdpaBreachUnreported: a.pdpaBreachUnreported,
          pdpaRequestDue: a.pdpaRequestDue,
          screenOffline: a.screenOffline,
          serviceDown: a.serviceDown,
          domainExpiring: a.domainExpiring,
          notInspected: a.notInspected,
          suppressed: a.suppressed,
        }}
      />
      </div>
    </PageShell>
  );
}
