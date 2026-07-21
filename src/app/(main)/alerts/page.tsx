import { TopBar } from "@/components/layout/topbar";
import { getAlerts } from "@/lib/alerts";
import { AlertsBoard } from "@/components/alerts/alerts-board";

export const dynamic = "force-dynamic";

export default async function AlertsPage() {
  const a = await getAlerts();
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
            pendingRequests: a.pendingRequests,
            pmOverdue: a.pmOverdue,
            ispContract: a.ispContract,
            notInspected: a.notInspected,
          }}
        />
      </div>
    </div>
  );
}
