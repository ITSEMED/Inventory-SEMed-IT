import { TopBar } from "@/components/layout/topbar";
import { TableSkeleton } from "@/components/ui/table-skeleton";

/** ใบ KPI รายตัว — คำนวณทุกงวดจากข้อมูลต้นทางจริง จึงใช้เวลาพอควร */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ใบบันทึก KPI" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-4 md:p-6">
        <TableSkeleton rows={12} />
      </div>
    </div>
  );
}
