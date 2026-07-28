import { TopBar } from "@/components/layout/topbar";
import { getCachedAlerts } from "@/lib/alerts";
import { AlertsBoard } from "@/components/alerts/alerts-board";

export const dynamic = "force-dynamic";

export default async function AlertsPage() {
  const a = await getCachedAlerts();
  return (
    <div className="flex flex-col">
      <TopBar title="การแจ้งเตือน" subtitle={`${a.urgentCount} รายการเร่งด่วน · ยังไม่ตรวจ PM ปีนี้ ${a.notInspected} เครื่อง`} />
      <div className="flex-1 p-6">
        <AlertsBoard
          data={{
            warranty: a.warranty,
            warrantyExpired: a.warrantyExpired,
            upsBattery: a.upsBattery,
            sim: a.sim,
            software: a.software,
            componentWarranty: a.componentWarranty,
            lowStock: a.lowStock,
            outOfStock: a.outOfStock,
            noOwner: a.noOwner,
            overdueRepair: a.overdueRepair,
            dueTodayRepair: a.dueTodayRepair,
            pendingRequests: a.pendingRequests,
            pmOverdue: a.pmOverdue,
            pmDueToday: a.pmDueToday,
            ispContract: a.ispContract,
            contractExpiring: a.contractExpiring,
            overdueLoan: a.overdueLoan,
            notInspected: a.notInspected,
          }}
        />
      </div>
    </div>
  );
}
