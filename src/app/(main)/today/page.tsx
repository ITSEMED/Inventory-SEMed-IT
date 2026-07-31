import Link from "next/link";
import { CalendarRange } from "lucide-react";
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
      <div className="flex-1 space-y-4 p-6">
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
