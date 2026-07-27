import { TopBar } from "@/components/layout/topbar";
import { getCachedAlerts } from "@/lib/alerts";
import { TodayBoard } from "@/components/today/today-board";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const a = await getCachedAlerts();
  const total =
    a.overdueRepair.length + a.dueTodayRepair.length + a.pendingRequests.length +
    a.pmOverdue.length + a.pmDueToday.length + a.outOfStock.length + a.lowStock.length + a.noOwner.length;
  return (
    <div className="flex flex-col">
      <TopBar title="งานประจำวัน" subtitle={total > 0 ? `${total} รายการที่ทีมต้องลงมือทำ` : "ไม่มีงานค้าง"} />
      <div className="flex-1 p-6">
        <TodayBoard
          data={{
            overdueRepair: a.overdueRepair,
            dueTodayRepair: a.dueTodayRepair,
            pendingRequests: a.pendingRequests,
            pmOverdue: a.pmOverdue,
            pmDueToday: a.pmDueToday,
            outOfStock: a.outOfStock,
            lowStock: a.lowStock,
            noOwner: a.noOwner,
          }}
        />
      </div>
    </div>
  );
}
