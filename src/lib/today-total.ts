import type { Alerts } from "@/lib/alerts";

/**
 * จำนวน "งานประจำวันของทีม" = ผลรวมของกองที่หน้า /today แสดง — ใช้ที่หน้า /today และลิงก์ในการ์ดต้อนรับ
 * เพิ่มกองในหน้า /today ต้องเพิ่มที่นี่ด้วย (ที่เดียว) ไม่งั้นตัวเลขสองที่จะไม่ตรงกัน
 */
export function todayWorkTotal(a: Alerts): number {
  return (
    a.overdueRepair.length + a.dueTodayRepair.length + a.pendingRequests.length + a.pendingAccessRequests.length +
    a.pmOverdue.length + a.pmDueToday.length + a.outOfStock.length + a.lowStock.length + a.noOwner.length +
    a.kpiPending.length + a.projectOverdue.length + a.projectChangeRequestPending.length +
    a.hisPendingRequests.length + a.crmPendingRequests.length + a.facilityPendingRequests.length + a.designPendingRequests.length + a.designOverdue.length +
    a.reporterConfirmed.length + a.reporterReplied.length + a.ackOverdue.length + a.waitingPartsLong.length +
    a.pendingProcurementRequests.length + a.pendingLoanRequests.length + a.procurementStockArrived.length +
    a.nasDegraded.length + a.nasOffline.length + a.nasLowSpace.length + a.resignedHolding.length +
    a.pdpaBreachUnreported.length + a.pdpaRequestDue.length + a.screenOffline.length + a.restoreDrillDue.length + a.onboardingNotReady.length + a.serviceDown.length
  );
}
